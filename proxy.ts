import { NextResponse, type NextRequest } from 'next/server';

import { getAuthSecret, SESSION_COOKIE, verifySessionToken } from '@/lib/auth-core';

/** Rutas que solo puede usar el rol administrador. */
const ADMIN_ONLY = ['/configuracion', '/sincronizacion'];

/**
 * Protección de rutas antes de renderizar: exige una sesión válida (cookie
 * firmada y no caducada) y bloquea las pantallas de administración a los
 * usuarios que no son administradores. Es una comprobación "optimista":
 * las Server Actions vuelven a validar la sesión en el servidor.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const secret = getAuthSecret();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = secret && token ? await verifySessionToken(token, secret) : null;

  if (pathname === '/login') {
    if (session) return NextResponse.redirect(new URL('/', request.url));
    return NextResponse.next();
  }

  if (!session) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  const isAdminRoute = ADMIN_ONLY.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  if (isAdminRoute && session.role !== 'admin') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)',
  ],
};
