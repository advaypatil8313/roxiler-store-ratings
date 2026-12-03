import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';

export function createPrismaClient(connectionString, poolOptions = {}) {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionTimeoutMillis: 5000,
      ...poolOptions,
      connectionString,
    }),
  });
}
