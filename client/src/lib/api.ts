import { QueryClient, useQuery } from '@tanstack/react-query';
import type { AppConfig } from './types.ts';

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}, public code?: string) { super(message); }
}

export async function api<T = any>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const form = init.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), credentials: 'include', signal: init.signal,
      headers: init.body === undefined || form ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : form ? (init.body as FormData) : JSON.stringify(init.body),
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'We cannot reach the server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Something went wrong. Please try again.', data?.fields, data?.code);
  return data as T;
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, retry: (n, err) => n < 1 && !(err instanceof ApiError && err.status >= 400 && err.status < 500) } },
});
/** The path doubles as the cache key, so `refresh('/me')` updates everything below it. */
export const useApi = <T>(path: string | null, options: { keep?: boolean } = {}) =>
  useQuery<T, ApiError>({ queryKey: [path], queryFn: ({ signal }) => api<T>(path!, { signal }), enabled: path !== null, placeholderData: options.keep ? (prev) => prev : undefined });
export const refresh = (...prefixes: string[]) =>
  queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && prefixes.some((p) => (q.queryKey[0] as string).startsWith(p)) });
export const useConfig = () => useApi<AppConfig>('/config').data;

export const qs = (params: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};
