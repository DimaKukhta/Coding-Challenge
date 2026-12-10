export class ApiError extends Error {
  constructor(
    readonly status: number,
    message?: string,
  ) {
    super(message ?? `Request failed (${status})`);
  }
}

async function request(path: string, options: RequestInit, token?: string) {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch('/api' + path, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => undefined);
    throw new ApiError(
      response.status,
      typeof body?.message === 'string' ? body.message : undefined,
    );
  }
  return response;
}

export async function api<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  return (await request(path, options, token)).json();
}

export async function apiBlob(path: string, token: string): Promise<Blob> {
  return (await request(path, {}, token)).blob();
}

export async function apiNoContent(
  path: string,
  options: RequestInit,
  token: string,
): Promise<void> {
  await request(path, options, token);
}
