import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { refreshAuthCookies } from './lib/auth-session';
import { publicPublishableKeyFromEnv, publicSupabaseUrlFromEnv } from './lib/auth-public';
import { isPublicDesk } from './lib/desk-mode';
import { v2HomeTarget } from './lib/ui-flag';

/** `/?ui=v2` only: rewrite to /v2 and keep any auth cookies the refresh set. */
function toV2(target: URL, response: NextResponse): NextResponse {
  const rewritten = NextResponse.rewrite(target);
  for (const cookie of response.headers.getSetCookie()) rewritten.headers.append('set-cookie', cookie);
  return rewritten;
}

export async function proxy(request: NextRequest) {
  const v2 = v2HomeTarget(request.nextUrl);
  if (isPublicDesk()) return v2 === null ? NextResponse.next({ request }) : NextResponse.rewrite(v2);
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
    return v2 === null ? response : toV2(v2, response);
  }
  return v2 === null ? response : toV2(v2, response);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
