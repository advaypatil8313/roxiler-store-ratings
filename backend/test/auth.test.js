import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { authorizeRoles, createSession } from '../src/auth/session.js';
import { serverEnvSchema } from '../src/config.js';
import { handleError } from '../src/http.js';
import { databaseFixtures } from './db-fixtures.js';

const { prisma, withRollback } = databaseFixtures();
const origin = 'http://127.0.0.1:5173';
const secret = randomBytes(32).toString('hex');
const password = 'Current!123';
const newPassword = 'Updated!456';
const fixtureHash = await bcrypt.hash(password, 4);
const authPath = '/api/auth';

function signupData(overrides = {}) {
  return {
    name: 'Aditi Suresh Narayanan',
    email: `${randomUUID()}@test.example`,
    address: 'Camp, Pune, Maharashtra 411001',
    password,
    ...overrides,
  };
}

function appFor(prisma, secure = false) {
  return createApp({ prisma, secret, frontendOrigin: origin, secure });
}

function write(api, method, endpoint, body) {
  const call = api[method](authPath + endpoint).set('Origin', origin);
  return body === undefined ? call : call.send(body);
}

function createAccount(tx, role = 'USER') {
  const { name, email, address } = signupData();
  return tx.user.create({
    data: { name, email, address, role, passwordHash: fixtureHash },
  });
}

function cookieOf(response) {
  return response.headers['set-cookie'][0].split(';')[0];
}

function expectPublicUser(response, expected) {
  const { user } = response.body.data;
  expect(Object.keys(response.body)).toEqual(['data']);
  expect(Object.keys(response.body.data)).toEqual(['user']);
  expect(Object.keys(user).sort()).toEqual([
    'address',
    'createdAt',
    'email',
    'id',
    'name',
    'role',
    'updatedAt',
  ]);
  expect(user).toMatchObject(expected);
}

test('signup trims public fields, normalizes email and persists a bcrypt hash', () =>
  withRollback(async (tx) => {
    const api = request(appFor(tx));
    const input = signupData({ role: 'USER' });
    const response = await write(api, 'post', '/signup', {
      ...input,
      name: `  ${input.name}  `,
      email: `  ${input.email.toUpperCase()}  `,
      address: `  ${input.address}  `,
    }).expect(201);

    expectPublicUser(response, {
      name: input.name,
      email: input.email,
      address: input.address,
      role: 'USER',
    });
    expect(response.headers['set-cookie']).toBeUndefined();
    const user = await tx.user.findUniqueOrThrow({
      where: { email: input.email },
    });
    expect(user.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, user.passwordHash)).toBe(true);
    const login = await write(api, 'post', '/login', {
      email: input.email,
      password,
    }).expect(200);
    const session = await api
      .get(authPath + '/me')
      .set('Cookie', cookieOf(login))
      .expect(200);
    expectPublicUser(session, { id: user.id, role: 'USER' });
  }));

const maxEmail = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(58)}.co`;

test.each([
  { name: 'x'.repeat(20), address: 'x', password: 'Good!123' },
  { name: 'न'.repeat(20), address: 'पुणे', password: '𐐀' + '💡'.repeat(15) },
  {
    name: 'x'.repeat(60),
    address: 'x'.repeat(400),
    password: 'Good!12345678901',
    email: maxEmail,
  },
])('signup accepts inclusive assignment boundaries %#', (input) =>
  withRollback(async (tx) => {
    const response = await write(
      request(appFor(tx)),
      'post',
      '/signup',
      signupData(input),
    ).expect(201);
    expectPublicUser(response, {
      name: input.name,
      address: input.address,
      role: 'USER',
    });
  }),
);

test.each([
  ['name', 'x'.repeat(19)],
  ['name', 'x'.repeat(61)],
  ['name', ' '.repeat(20)],
  ['name', 'x'.repeat(20) + String.fromCharCode(0xd800)],
  ['name', undefined],
  ['address', '  '],
  ['address', 'x'.repeat(401)],
  ['address', undefined],
  ['email', 'not-an-email'],
  ['email', `a${maxEmail}`],
  ['email', undefined],
  ['password', 'Good!12'],
  ['password', 'Good!123456789012'],
  ['password', 'lowercase!'],
  ['password', 'Uppercase123'],
  ['password', 'Uppercase 123'],
  ['password', 'Good!123' + String.fromCharCode(0xd801)],
  ['password', undefined],
  ['role', 'ADMIN'],
  ['role', 'STORE_OWNER'],
  ['role', 'admin'],
])('signup rejects invalid %s (%#)', async (field, value) => {
  const response = await write(
    request(appFor(prisma)),
    'post',
    '/signup',
    signupData({ [field]: value }),
  ).expect(400);
  expect(response.body.error).toMatchObject({ code: 'VALIDATION_ERROR' });
  expect(response.body.error.details).toEqual(
    expect.arrayContaining([expect.objectContaining({ field })]),
  );
});

test('case-insensitive concurrent signup inserts one user and returns a conflict for the other', async () => {
  const api = request(appFor(prisma));
  const input = signupData();
  expect(await prisma.user.count({ where: { email: input.email } })).toBe(0);
  try {
    const results = await Promise.all([
      write(api, 'post', '/signup', input),
      write(api, 'post', '/signup', {
        ...input,
        email: ` ${input.email.toUpperCase()} `,
      }),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(results.find(({ status }) => status === 409).body.error.code).toBe(
      'EMAIL_IN_USE',
    );
    expect(await prisma.user.count({ where: { email: input.email } })).toBe(1);
  } finally {
    await prisma.user.deleteMany({ where: { email: input.email } });
  }
});

test.each(['ADMIN', 'USER', 'STORE_OWNER'])(
  'shared login and me work for %s',
  (role) =>
    withRollback(async (tx) => {
      const account = await createAccount(tx, role);
      const api = request(appFor(tx, role === 'ADMIN'));
      const login = await write(api, 'post', '/login', {
        email: ` ${account.email.toUpperCase()} `,
        password,
      }).expect(200);
      expectPublicUser(login, { email: account.email, role });
      expect(login.headers['set-cookie'][0]).toMatch(
        /Max-Age=3600; Path=\/api; Expires=.+; HttpOnly/,
      );
      expect(login.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
      expect(login.headers['set-cookie'][0].includes('; Secure')).toBe(
        role === 'ADMIN',
      );
      expect(login.headers['cache-control']).toBe('no-store');

      const me = await api
        .get(authPath + '/me')
        .set('Cookie', cookieOf(login))
        .expect(200);
      expectPublicUser(me, { id: account.id, role });
    }),
);

test('wrong password, unknown user and invalid credential shape have the same response', () =>
  withRollback(async (tx) => {
    const account = await createAccount(tx);
    const api = request(appFor(tx));
    const invalidLogins = [
      { email: account.email, password: 'Wrong!123' },
      { email: signupData().email, password },
      { email: 'invalid' },
    ];
    for (const body of invalidLogins) {
      const response = await write(api, 'post', '/login', body).expect(401);
      expect(response.body).toEqual({
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials.' },
      });
      expect(response.headers['set-cookie']).toBeUndefined();
    }
  }));

test('missing, tampered, expired, expiry-free and deleted-user sessions are rejected', () =>
  withRollback(async (tx) => {
    const account = await createAccount(tx);
    const api = request(appFor(tx));
    const login = await write(api, 'post', '/login', {
      email: account.email,
      password,
    }).expect(200);
    const cookie = cookieOf(login);
    const token = cookie.slice(cookie.indexOf('=') + 1);
    const prefix = 'roxiler_session=';
    const claims = jwt.decode(token);
    const { exp, ...withoutExpiry } = claims;

    const badCookies = [
      '',
      prefix + 'not-a-jwt',
      prefix + jwt.sign(claims, randomBytes(32)),
      prefix + jwt.sign({ ...withoutExpiry, exp: exp - 7200 }, secret),
      prefix + jwt.sign(withoutExpiry, secret),
      prefix + jwt.sign(claims, secret, { algorithm: 'HS384' }),
    ];
    for (const badCookie of badCookies) {
      await api
        .get(authPath + '/me')
        .set('Cookie', badCookie)
        .expect(401);
    }

    await tx.user.delete({ where: { id: account.id } });
    await api
      .get(authPath + '/me')
      .set('Cookie', cookie)
      .expect(401);
  }));

test('role middleware distinguishes 401 and 403 and uses the current role for every account', () =>
  withRollback(async (tx) => {
    const signInApi = request(appFor(tx));
    const guarded = express();
    const { authenticate } = createSession({
      prisma: tx,
      secret,
      secure: false,
    });
    for (const role of ['ADMIN', 'USER', 'STORE_OWNER']) {
      guarded.get(
        '/' + role,
        authenticate,
        authorizeRoles(role),
        (_request, response) => response.sendStatus(204),
      );
    }
    guarded.use(handleError);
    const guardedApi = request(guarded);
    await guardedApi.get('/ADMIN').expect(401);

    for (const role of ['ADMIN', 'USER', 'STORE_OWNER']) {
      const account = await createAccount(tx, role);
      const login = await write(signInApi, 'post', '/login', {
        email: account.email,
        password,
      }).expect(200);
      const cookie = cookieOf(login);
      await guardedApi
        .get('/' + role)
        .set('Cookie', cookie)
        .expect(204);
      const otherRole = role === 'ADMIN' ? 'STORE_OWNER' : 'ADMIN';
      await guardedApi
        .get('/' + otherRole)
        .set('Cookie', cookie)
        .set('X-Role', otherRole)
        .expect(403);
      await tx.user.update({
        where: { id: account.id },
        data: { role: otherRole },
      });
      await guardedApi
        .get('/' + role)
        .set('Cookie', cookie)
        .expect(403);
      await guardedApi
        .get('/' + otherRole)
        .set('Cookie', cookie)
        .expect(204);
    }
  }));

test('password change rejects invalid input and revokes every old session on success', () =>
  withRollback(async (tx) => {
    const account = await createAccount(tx);
    const api = request(appFor(tx));
    await write(api, 'patch', '/password', {
      currentPassword: password,
      newPassword,
    }).expect(401);
    const cookies = await Promise.all(
      [1, 2].map(async () =>
        cookieOf(
          await write(api, 'post', '/login', {
            email: account.email,
            password,
          }).expect(200),
        ),
      ),
    );
    expect(cookies[0]).not.toBe(cookies[1]);

    const passwordChange = (body) =>
      write(api, 'patch', '/password', body).set('Cookie', cookies[0]);
    await passwordChange({ newPassword }).expect(400);
    await passwordChange({ currentPassword: password }).expect(400);
    await passwordChange({
      currentPassword: password,
      newPassword: 'lowercase!',
    }).expect(400);
    await passwordChange({ currentPassword: 'Wrong!123', newPassword }).expect(
      401,
    );
    await passwordChange({
      currentPassword: password,
      newPassword: password,
    }).expect(400);
    await api
      .get(authPath + '/me')
      .set('Cookie', cookies[0])
      .expect(200);

    const change = await passwordChange({
      currentPassword: password,
      newPassword,
    }).expect(200, { data: null });
    expect(change.headers['set-cookie'][0]).toMatch(
      /^roxiler_session=; Path=\/api; Expires=/,
    );
    for (const cookie of cookies) {
      await api
        .get(authPath + '/me')
        .set('Cookie', cookie)
        .expect(401);
    }
    await write(api, 'post', '/login', {
      email: account.email,
      password,
    }).expect(401);
    const login = await write(api, 'post', '/login', {
      email: account.email,
      password: newPassword,
    }).expect(200);
    expectPublicUser(login, { id: account.id });
    const updated = await tx.user.findUniqueOrThrow({
      where: { id: account.id },
    });
    expect(await bcrypt.compare(newPassword, updated.passwordHash)).toBe(true);
  }));

test('logout clears the browser cookie and is idempotent', () =>
  withRollback(async (tx) => {
    const account = await createAccount(tx);
    const agent = request.agent(appFor(tx));
    await write(agent, 'post', '/login', {
      email: account.email,
      password,
    }).expect(200);
    await agent.get(authPath + '/me').expect(200);
    const response = await write(agent, 'post', '/logout').expect(200, {
      data: null,
    });
    expect(response.headers['set-cookie'][0]).toMatch(
      /roxiler_session=; Path=\/api; Expires=Thu, 01 Jan 1970/,
    );
    await agent.get(authPath + '/me').expect(401);
    await write(agent, 'post', '/logout').expect(200, { data: null });
  }));

test('CORS allows one exact origin and unsafe requests require it', async () => {
  const api = request(appFor(prisma));
  await api
    .options(authPath + '/password')
    .set('Origin', origin)
    .expect(204)
    .expect('Access-Control-Allow-Origin', origin)
    .expect('Access-Control-Allow-Credentials', 'true');
  for (const [method, path] of [
    ['post', '/login'],
    ['post', '/signup'],
    ['post', '/logout'],
    ['patch', '/password'],
  ]) {
    await api[method](authPath + path).expect(403);
    const response = await api[method](authPath + path)
      .set('Origin', 'https://untrusted.example')
      .expect(403);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.body.error.code).toBe('ORIGIN_FORBIDDEN');
  }
});

test.each([
  ['/signup', 5, 400],
  ['/login', 10, 401],
])('%s limits repeated attempts by IP', async (path, limit, status) => {
  const api = request(appFor(prisma));
  for (let index = 0; index < limit; index++) {
    await write(api, 'post', path, {}).expect(status);
  }
  const response = await write(api, 'post', path, {}).expect(429);
  expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  expect(response.body.error.code).toBe('RATE_LIMITED');
});

test('malformed JSON gets a structured error without echoing the raw body', async () => {
  const response = await request(appFor(prisma))
    .post(authPath + '/login')
    .set('Origin', origin)
    .set('Content-Type', 'application/json')
    .send('{"password":"sensitive"')
    .expect(400);
  expect(response.body).toEqual({
    error: {
      code: 'INVALID_BODY',
      message: 'Request body must contain valid JSON.',
    },
  });
});

test('server configuration requires a strong secret, database URL and exact HTTPS production origin', () => {
  const base = {
    DATABASE_URL: 'postgresql://localhost/test',
    FRONTEND_ORIGIN: 'https://app.example',
    JWT_SECRET: secret,
    NODE_ENV: 'production',
  };
  expect(serverEnvSchema.safeParse(base).success).toBe(true);
  for (const override of [
    { JWT_SECRET: 'short' },
    { DATABASE_URL: undefined },
    { FRONTEND_ORIGIN: undefined },
    { FRONTEND_ORIGIN: 'http://app.example' },
    { FRONTEND_ORIGIN: 'https://app.example/path' },
  ]) {
    expect(serverEnvSchema.safeParse({ ...base, ...override }).success).toBe(
      false,
    );
  }
});
