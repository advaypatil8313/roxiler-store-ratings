import { Prisma } from '../../generated/prisma/client.ts';
import {
  readPage,
  textColumns,
  textConditions,
  whereConditions,
} from '../lists.js';

const userColumns = { ...textColumns, role: Prisma.sql`"role"` };

export async function countDashboard(prisma) {
  const [stats] = await prisma.$queryRaw`
    SELECT
      (SELECT COUNT(*)::integer FROM "User") AS "totalUsers",
      (SELECT COUNT(*)::integer FROM "Store") AS "totalStores",
      (SELECT COUNT(*)::integer FROM "Rating") AS "totalRatings"
  `;
  return stats;
}

export async function listUsers(prisma, query) {
  const conditions = textConditions(query);
  if (query.role !== undefined)
    conditions.push(Prisma.sql`"role" = ${query.role}::"Role"`);

  const { items, pagination } = await readPage(
    prisma,
    query,
    userColumns,
    Prisma.sql`
    SELECT "id", "name", "email", "address", "role"::text AS "role"
    FROM "User"
    ${whereConditions(conditions)}
  `,
  );
  return { users: items, pagination };
}
