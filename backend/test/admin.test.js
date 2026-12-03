import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { databaseFixtures } from './db-fixtures.js';

const { prisma, withRollback, withCommittedFixtures } = databaseFixtures();
const origin = 'http://127.0.0.1:5173';
const secret = randomBytes(32).toString('hex');
const password = 'Current!123';
const passwordHash = await bcrypt.hash(password, 4);
const adminPath = '/api/admin';

function apiFor(db) {
  return request(
    createApp({ prisma: db, secret, frontendOrigin: origin, secure: false }),
  );
}

function profile(overrides = {}) {
  return {
    name: 'Aditi Suresh Narayanan',
    email: `${randomUUID()}@test.example`,
    address: 'Camp, Pune, Maharashtra 411001',
    ...overrides,
  };
}

function createFixtureUser(db, overrides = {}) {
  return db.user.create({ data: { ...profile(overrides), passwordHash } });
}

function createFixtureStore(db, overrides = {}) {
  return db.store.create({
    data: profile({ name: 'Camp Corner Groceries', ...overrides }),
  });
}

async function signIn(api, account) {
  const login = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: account.email, password })
    .expect(200);
  return login.headers['set-cookie'][0].split(';')[0];
}

async function adminClient(db, data = {}) {
  const api = apiFor(db);
  const administrator = await createFixtureUser(db, { ...data, role: 'ADMIN' });
  const cookie = await signIn(api, administrator);
  return {
    api,
    cookie,
    get(path, query = {}) {
      return api
        .get(adminPath + path)
        .set('Cookie', cookie)
        .query(query);
    },
    write(method, path, body) {
      return api[method](adminPath + path)
        .set('Origin', origin)
        .set('Cookie', cookie)
        .send(body);
    },
  };
}

const adminEndpoints = [
  ['get', '/stats'],
  ['post', '/users'],
  ['get', '/users'],
  ['get', `/users/${randomUUID()}`],
  ['post', '/stores'],
  ['get', '/stores'],
  ['patch', `/stores/${randomUUID()}/owner`],
];

function expectNoSecrets(body) {
  expect(JSON.stringify(body)).not.toMatch(
    /passwordHash|"password"|"token"|"jwt"|\$2[aby]\$/i,
  );
}

function expectSorted(rows, expectedRows, sortBy, sortOrder) {
  const direction = sortOrder === 'asc' ? 1 : -1;
  const expected = [...expectedRows].sort((a, b) => {
    if (a[sortBy] < b[sortBy]) return -direction;
    if (a[sortBy] > b[sortBy]) return direction;
    return a.id < b.id ? -1 : 1;
  });
  expect(rows.map(({ id }) => id)).toEqual(expected.map(({ id }) => id));
}

test('every administrator endpoint requires authentication', async () => {
  const api = apiFor(prisma);
  for (const [method, path] of adminEndpoints) {
    await api[method](adminPath + path).expect(401);
  }
});

test.each(['USER', 'STORE_OWNER'])(
  'every administrator endpoint forbids %s',
  (role) =>
    withRollback(async (tx) => {
      const api = apiFor(tx);
      const cookie = await signIn(api, await createFixtureUser(tx, { role }));
      for (const [method, path] of adminEndpoints) {
        await api[method](adminPath + path)
          .set('Origin', origin)
          .set('Cookie', cookie)
          .set('X-Role', 'ADMIN')
          .expect(403, {
            error: {
              code: 'FORBIDDEN',
              message: 'You do not have permission to perform this action.',
            },
          });
      }
    }),
);

test('dashboard statistics match PostgreSQL counts across all three roles', () =>
  withRollback(
    async (tx) => {
      const admin = await adminClient(tx);
      const user = await createFixtureUser(tx, { role: 'USER' });
      await createFixtureUser(tx, { role: 'STORE_OWNER' });
      const store = await createFixtureStore(tx);
      await tx.rating.create({
        data: { userId: user.id, storeId: store.id, score: 5 },
      });
      const [totalUsers, totalStores, totalRatings] = await Promise.all([
        tx.user.count(),
        tx.store.count(),
        tx.rating.count(),
      ]);
      await admin
        .get('/stats')
        .expect('Cache-Control', 'no-store')
        .expect(200, {
          data: {
            totalUsers,
            totalStores,
            totalRatings,
          },
        });
    },
    { isolationLevel: 'RepeatableRead' },
  ));

test.each(['ADMIN', 'USER', 'STORE_OWNER'])(
  'administrator creates %s using shared profile and password rules',
  (role) =>
    withRollback(async (tx) => {
      const admin = await adminClient(tx);
      const input = profile();
      const result = await admin
        .write('post', '/users', {
          ...input,
          name: ` ${input.name} `,
          email: ` ${input.email.toUpperCase()} `,
          password,
          role,
        })
        .expect(201);
      expect(result.body.data.user).toMatchObject({ ...input, role });
      expectNoSecrets(result.body);
      const user = await tx.user.findUniqueOrThrow({
        where: { id: result.body.data.user.id },
      });
      expect(await bcrypt.compare(password, user.passwordHash)).toBe(true);
      const detail = await admin.get(`/users/${user.id}`).expect(200);
      expect(detail.body.data.user).toMatchObject({ ...input, role });
      expectNoSecrets(detail.body);
    }),
);

test('user creation rejects malformed fields, requires a valid role and handles normalized duplicates', () =>
  withRollback(async (tx) => {
    const admin = await adminClient(tx);
    const existing = await createFixtureUser(tx, { role: 'USER' });
    const input = profile({ password, role: 'USER' });
    for (const invalid of [
      { role: undefined },
      { role: 'SUPER_ADMIN' },
      { name: 'Too short' },
      { email: 'not-an-email' },
      { address: 'x'.repeat(401) },
      { password: 'weak' },
      { passwordHash: 'untrusted' },
    ]) {
      await admin.write('post', '/users', { ...input, ...invalid }).expect(400);
    }
    const duplicate = await admin
      .write('post', '/users', {
        ...input,
        email: ` ${existing.email.toUpperCase()} `,
      })
      .expect(409);
    expect(duplicate.body.error.code).toBe('EMAIL_IN_USE');
    expectNoSecrets(duplicate.body);
  }));

test('users support combined case-insensitive filters and literal wildcard characters', () =>
  withRollback(async (tx) => {
    const admin = await adminClient(tx);
    const marker = randomUUID();
    const fixtures = {
      name: 'Aditi Percent% Narayanan',
      email: `fixture@${marker}.test.example`,
      address: 'MG Road, Pune, Maharashtra',
      role: 'USER',
    };
    const match = await createFixtureUser(tx, fixtures);
    await createFixtureUser(tx, {
      ...fixtures,
      name: 'Aditi PercentX Narayanan',
      email: `second@${marker}.test.example`,
    });
    await createFixtureUser(tx, {
      ...fixtures,
      role: 'STORE_OWNER',
      email: `third@${marker}.test.example`,
    });
    await createFixtureUser(tx, {
      ...fixtures,
      address: 'Mumbai Central',
      email: `fourth@${marker}.test.example`,
    });

    const { body } = await admin
      .get('/users', {
        name: 'pERCENT%',
        email: marker.toUpperCase(),
        address: 'mG rOaD',
        role: 'USER',
      })
      .expect(200);
    expect(body.data).toEqual({
      users: [{ id: match.id, ...fixtures }],
      pagination: { page: 1, pageSize: 20, total: 1 },
    });
    expectNoSecrets(body);
  }));

test('user lists sort every allowed column in either direction and paginate with a stable tie breaker', () =>
  withRollback(async (tx) => {
    const admin = await adminClient(tx);
    const address = 'Test Location ' + randomUUID();
    const entries = [
      ['Chandra Prakash Malhotra', 'a', 'Z', 'USER'],
      ['Aditi Suresh Narayanan', 'c', 'Y', 'ADMIN'],
      ['Bhavana Lakshmi Subramaniam', 'b', 'X', 'STORE_OWNER'],
      ['Aditi Suresh Narayanan', 'd', 'Y', 'USER'],
    ];
    const fixtures = await Promise.all(
      entries.map(([name, letter, lane, role]) =>
        createFixtureUser(tx, {
          name,
          email: `${letter}-${randomUUID()}@test.example`,
          address: `${address} ${lane}`,
          role,
        }),
      ),
    );
    for (const sortBy of ['name', 'email', 'address', 'role']) {
      for (const sortOrder of ['asc', 'desc']) {
        const { body } = await admin
          .get('/users', { address, sortBy, sortOrder })
          .expect(200);
        expectSorted(body.data.users, fixtures, sortBy, sortOrder);
      }
    }
    const first = await admin
      .get('/users', { address, pageSize: 2 })
      .expect(200);
    const second = await admin
      .get('/users', { address, page: 2, pageSize: 2 })
      .expect(200);
    expect(first.body.data.pagination).toEqual({
      page: 1,
      pageSize: 2,
      total: 4,
    });
    expect(second.body.data.pagination).toEqual({
      page: 2,
      pageSize: 2,
      total: 4,
    });
    expectSorted(
      [...first.body.data.users, ...second.body.data.users],
      fixtures,
      'name',
      'asc',
    );
    const empty = await admin
      .get('/users', { address, page: 3, pageSize: 2 })
      .expect(200);
    expect(empty.body.data).toEqual({
      users: [],
      pagination: { page: 3, pageSize: 2, total: 4 },
    });
  }));

test.each(['/users', '/stores'])(
  '%s rejects invalid queries and accepts boundary page sizes',
  (path) =>
    withRollback(async (tx) => {
      const admin = await adminClient(tx);
      for (const query of [
        { page: '0' },
        { page: '1.5' },
        { page: '10001' },
        { pageSize: '0' },
        { pageSize: '101' },
        { sortBy: 'passwordHash' },
        { sortOrder: 'sideways' },
        { extra: 'value' },
      ])
        await admin.get(path, query).expect(400);
      await admin.api
        .get(`${adminPath}${path}?page=1&page=2`)
        .set('Cookie', admin.cookie)
        .expect(400);
      await admin.get(path, { name: '  ' }).expect(400);
      await admin.get(path, { role: 'invalid' }).expect(400);
      const response = await admin
        .get(path, { page: 10_000, pageSize: 100 })
        .expect(200);
      expect(response.body.data.pagination).toMatchObject({
        page: 10_000,
        pageSize: 100,
      });
    }),
);

test('store-owner detail returns nulls or the exact aggregate and handles invalid and missing IDs', () =>
  withRollback(async (tx) => {
    const admin = await adminClient(tx);
    await admin.get('/users/not-a-uuid').expect(400);
    await admin.get(`/users/${randomUUID()}`).expect(404);
    const owner = await createFixtureUser(tx, { role: 'STORE_OWNER' });
    const path = `/users/${owner.id}`;
    const unassigned = await admin.get(path).expect(200);
    expect(unassigned.body.data.user.store).toBeNull();
    const store = await createFixtureStore(tx, { ownerId: owner.id });
    const unrated = await admin.get(path).expect(200);
    expect(unrated.body.data.user.store).toMatchObject({
      id: store.id,
      averageRating: null,
    });
    const raters = await Promise.all([
      createFixtureUser(tx),
      createFixtureUser(tx),
    ]);
    await tx.rating.createMany({
      data: raters.map(({ id }, index) => ({
        userId: id,
        storeId: store.id,
        score: index === 0 ? 2 : 5,
      })),
    });
    const rated = await admin.get(path).expect(200);
    expect(rated.body.data.user.store).toEqual({
      id: store.id,
      email: store.email,
      name: store.name,
      address: store.address,
      ownerId: owner.id,
      averageRating: 3.5,
    });
    expectNoSecrets(rated.body);
  }));

test('stores sort by the global average before pagination, retain unrated stores, and support text filters and sorting', () =>
  withRollback(async (tx) => {
    const admin = await adminClient(tx);
    const marker = randomUUID();
    const specs = [
      ['Alpha Neighbourhood Market', 'e', 'A', [5, 4]],
      ['Bravo Neighbourhood Market', 'd', 'B', []],
      ['Charlie Neighbourhood Market', 'c', 'E', [2, 1]],
      ['Delta Neighbourhood Market', 'b', 'D', [4]],
      ['Echo Neighbourhood Market', 'a', 'C', []],
    ];
    const first = await createFixtureUser(tx);
    const second = await createFixtureUser(tx);
    const fixtures = [];
    for (const [name, email, lane, scores] of specs) {
      const store = await createFixtureStore(tx, {
        name,
        email: `${email}@${marker}.test.example`,
        address: `Kothrud Lane ${lane}`,
      });
      fixtures.push(store);
      if (scores.length) {
        await tx.rating.createMany({
          data: scores.map((score, index) => ({
            userId: [first.id, second.id][index],
            storeId: store.id,
            score,
          })),
        });
      }
    }

    await createFixtureStore(tx, {
      name: 'Other Neighbourhood Market',
      address: 'Kothrud Lane A',
    });
    await createFixtureStore(tx, {
      name: 'Other Neighbourhood Market',
      email: `decoy@${marker}.test.example`,
      address: 'Viman Nagar',
    });

    const filter = {
      name: 'nEIGHBOURHOOD MARKET',
      email: marker.toUpperCase(),
      address: 'kOTHRUD',
    };
    const unratedIds = [fixtures[1].id, fixtures[4].id].sort();
    for (const sortOrder of ['asc', 'desc']) {
      const pages = [];
      for (const page of [1, 2, 3]) {
        const { body } = await admin
          .get('/stores', {
            ...filter,
            sortBy: 'averageRating',
            sortOrder,
            page,
            pageSize: 2,
          })
          .expect(200);
        expect(body.data.pagination).toEqual({ page, pageSize: 2, total: 5 });
        pages.push(...body.data.stores);
      }
      const rated =
        sortOrder === 'asc'
          ? [fixtures[2], fixtures[3], fixtures[0]]
          : [fixtures[0], fixtures[3], fixtures[2]];
      expect(pages.map(({ id }) => id)).toEqual([
        ...rated.map(({ id }) => id),
        ...unratedIds,
      ]);
      expect(pages.map(({ averageRating }) => averageRating)).toEqual(
        sortOrder === 'asc'
          ? [1.5, 4, 4.5, null, null]
          : [4.5, 4, 1.5, null, null],
      );
      expect(pages.map(({ ratingCount }) => ratingCount)).toEqual([
        2, 1, 2, 0, 0,
      ]);
      expectNoSecrets(pages);
    }
    for (const sortBy of ['name', 'email', 'address']) {
      for (const sortOrder of ['asc', 'desc']) {
        const { body } = await admin
          .get('/stores', { ...filter, sortBy, sortOrder })
          .expect(200);
        expectSorted(body.data.stores, fixtures, sortBy, sortOrder);
      }
    }
    const noMatch = await admin
      .get('/stores', { ...filter, name: 'Does not match' })
      .expect(200);
    expect(noMatch.body.data).toEqual({
      stores: [],
      pagination: { page: 1, pageSize: 20, total: 0 },
    });
  }));

test('administrator creates stores with or without owners, and can replace and remove the assignment', () =>
  withCommittedFixtures(async (email) => {
    const admin = await adminClient(prisma, { email: email() });
    const firstOwner = await createFixtureUser(prisma, {
      email: email(),
      role: 'STORE_OWNER',
    });
    const secondOwner = await createFixtureUser(prisma, {
      email: email(),
      role: 'STORE_OWNER',
    });
    const input = profile({ name: 'Camp Corner Groceries', email: email() });
    const assigned = await admin
      .write('post', '/stores', { ...input, ownerId: firstOwner.id })
      .expect(201);
    const store = assigned.body.data.store;
    expect(store).toMatchObject({ ...input, ownerId: firstOwner.id });
    const other = await admin
      .write('post', '/stores', { ...input, email: email() })
      .expect(201);
    expect(other.body.data.store.ownerId).toBeNull();

    const replaced = await admin
      .write('patch', `/stores/${store.id}/owner`, { ownerId: secondOwner.id })
      .expect(200);
    expect(replaced.body.data.store.ownerId).toBe(secondOwner.id);
    const reused = await admin
      .write('patch', `/stores/${other.body.data.store.id}/owner`, {
        ownerId: firstOwner.id,
      })
      .expect(200);
    expect(reused.body.data.store.ownerId).toBe(firstOwner.id);
    const cleared = await admin
      .write('patch', `/stores/${store.id}/owner`, { ownerId: null })
      .expect(200);
    expect(cleared.body.data.store.ownerId).toBeNull();
    expect(
      await prisma.store.findUniqueOrThrow({ where: { id: store.id } }),
    ).toMatchObject({ ownerId: null });
  }));

test('store mutations reject bad input, ineligible owners, missing records and duplicate assignments', () =>
  withCommittedFixtures(async (email) => {
    const admin = await adminClient(prisma, { email: email() });
    const candidate = await createFixtureUser(prisma, {
      email: email(),
      role: 'USER',
    });
    const administrator = await createFixtureUser(prisma, {
      email: email(),
      role: 'ADMIN',
    });
    const owner = await createFixtureUser(prisma, {
      email: email(),
      role: 'STORE_OWNER',
    });
    const store = await createFixtureStore(prisma, {
      email: email(),
      ownerId: owner.id,
    });
    const unassigned = await createFixtureStore(prisma, { email: email() });
    const input = profile({ name: 'Camp Corner Groceries', email: email() });
    for (const bad of [
      { name: 'Short' },
      { name: 'x'.repeat(61) },
      { email: 'invalid' },
      { address: '' },
      { ownerId: 'invalid' },
    ]) {
      await admin.write('post', '/stores', { ...input, ...bad }).expect(400);
    }
    const invalidRole = await admin
      .write('post', '/stores', { ...input, ownerId: candidate.id })
      .expect(400);
    expect(invalidRole.body.error.code).toBe('INVALID_OWNER_ROLE');
    await admin
      .write('post', '/stores', { ...input, ownerId: randomUUID() })
      .expect(404);
    const duplicate = await admin
      .write('post', '/stores', { ...input, ownerId: owner.id })
      .expect(409);
    expect(duplicate.body.error.code).toBe('OWNER_ALREADY_ASSIGNED');
    const path = `/stores/${unassigned.id}/owner`;
    await admin.write('patch', path, { ownerId: administrator.id }).expect(400);
    await admin.write('patch', path, { ownerId: randomUUID() }).expect(404);
    await admin.write('patch', path, { ownerId: owner.id }).expect(409);
    await admin.write('patch', path, {}).expect(400);
    await admin.write('patch', path, { ownerId: 'bad' }).expect(400);
    await admin
      .write('patch', '/stores/not-a-uuid/owner', { ownerId: null })
      .expect(400);
    const missing = await admin
      .write('patch', `/stores/${randomUUID()}/owner`, { ownerId: null })
      .expect(404);
    expect(missing.body.error.code).toBe('STORE_NOT_FOUND');
    expect(
      await prisma.store.findUniqueOrThrow({ where: { id: unassigned.id } }),
    ).toMatchObject({ ownerId: null });
    expect(
      await prisma.store.findUniqueOrThrow({ where: { id: store.id } }),
    ).toMatchObject({ ownerId: owner.id });
  }));

test('competing store creation and owner assignment preserve the unique owner constraint', () =>
  withCommittedFixtures(async (email) => {
    const admin = await adminClient(prisma, { email: email() });
    const owner = await createFixtureUser(prisma, {
      email: email(),
      role: 'STORE_OWNER',
    });
    const existing = await createFixtureStore(prisma, { email: email() });
    const [create, assign] = await Promise.all([
      admin.write(
        'post',
        '/stores',
        profile({
          name: 'Camp Corner Groceries',
          email: email(),
          ownerId: owner.id,
        }),
      ),
      admin.write('patch', `/stores/${existing.id}/owner`, {
        ownerId: owner.id,
      }),
    ]);
    expect([create.status, assign.status]).toEqual(
      create.status === 201 ? [201, 409] : [409, 200],
    );
    expect(
      [create, assign].find(({ status }) => status === 409).body.error.code,
    ).toBe('OWNER_ALREADY_ASSIGNED');
    expect(await prisma.store.count({ where: { ownerId: owner.id } })).toBe(1);
  }));

test('administrator writes still require the configured browser origin', () =>
  withRollback(async (tx) => {
    const admin = await adminClient(tx);
    const response = await admin.api
      .post(adminPath + '/stores')
      .set('Cookie', admin.cookie)
      .set('Origin', 'https://untrusted.example')
      .send(profile())
      .expect(403);
    expect(response.body.error.code).toBe('ORIGIN_FORBIDDEN');
  }));
