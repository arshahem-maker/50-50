import { NextResponse } from 'next/server';

/**
 * Public access: the sign-in gate is removed. Pages load without an account, and personal data pages show
 * their empty states. Re-add a session check here when accounts are required again.
 */
export function middleware() {
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
