import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { afterAll } from 'vitest';
import { createPrismaClient } from '../src/db.js';

export function databaseFixtures() {
  const envFile = new URL('../../.env', import.meta.url);
  if (existsSync(envFile)) loadEnvFile(envFile);

  const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      'Set TEST_DATABASE_URL or DATABASE_URL to a migrated PostgreSQL database.',
    );
  }

  const prisma = createPrismaClient(databaseUrl);
  afterAll(() => prisma.$disconnect());

  async function withRollback(run, options = {}) {
    const rollback = new Error('Roll back database test fixtures');
    try {
      await prisma.$transaction(
        async (tx) => {
          await run(tx);
          throw rollback;
        },
        { timeout: 15_000, ...options },
      );
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }

  async function withCommittedFixtures(run) {
    const domain = `@${randomUUID()}.test.example`;
    const email = () => randomUUID() + domain;
    try {
      await run(email);
    } finally {
      await prisma.$transaction([
        prisma.store.deleteMany({ where: { email: { endsWith: domain } } }),
        prisma.user.deleteMany({ where: { email: { endsWith: domain } } }),
      ]);
    }
  }

  return { prisma, withRollback, withCommittedFixtures };
}
