import { createHmac, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { ApiError } from '../http.js';

const cookieName = 'roxiler_session';
const lifetime = 60 * 60;
const claims = z.object({
  sub: z.uuid(),
  exp: z.number().int(),
  revision: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
const tokenOptions = {
  issuer: 'roxiler-store-ratings',
  audience: 'roxiler-web',
};

export const publicUserFields = {
  id: true,
  name: true,
  email: true,
  address: true,
  role: true,
  createdAt: true,
  updatedAt: true,
};

export const accountFields = { ...publicUserFields, passwordHash: true };

export function publicUser(account) {
  return Object.fromEntries(
    Object.keys(publicUserFields).map((field) => [field, account[field]]),
  );
}

function sessionCookie(request) {
  const matches = (request.get('Cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(cookieName + '='));
  return matches.length === 1
    ? matches[0].slice(cookieName.length + 1)
    : undefined;
}

export function unauthenticated() {
  return new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.');
}

export function createSession({ prisma, secret, secure }) {
  const cookieOptions = {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api',
  };
  const revision = (hash) =>
    createHmac('sha256', secret)
      .update('password-session:')
      .update(hash)
      .digest('base64url');

  return {
    issue(response, account) {
      const token = jwt.sign(
        { revision: revision(account.passwordHash) },
        secret,
        {
          ...tokenOptions,
          algorithm: 'HS256',
          subject: account.id,
          jwtid: randomUUID(),
          expiresIn: lifetime,
        },
      );
      response.cookie(cookieName, token, {
        ...cookieOptions,
        maxAge: lifetime * 1000,
      });
    },

    clear(response) {
      response.clearCookie(cookieName, cookieOptions);
    },

    async authenticate(request, response, next) {
      const token = sessionCookie(request);
      if (!token) throw unauthenticated();

      let payload;
      try {
        payload = jwt.verify(token, secret, {
          ...tokenOptions,
          algorithms: ['HS256'],
        });
      } catch {
        throw unauthenticated();
      }

      const result = claims.safeParse(payload);
      if (!result.success) throw unauthenticated();
      const account = await prisma.user.findUnique({
        where: { id: result.data.sub },
        select: accountFields,
      });
      if (!account || revision(account.passwordHash) !== result.data.revision)
        throw unauthenticated();

      response.locals.account = account;
      next();
    },
  };
}

export function authorizeRoles(...roles) {
  return (_request, response, next) => {
    const account = response.locals.account;
    if (!account) return next(unauthenticated());
    if (!roles.includes(account.role)) {
      return next(
        new ApiError(
          403,
          'FORBIDDEN',
          'You do not have permission to perform this action.',
        ),
      );
    }
    next();
  };
}
