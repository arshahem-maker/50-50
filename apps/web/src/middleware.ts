import { NextResponse, type NextRequest } from 'next/server';

/**
 * Protects every route except /login. Session check uses the Supabase auth cookie.
 * Onboarding redirect (users who are not onboarded go to /onboarding) is added with the data layer in Phase 7.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/_next') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }
  const hasSession = req.cookies.getAll().some((c) => c.name.includes('auth-token'));
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
