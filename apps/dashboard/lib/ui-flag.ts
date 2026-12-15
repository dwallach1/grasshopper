/**
 * The v2 switch. Only `/?ui=v2` reaches the v2 home; every other request,
 * including `/` with no query, is left exactly as the v1 desk had it.
 * No cookie is read or written, so nobody is stuck on v2 after one visit.
 * `/v2` itself stays reachable directly.
 */
export type RequestUrl = { readonly pathname: string; readonly searchParams: URLSearchParams; readonly href: string };

export function v2HomeTarget(url: RequestUrl): URL | null {
  if (url.pathname !== '/') return null;
  if (url.searchParams.get('ui') !== 'v2') return null;
  const target = new URL(url.href);
  target.pathname = '/v2';
  return target;
}
