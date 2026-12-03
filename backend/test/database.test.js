import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { databaseFixtures } from './db-fixtures.js';

const { withRollback } = databaseFixtures();

function createUser(tx, data = {}) {
  return tx.user.create({
    data: {
      name: 'Aditi Suresh Narayanan',
      address: 'Camp, Pune, Maharashtra 411001',
      email: `${randomUUID()}@test.example`,
      passwordHash: 'unused-in-database-tests',
      ...data,
    },
  });
}

function createStore(tx, data = {}) {
  return tx.store.create({
    data: {
      name: 'Camp Corner Grocers',
      address: 'Camp, Pune, Maharashtra 411001',
      email: `${randomUUID()}@test.example`,
      ...data,
    },
  });
}

describe('PostgreSQL schema', () => {
  test('normalizes email on insert and update and rejects duplicates across case', () =>
    withRollback(async (tx) => {
      const email = `${randomUUID()}@test.example`;
      const user = await createUser(tx, {
        email: `  ${email.toUpperCase()}  `,
      });
      expect(user.email).toBe(email);

      const updatedEmail = `${randomUUID()}@test.example`;
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { email: updatedEmail.toUpperCase() },
      });
      expect(updated.email).toBe(updatedEmail);
      await expect(
        createUser(tx, { email: updatedEmail }),
      ).rejects.toMatchObject({ code: 'P2002' });
    }));

  test('rejects user names below the minimum length', () =>
    withRollback(async (tx) => {
      await expect(createUser(tx, { name: 'Aditi' })).rejects.toThrow(
        'User_name_length_check',
      );
    }));

  test('allows unassigned stores and rejects a second store for the same owner', () =>
    withRollback(async (tx) => {
      const owner = await createUser(tx, { role: 'STORE_OWNER' });
      expect((await createStore(tx)).ownerId).toBeNull();
      expect((await createStore(tx)).ownerId).toBeNull();
      await createStore(tx, { ownerId: owner.id });
      await expect(
        createStore(tx, { ownerId: owner.id }),
      ).rejects.toMatchObject({ code: 'P2002' });
    }));

  test('rejects a second rating for the same user and store', () =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const store = await createStore(tx);
      const data = { userId: user.id, storeId: store.id, score: 4 };
      await tx.rating.create({ data });
      await expect(
        tx.rating.create({ data: { ...data, score: 5 } }),
      ).rejects.toMatchObject({
        code: 'P2002',
      });
    }));

  test.each([0, 6])('rejects an out-of-range score of %i', (score) =>
    withRollback(async (tx) => {
      const user = await createUser(tx);
      const store = await createStore(tx);
      await expect(
        tx.rating.create({
          data: { userId: user.id, storeId: store.id, score },
        }),
      ).rejects.toThrow('Rating_score_range_check');
    }),
  );

  test('rejects an invalid store owner foreign key', () =>
    withRollback(async (tx) => {
      await expect(
        createStore(tx, { ownerId: randomUUID() }),
      ).rejects.toMatchObject({
        code: 'P2003',
      });
    }));

  test.each(['userId', 'storeId'])(
    'rejects an invalid rating %s foreign key',
    (field) =>
      withRollback(async (tx) => {
        const user = await createUser(tx);
        const store = await createStore(tx);
        const data = {
          userId: user.id,
          storeId: store.id,
          score: 4,
          [field]: randomUUID(),
        };
        await expect(tx.rating.create({ data })).rejects.toMatchObject({
          code: 'P2003',
        });
      }),
  );

  test('recalculates a store average from current scores and returns null for no ratings', () =>
    withRollback(async (tx) => {
      const firstUser = await createUser(tx);
      const secondUser = await createUser(tx);
      const store = await createStore(tx);
      const aggregate = { where: { storeId: store.id }, _avg: { score: true } };

      expect((await tx.rating.aggregate(aggregate))._avg.score).toBeNull();
      const rating = await tx.rating.create({
        data: { userId: firstUser.id, storeId: store.id, score: 1 },
      });
      await tx.rating.create({
        data: { userId: secondUser.id, storeId: store.id, score: 4 },
      });
      expect((await tx.rating.aggregate(aggregate))._avg.score).toBe(2.5);

      await tx.rating.update({ where: { id: rating.id }, data: { score: 5 } });
      expect((await tx.rating.aggregate(aggregate))._avg.score).toBe(4.5);
    }));

  test('clears ownership and cascades ratings only when their parent is removed', () =>
    withRollback(async (tx) => {
      const owner = await createUser(tx, { role: 'STORE_OWNER' });
      const firstUser = await createUser(tx);
      const secondUser = await createUser(tx);
      const store = await createStore(tx, { ownerId: owner.id });
      await tx.rating.createMany({
        data: [firstUser, secondUser].map(({ id: userId }) => ({
          userId,
          storeId: store.id,
          score: 5,
        })),
      });

      await tx.user.delete({ where: { id: owner.id } });
      expect(
        (await tx.store.findUniqueOrThrow({ where: { id: store.id } })).ownerId,
      ).toBeNull();
      expect(await tx.rating.count({ where: { storeId: store.id } })).toBe(2);

      await tx.user.delete({ where: { id: firstUser.id } });
      expect(await tx.rating.count({ where: { storeId: store.id } })).toBe(1);

      await tx.store.delete({ where: { id: store.id } });
      expect(await tx.rating.count({ where: { storeId: store.id } })).toBe(0);
    }));
});
