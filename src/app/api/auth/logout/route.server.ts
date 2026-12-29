import { NextResponse } from 'next/server';
import { SESSION_COOKIE, cookieOptions, verifySessionToken } from '@/lib/server/auth';
import { revokeSession } from '@/lib/server/db';
import { route } from '@/lib/server/http';

export const POST = route(
  async (req) => {
    // clearing the cookie is not enough: a copy of it would work until it expires
    const claims = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
    if (claims) revokeSession(claims.sid, claims.exp);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, '', { ...cookieOptions(req), maxAge: 0 });
    return res;
  },
  { public: true },
);
