import { ClientResponseError } from 'pocketbase';

export interface Call {
  url: string;
  init: RequestInit & { headers?: Record<string, string> };
  method: string;
  body?: any;
}

export function jsonResponse(
  data: any,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export function textResponse(
  body: string,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(body, { status, headers });
}

/** Creates a mock fetch that records calls and returns queued responses. */
export function mockFetch(
  handler:
    | Response
    | ((url: string, init: any, calls: Call[]) => Response | Promise<Response>),
): {
  fetch: typeof fetch;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fn = async (input: any, init: any = {}): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.url ?? String(input);
    let body = init.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        // keep string body
      }
    }
    const call: Call = {
      url,
      init,
      method: (init.method ?? 'GET').toUpperCase(),
      body,
    };
    calls.push(call);
    if (typeof handler === 'function') {
      return handler(url, init, calls);
    }
    return handler.clone();
  };
  return { fetch: fn as typeof fetch, calls };
}

export function authError(status: number, message: string, data: any = {}) {
  return new ClientResponseError({ status, response: { status, message, data } });
}

export function headersOf(call: Call): Record<string, string> {
  return (call.init.headers ?? {}) as Record<string, string>;
}
