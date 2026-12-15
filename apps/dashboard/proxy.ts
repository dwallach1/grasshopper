import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { refreshAuthCookies } from './lib/auth-session';
import { publicPublishableKeyFromEnv, publicSupabaseUrlFromEnv } from './lib/auth-public';
import { isPublicDesk } from './lib/desk-mode';

const UI_COOKIE = 'gh-ui';

/** `/?ui=v2` (or the persisted cookie) rewrites `/` to the v2 shell. v1 stays the default. */
function routeDeskUi(request: NextRequest, response: NextResponse): NextResponse {
  const query = request.nextUrl.searchParams.get('ui');
  const cookie = request.cookies.get(UI_COOKIE)?.value ?? '';
  const ui = query === 'v1' || query === 'v2' ? query : cookie === 'v2' ? 'v2' : 'v1';
  if (query === 'v1' && request.nextUrl.pathname === '/v2') {
    const back = request.nextUrl.clone();
    back.pathname = '/';
    const redirected = NextResponse.redirect(back);
    redirected.cookies.set(UI_COOKIE, '', { path: '/', maxAge: 0 });
    return redirected;
  }
  if (ui === 'v2' && request.nextUrl.pathname === '/') {
    const url = request.nextUrl.clone();
    url.pathname = '/v2';
    const rewritten = NextResponse.rewrite(url);
    const setCookies = response.headers.getSetCookie();
    for (const cookieHeader of setCookies) rewritten.headers.append('set-cookie', cookieHeader);
    rewritten.cookies.set(UI_COOKIE, 'v2', { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 400 });
    return rewritten;
  }
  if (query === 'v1') response.cookies.set(UI_COOKIE, '', { path: '/', maxAge: 0 });
  if (query === 'v2') response.cookies.set(UI_COOKIE, 'v2', { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 400 });
  return response;
}

export async function proxy(request: NextRequest) {
  if (isPublicDesk()) return routeDeskUi(request, NextResponse.next({ request }));
  let response = NextResponse.next({ request });
  try {
    const supabase = createServerClient(publicSupabaseUrlFromEnv(), publicPublishableKeyFromEnv(), {
      auth: {
        experimental: { passkey: true },
      },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(batch, headers) {
          for (const item of batch) {
            request.cookies.set(item.name, item.value);
          }
          response = NextResponse.next({ request });
          for (const item of batch) {
            response.cookies.set(item.name, item.value, item.options);
          }
          if (headers['Cache-Control']) response.headers.set('Cache-Control', headers['Cache-Control']);
          if (headers.Expires) response.headers.set('Expires', headers.Expires);
          if (headers.Pragma) response.headers.set('Pragma', headers.Pragma);
        },
      },
    });
    await refreshAuthCookies(supabase);
  } catch {
    return routeDeskUi(request, response);
  }
  return routeDeskUi(request, response);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
