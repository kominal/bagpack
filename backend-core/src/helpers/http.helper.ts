const REQUEST_TIMEOUT_MS = 60000;

export interface JsonResponse<T> {
  data: T;
  headers: Headers;
}

/** GET request for a JSON API. Fails on every status other than 2xx and after 60 seconds without an answer. */
export async function getJson<T>(url: string, headers: Record<string, string>): Promise<JsonResponse<T>> {
  const response = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`GET ${url} answered ${response.status} ${response.statusText}`);
  }
  return { data: (await response.json()) as T, headers: response.headers };
}
