import type { Request } from 'express';
import type { z } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>, public code?: string) {
    super(message);
  }
}
export const notFound = (what: string) => new HttpError(404, `${what} could not be found.`);
export const forbidden = (message = 'You do not have permission to do that.') => new HttpError(403, message);

/** Validates input and turns Zod issues into messages keyed by form field. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message;
  throw new HttpError(422, 'Please check the highlighted fields.', fields);
}

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function paging(req: Request, max = 50, fallback = 20) {
  const page = Math.min(1000, Math.max(1, Number(req.query.page) || 1));
  const limit = Math.min(max, Math.max(1, Number(req.query.limit) || fallback));
  return { page, limit, skip: (page - 1) * limit };
}
export const paged = <T>(items: T[], total: number, p: { page: number; limit: number }) => ({
  items, total, page: p.page, pages: Math.max(1, Math.ceil(total / p.limit)),
});
