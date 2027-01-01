import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat, betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config, isTest } from '../config.ts';
import { HttpError } from '../lib/http.ts';
import { logger } from '../lib/logger.ts';

/** A tool the assistant may call. The same definition serves every provider. */
export interface AssistantTool<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (input: z.output<S>) => Promise<unknown>;
}
export const tool = <S extends z.ZodType>(t: AssistantTool<S>) => t as unknown as AssistantTool;
export type Turn = { role: 'user' | 'assistant'; content: string };

interface Provider {
  name: 'anthropic' | 'ollama';
  model: string;
  structured<S extends z.ZodType>(schema: S, system: string, prompt: string, image?: Buffer): Promise<z.output<S>>;
  converse(system: string, turns: Turn[], tools: AssistantTool[]): Promise<string>;
}

const MAX_STEPS = 6;

function anthropicProvider(): Provider {
  // With no key the SDK looks for an `ant auth login` profile.
  const client = new Anthropic({ ...(config.ANTHROPIC_API_KEY && { apiKey: config.ANTHROPIC_API_KEY }), timeout: 60_000, maxRetries: 1 });
  const shared = {
    model: config.ANTHROPIC_MODEL, max_tokens: 16_000,
    betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const,
  };
  const guard = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (err) {
      if (err instanceof HttpError) throw err;
      if (err instanceof Anthropic.AuthenticationError) logger.error('The Anthropic credential was rejected');
      else if (err instanceof Anthropic.RateLimitError) logger.warn('Anthropic rate limit reached');
      else if (err instanceof Anthropic.APIError) logger.error({ status: err.status, type: err.name }, 'Anthropic request failed');
      else logger.error({ err }, 'AI request failed');
      throw new HttpError(502, 'The AI service is not responding. Please try again shortly.');
    }
  };
  return {
    name: 'anthropic', model: config.ANTHROPIC_MODEL,
    structured: (schema, system, prompt, image) => guard(async () => {
      const response = await client.beta.messages.parse({
        ...shared, system,
        output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
        messages: [{
          role: 'user',
          content: [
            ...(image ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/webp' as const, data: image.toString('base64') } }] : []),
            { type: 'text' as const, text: prompt },
          ],
        }],
      });
      if (response.stop_reason !== 'end_turn' || !response.parsed_output) throw new Error(`No usable output: ${response.stop_reason}`);
      return schema.parse(response.parsed_output);
    }),
    converse: (system, turns, tools) => guard(async () => {
      const final = await client.beta.messages.toolRunner({
        ...shared, system, messages: turns, max_iterations: MAX_STEPS,
        // Voice replies need to be quick, and the answer comes from tool results, so little deliberation is needed.
        output_config: { effort: 'low' },
        // Full requests each turn: fallbacks need them, and the provider then stores no conversation thread.
        thread: false,
        tools: tools.map((t) => betaZodTool({ name: t.name, description: t.description, inputSchema: t.schema, run: async (input) => JSON.stringify(await t.run(input as never)) })),
      });
      if (final.stop_reason === 'refusal') return 'I cannot help with that request. I can help you find places, check their accessibility or report a barrier.';
      return final.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    }),
  };
}

function ollamaProvider(): Provider {
  const chat = async (body: object) => {
    try {
      const res = await fetch(`${config.OLLAMA_URL}/api/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stream: false, options: { temperature: 0.2 }, ...body }), signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return ((await res.json()) as { message: { role: string; content: string; tool_calls?: { function: { name: string; arguments: unknown } }[] } }).message;
    } catch (err) {
      logger.error({ err: String(err) }, 'Ollama request failed');
      throw new HttpError(502, 'The local AI model is not responding. Check that Ollama is running and the model is downloaded.');
    }
  };
  return {
    name: 'ollama', model: config.OLLAMA_MODEL,
    async structured(schema, system, prompt, image) {
      // Local vision models read PNG and JPEG reliably, WebP less so.
      const images = image ? [(await (await import('sharp')).default(image).jpeg().toBuffer()).toString('base64')] : undefined;
      const message = await chat({
        model: image ? config.OLLAMA_VISION_MODEL : config.OLLAMA_MODEL, format: z.toJSONSchema(schema),
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt, images }],
      });
      try { return schema.parse(JSON.parse(message.content)); } catch { throw new HttpError(502, 'The AI model gave an unreadable answer. Please try again.'); }
    },
    async converse(system, turns, tools) {
      const messages: any[] = [{ role: 'system', content: system }, ...turns];
      const definitions = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: z.toJSONSchema(t.schema) } }));
      for (let step = 0; step < MAX_STEPS; step++) {
        const message = await chat({ model: config.OLLAMA_MODEL, messages, tools: definitions });
        messages.push(message);
        if (!message.tool_calls?.length) return message.content.trim();
        for (const call of message.tool_calls) {
          const t = tools.find((x) => x.name === call.function.name);
          const input = t?.schema.safeParse(call.function.arguments);
          const result = !t ? { error: 'Unknown tool' } : !input!.success ? { error: z.prettifyError(input!.error!) } : await t.run(input!.data as never);
          messages.push({ role: 'tool', tool_name: call.function.name, content: JSON.stringify(result) });
        }
      }
      return 'I could not finish looking that up. Please try a simpler question.';
    },
  };
}

function choose(): Provider | null {
  if (isTest) return null;
  if (config.AI_PROVIDER === 'none') return null;
  if (config.AI_PROVIDER === 'anthropic') return anthropicProvider();
  if (config.AI_PROVIDER === 'ollama') return config.OLLAMA_URL ? ollamaProvider() : null;
  if (config.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return anthropicProvider();
  return config.OLLAMA_URL ? ollamaProvider() : null;
}
export const provider = choose();

export const aiStatus = () => ({
  provider: provider?.name ?? 'none', model: provider?.model ?? null,
  assistant: provider ? 'model' as const : 'rules' as const, imageAnalysis: Boolean(provider),
});
