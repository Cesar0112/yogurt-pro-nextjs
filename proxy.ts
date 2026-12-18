import { NextResponse, type NextRequest } from 'next/server';

import { getAuthSecret, SESSION_COOKIE, verifySessionToken } from '@/lib/auth-core';

/** Rutas que solo puede usar el rol administrador (maestro o réplica). */
const ADMIN_ONLY = ['/configuracion', '/sincronizacion', '/configurar-home', '/usuarios'];

/** Rutas reservadas solo al usuario maestro. */
const MASTER_ONLY = ['/usuarios'];

function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}

/**
 * Protección de rutas antes de renderizar: exige una sesión válida (cookie
 * firmada y no caducada), que la cuenta siga activa y que el rol actual sea
 * administrador en las pantallas de administración. Es una comprobación
 * "optimista": las Server Actions vuelven a validar la sesión en el servidor.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const secret = getAuthSecret();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const payload = secret && token ? await verifySessionToken(token, secret) : null;
  const session = payload?.backendToken ? payload : null;

  if (pathname === '/login') {
    if (session) return NextResponse.redirect(new URL('/', request.url));
    const response = NextResponse.next();
    return token ? clearSessionCookie(response) : response;
  }

  if (!session) {
    return clearSessionCookie(NextResponse.redirect(new URL('/login', request.url)));
  }

  const isAdminRoute = ADMIN_ONLY.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  if (isAdminRoute && session.role !== 'admin') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  const isMasterRoute = MASTER_ONLY.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  if (isMasterRoute && session.backendRole !== 'master') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)',
  ],
};
