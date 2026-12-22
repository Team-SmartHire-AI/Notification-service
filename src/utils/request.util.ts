import type { Request } from 'express';

export function getSanitizedRequestPath(
  req: Pick<Request, 'originalUrl' | 'baseUrl' | 'path'>,
): string {
  const rawUrl = req.originalUrl || `${req.baseUrl ?? ''}${req.path ?? ''}`;
  const [sanitizedPath] = rawUrl.split(/[?#]/, 1);
  return sanitizedPath && sanitizedPath.length > 0 ? sanitizedPath : '/';
}
