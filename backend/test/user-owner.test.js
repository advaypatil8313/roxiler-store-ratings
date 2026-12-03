import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { databaseFixtures } from './db-fixtures.js';

const { prisma, withRollback, withCommittedFixtures } = databaseFixtures();
const secret = randomBytes(32).toString('hex');
const origin = 'http://127.0.0.1:5173';
const password = 'Current!123';
const passwordHash = await bcrypt.hash(password, 4);
const storePath = '/api/user/stores';
const ownerDashboard = '/api/owner/dashboard';
const ownerRatings = '/api/owner/ratings';

function apiFor(db) {
  return request(
    createApp({ prisma: db, secret, frontendOrigin: origin, secure: false }),
  );
}

function addUser(db, data = {}) {
  return db.user.create({
    data: {
      name: 'Aditi Suresh Narayanan',
      address: 'Camp, Pune, Maharashtra 411001',
      email: `${randomUUID()}@test.example`,
      passwordHash,
      ...data,
    },
  });
}

function addStore(db, data = {}) {
  return db.store.create({
    data: {
      name: 'Camp Corner Groceries',
      address: 'Camp, Pune, Maharashtra 411001',
      email: `${randomUUID()}@test.example`,
      ...data,
    },
  });
}

function addRating(db, user, store, score, data = {}) {
  return db.rating.create({
    data: { userId: user.id, storeId: store.id, score, ...data },
  });
}

async function login(api, user) {
  const response = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: user.email, password })
    .expect(200);
  return response.headers['set-cookie'][0].split(';')[0];
}

function putRating(api, cookie, storeId, body) {
  return api
    .put(`${storePath}/${storeId}/rating`)
    .set('Cookie', cookie)
    .set('Origin', origin)
    .send(body);
}

const userEndpoints = [
  ['get', storePath],
  ['put', `${storePath}/${randomUUID()}/rating`],
];
const ownerEndpoints = [
  ['get', ownerDashboard],
  ['get', ownerRatings],
];

test('all normal-user and owner routes require authentication', async () => {
  const api = apiFor(prisma);
  for (const [method, path] of [...userEndpoints, ...ownerEndpoints]) {
    await api[method](path).expect(401);
  }
});

test.each([
  ['ADMIN', [...userEndpoints, ...ownerEndpoints]],
  ['USER', ownerEndpoints],
  ['STORE_OWNER', userEndpoints],
])('%s cannot use protected endpoints outside its role', (role, endpoints) =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const cookie = await login(api, await addUser(tx, { role }));
    for (const [method, path] of endpoints) {
      const denied = await api[method](path)
        .set('Cookie', cookie)
        .set('Origin', origin)
        .set('X-Role', role === 'USER' ? 'STORE_OWNER' : 'USER')
        .expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');
    }
  }),
);

test('user store listing returns overall and personal ratings without exposing another user’s rating', () =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const viewer = await addUser(tx);
    const other = await addUser(tx);
    const cookie = await login(api, viewer);
    const address = `Kothrud ${randomUUID()}`;
    const rated = await addStore(tx, {
      name: 'Alpha Neighbourhood Market',
      address,
    });
    const ratedByOther = await addStore(tx, {
      name: 'Bravo Neighbourhood Market',
      address,
    });
    const unrated = await addStore(tx, {
      name: 'Charlie Neighbourhood Market',
      address,
    });
    await addRating(tx, viewer, rated, 2);
    await addRating(tx, other, rated, 5);
    await addRating(tx, other, ratedByOther, 4);

    const response = await api
      .get(storePath)
      .set('Cookie', cookie)
      .query({ address: address.toUpperCase() })
      .expect('Cache-Control', 'no-store')
      .expect(200);
    expect(response.body.data).toEqual({
      stores: [
        {
          id: rated.id,
          name: rated.name,
          address,
          averageRating: 3.5,
          ratingCount: 2,
          submittedRating: 2,
        },
        {
          id: ratedByOther.id,
          name: ratedByOther.name,
          address,
          averageRating: 4,
          ratingCount: 1,
          submittedRating: null,
        },
        {
          id: unrated.id,
          name: unrated.name,
          address,
          averageRating: null,
          ratingCount: 0,
          submittedRating: null,
        },
      ],
      pagination: { page: 1, pageSize: 20, total: 3 },
    });
    const otherCookie = await login(api, other);
    const otherView = await api
      .get(storePath)
      .set('Cookie', otherCookie)
      .query({ address })
      .expect(200);
    expect(
      otherView.body.data.stores.map(({ submittedRating }) => submittedRating),
    ).toEqual([5, 4, null]);
  }));

test('store search matches name or address independently and intersects combined literal filters', () =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const cookie = await login(api, await addUser(tx));
    const marker = randomUUID().slice(0, 12);
    const name = `Camp% Market ${marker}`;
    const address = `Pune Quarter ${marker}`;
    const match = await addStore(tx, { name, address });
    const nameOnly = await addStore(tx, { name, address: 'Mumbai Central' });
    const addressOnly = await addStore(tx, {
      name: `CampX Market ${marker}`,
      address,
    });

    const matchingIds = async (query) => {
      const { body } = await api
        .get(storePath)
        .set('Cookie', cookie)
        .query(query)
        .expect(200);
      return body.data.stores.map(({ id }) => id).sort();
    };
    expect(await matchingIds({ name: name.toUpperCase() })).toEqual(
      [match.id, nameOnly.id].sort(),
    );
    expect(await matchingIds({ address: address.toUpperCase() })).toEqual(
      [match.id, addressOnly.id].sort(),
    );
    expect(
      await matchingIds({
        name: name.toUpperCase(),
        address: address.toUpperCase(),
      }),
    ).toEqual([match.id]);
  }));

test('store sorting is global across pages and leaves unrated stores last in both directions', () =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const viewer = await addUser(tx);
    const cookie = await login(api, viewer);
    const marker = `Pune ${randomUUID()}`;
    const alpha = await addStore(tx, {
      name: 'Alpha Neighbourhood Market',
      address: `${marker} D`,
    });
    const bravo = await addStore(tx, {
      name: 'Bravo Neighbourhood Market',
      address: `${marker} C`,
    });
    const charlie = await addStore(tx, {
      name: 'Charlie Neighbourhood Market',
      address: `${marker} B`,
    });
    const delta = await addStore(tx, {
      name: 'Delta Neighbourhood Market',
      address: `${marker} A`,
    });
    await addRating(tx, viewer, alpha, 5);
    await addRating(tx, viewer, bravo, 1);
    await addRating(tx, viewer, delta, 3);

    const variants = [
      ['name', 'asc', [alpha, bravo, charlie, delta]],
      ['name', 'desc', [delta, charlie, bravo, alpha]],
      ['address', 'asc', [delta, charlie, bravo, alpha]],
      ['address', 'desc', [alpha, bravo, charlie, delta]],
      ['averageRating', 'asc', [bravo, delta, alpha, charlie]],
      ['averageRating', 'desc', [alpha, delta, bravo, charlie]],
    ];
    for (const [sortBy, sortOrder, expected] of variants) {
      const ids = [];
      for (const page of [1, 2]) {
        const response = await api
          .get(storePath)
          .set('Cookie', cookie)
          .query({ address: marker, page, pageSize: 2, sortBy, sortOrder })
          .expect(200);
        expect(response.body.data.pagination).toEqual({
          page,
          pageSize: 2,
          total: 4,
        });
        ids.push(...response.body.data.stores.map(({ id }) => id));
      }
      expect(ids).toEqual(expected.map(({ id }) => id));
    }
    const empty = await api
      .get(storePath)
      .set('Cookie', cookie)
      .query({ address: marker, page: 3, pageSize: 2 })
      .expect(200);
    expect(empty.body.data).toEqual({
      stores: [],
      pagination: { page: 3, pageSize: 2, total: 4 },
    });
    for (const query of [
      { page: 0 },
      { pageSize: 101 },
      { sortBy: 'email' },
      { sortOrder: 'wrong' },
    ]) {
      await api.get(storePath).set('Cookie', cookie).query(query).expect(400);
    }
  }));

test('a user can submit and modify a rating while keeping the same row and rating count', () =>
  withCommittedFixtures(async (email) => {
    const api = apiFor(prisma);
    const user = await addUser(prisma, { email: email() });
    const other = await addUser(prisma, { email: email() });
    const store = await addStore(prisma, { email: email() });
    const cookie = await login(api, user);
    await addRating(prisma, other, store, 3);

    const first = await putRating(api, cookie, store.id, { score: 1 }).expect(
      200,
    );
    expect(first.body.data).toEqual({
      rating: {
        id: expect.any(String),
        storeId: store.id,
        score: 1,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
      store: { id: store.id, averageRating: 2, ratingCount: 2 },
    });
    const updated = await putRating(api, cookie, store.id, { score: 5 }).expect(
      200,
    );
    expect(updated.body.data.rating).toMatchObject({
      id: first.body.data.rating.id,
      storeId: store.id,
      score: 5,
      createdAt: first.body.data.rating.createdAt,
    });
    expect(updated.body.data.store).toEqual({
      id: store.id,
      averageRating: 4,
      ratingCount: 2,
    });
    const [mine, theirs] = await Promise.all(
      [user, other].map(({ id }) =>
        prisma.rating.findUniqueOrThrow({
          where: { userId_storeId: { userId: id, storeId: store.id } },
        }),
      ),
    );
    expect(mine.score).toBe(5);
    expect(theirs.score).toBe(3);
    expect(await prisma.rating.count({ where: { storeId: store.id } })).toBe(2);
  }));

test('rating writes reject malformed scores, store IDs, and attempts to impersonate another reviewer', () =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const user = await addUser(tx);
    const other = await addUser(tx);
    const cookie = await login(api, user);
    const store = await addStore(tx);

    for (const score of [0, 6, 2.5, '3', null, undefined, true]) {
      await putRating(api, cookie, store.id, { score }).expect(400);
    }
    const spoofed = await putRating(api, cookie, store.id, {
      score: 3,
      userId: other.id,
    }).expect(400);
    expect(spoofed.body.error.code).toBe('VALIDATION_ERROR');
    await putRating(api, cookie, 'not-a-uuid', { score: 3 }).expect(400);
    expect(await tx.rating.count({ where: { storeId: store.id } })).toBe(0);
  }));

test('rating PUT advertises CORS support, requires the trusted origin and returns 404 for a missing store', () =>
  withCommittedFixtures(async (email) => {
    const api = apiFor(prisma);
    const cookie = await login(api, await addUser(prisma, { email: email() }));
    const missingId = randomUUID();
    const path = `${storePath}/${missingId}/rating`;
    const preflight = await api
      .options(path)
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'PUT')
      .expect('Access-Control-Allow-Origin', origin)
      .expect(204);
    expect(
      preflight.headers['access-control-allow-methods'].split(/,\s*/),
    ).toContain('PUT');
    for (const untrusted of [undefined, 'https://untrusted.example']) {
      const submission = api.put(path).set('Cookie', cookie).send({ score: 3 });
      if (untrusted) submission.set('Origin', untrusted);
      const response = await submission.expect(403);
      expect(response.body.error.code).toBe('ORIGIN_FORBIDDEN');
    }
    const notFound = await putRating(api, cookie, missingId, {
      score: 3,
    }).expect(404);
    expect(notFound.body.error.code).toBe('STORE_NOT_FOUND');
  }));

test('concurrent rating submissions for one user create one row', () =>
  withCommittedFixtures(async (email) => {
    const api = apiFor(prisma);
    const user = await addUser(prisma, { email: email() });
    const store = await addStore(prisma, { email: email() });
    const cookie = await login(api, user);
    const scores = [1, 4, 5];
    const results = await Promise.all(
      scores.map((score) =>
        putRating(api, cookie, store.id, { score }).expect(200),
      ),
    );
    const rows = await prisma.rating.findMany({ where: { storeId: store.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(user.id);
    expect(scores).toContain(rows[0].score);
    for (const [index, { body }] of results.entries()) {
      expect(body.data.rating).toMatchObject({
        id: rows[0].id,
        score: scores[index],
      });
      expect(body.data.store).toMatchObject({
        averageRating: scores[index],
        ratingCount: 1,
      });
    }
  }));

test('concurrent submissions by different users return the correct final aggregate', () =>
  withCommittedFixtures(async (email) => {
    const api = apiFor(prisma);
    const users = await Promise.all([
      addUser(prisma, { email: email() }),
      addUser(prisma, { email: email() }),
    ]);
    const store = await addStore(prisma, { email: email() });
    const cookies = await Promise.all(users.map((user) => login(api, user)));
    const submissions = await Promise.all(
      cookies.map((cookie, index) =>
        putRating(api, cookie, store.id, { score: index === 0 ? 1 : 4 }).expect(
          200,
        ),
      ),
    );
    const summaries = submissions
      .map(({ body }) => body.data.store)
      .sort((a, b) => a.ratingCount - b.ratingCount);
    expect(summaries.map(({ ratingCount }) => ratingCount)).toEqual([1, 2]);
    expect(summaries[1]).toEqual({
      id: store.id,
      averageRating: 2.5,
      ratingCount: 2,
    });
  }));

test('owner dashboard and reviewer listings are restricted to the current assignment', () =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const owner = await addUser(tx, { role: 'STORE_OWNER' });
    const otherOwner = await addUser(tx, { role: 'STORE_OWNER' });
    const store = await addStore(tx, { ownerId: owner.id });
    const otherStore = await addStore(tx, { ownerId: otherOwner.id });
    const first = await addUser(tx);
    const second = await addUser(tx);
    const third = await addUser(tx);
    const [r1, r2] = await Promise.all([
      addRating(tx, first, store, 3),
      addRating(tx, second, store, 4),
      addRating(tx, third, otherStore, 1),
    ]);
    const cookie = await login(api, owner);
    const dashboard = await api
      .get(ownerDashboard)
      .set('Cookie', cookie)
      .query({ storeId: otherStore.id })
      .expect(200);
    expect(dashboard.body.data.store).toEqual({
      id: store.id,
      name: store.name,
      email: store.email,
      address: store.address,
      averageRating: 3.5,
      ratingCount: 2,
    });

    const ratings = await api
      .get(ownerRatings)
      .set('Cookie', cookie)
      .expect(200);
    expect(ratings.body.data.pagination.total).toBe(2);
    expect(ratings.body.data.ratings).toEqual(
      expect.arrayContaining(
        [r1, r2].map((rating, index) => ({
          id: rating.id,
          score: rating.score,
          name: [first, second][index].name,
          email: [first, second][index].email,
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        })),
      ),
    );
    for (const row of ratings.body.data.ratings) {
      const rating = [r1, r2].find(({ id }) => id === row.id);
      expect(new Date(row.createdAt)).toEqual(rating.createdAt);
      expect(new Date(row.updatedAt)).toEqual(rating.updatedAt);
    }
    await api
      .get(ownerRatings)
      .set('Cookie', cookie)
      .query({ storeId: otherStore.id })
      .expect(400);
    const otherCookie = await login(api, otherOwner);
    const otherRatings = await api
      .get(ownerRatings)
      .set('Cookie', otherCookie)
      .expect(200);
    expect(otherRatings.body.data.ratings.map(({ email }) => email)).toEqual([
      third.email,
    ]);
  }));

test('reviewers sort in both directions by supported fields and paginate deterministically', () =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const owner = await addUser(tx, { role: 'STORE_OWNER' });
    const store = await addStore(tx, { ownerId: owner.id });
    const cookie = await login(api, owner);
    const names = [
      'Alpha Suresh Narayanan',
      'Bravo Suresh Narayanan',
      'Charlie Suresh Narayanan',
    ];
    const fixtures = [];
    for (const [index, name] of names.entries()) {
      const user = await addUser(tx, {
        name,
        email: `${['b', 'c', 'a'][index]}${randomUUID()}@test.example`,
      });
      const createdAt = new Date(`2025-01-0${[2, 1, 3][index]}T10:00:00Z`);
      const rating = await addRating(tx, user, store, [5, 2, 2][index], {
        createdAt,
      });
      fixtures.push({
        id: rating.id,
        name,
        email: user.email,
        score: rating.score,
        createdAt,
      });
    }
    for (const sortBy of ['name', 'email', 'score', 'createdAt']) {
      for (const sortOrder of ['asc', 'desc']) {
        const expected = [...fixtures].sort((a, b) => {
          if (a[sortBy] < b[sortBy]) return sortOrder === 'asc' ? -1 : 1;
          if (a[sortBy] > b[sortBy]) return sortOrder === 'asc' ? 1 : -1;
          return a.id < b.id ? -1 : 1;
        });
        const ids = [];
        for (const page of [1, 2]) {
          const { body } = await api
            .get(ownerRatings)
            .set('Cookie', cookie)
            .query({ sortBy, sortOrder, page, pageSize: 2 })
            .expect(200);
          expect(body.data.pagination).toEqual({ page, pageSize: 2, total: 3 });
          ids.push(...body.data.ratings.map(({ id }) => id));
        }
        expect(ids).toEqual(expected.map(({ id }) => id));
      }
    }
    for (const query of [
      { page: '1.5' },
      { pageSize: 0 },
      { sortBy: 'passwordHash' },
      { sortOrder: 'wrong' },
    ]) {
      await api
        .get(ownerRatings)
        .set('Cookie', cookie)
        .query(query)
        .expect(400);
    }
  }));

test('unassigned and unrated owners receive empty ratings and null averages as applicable', () =>
  withRollback(async (tx) => {
    const api = apiFor(tx);
    const owner = await addUser(tx, { role: 'STORE_OWNER' });
    const cookie = await login(api, owner);
    await api
      .get(ownerDashboard)
      .set('Cookie', cookie)
      .expect(200, { data: { store: null } });
    const expectEmptyRatings = () =>
      api
        .get(ownerRatings)
        .set('Cookie', cookie)
        .expect(200, {
          data: {
            ratings: [],
            pagination: { page: 1, pageSize: 20, total: 0 },
          },
        });
    await expectEmptyRatings();
    const store = await addStore(tx, { ownerId: owner.id });
    const assigned = await api
      .get(ownerDashboard)
      .set('Cookie', cookie)
      .expect(200);
    expect(assigned.body.data.store).toMatchObject({
      id: store.id,
      averageRating: null,
      ratingCount: 0,
    });
    await expectEmptyRatings();
    await tx.store.update({ where: { id: store.id }, data: { ownerId: null } });
    await api
      .get(ownerDashboard)
      .set('Cookie', cookie)
      .expect(200, { data: { store: null } });
  }));
