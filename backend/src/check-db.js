import { z } from 'zod';
import { createPrismaClient } from './db.js';

const databaseUrl = z
  .url({ protocol: /^postgres(?:ql)?$/ })
  .safeParse(process.env.DATABASE_URL);

if (!databaseUrl.success) {
  console.error('Set DATABASE_URL to a valid PostgreSQL connection URL.');
  process.exit(1);
}

const prisma = createPrismaClient(databaseUrl.data, { query_timeout: 5000 });

try {
  await prisma.$queryRaw`SELECT 1`;
  console.log('PostgreSQL connection verified through Prisma.');
} catch (error) {
  const code = typeof error.code === 'string' ? ` (${error.code})` : '';
  console.error(`PostgreSQL connection check failed${code}.`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
