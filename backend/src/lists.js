import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.ts';

export const idSchema = z.strictObject({ id: z.uuid() });

function pageInteger(max) {
  return z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.number().int().max(max));
}

export const pageSchema = z.strictObject({
  page: pageInteger(10_000).default(1),
  pageSize: pageInteger(100).default(20),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

function filter(max) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (value) => !value.includes('\0'),
      'Null characters are not allowed.',
    )
    .optional();
}

export const storeSearchSchema = pageSchema.extend({
  name: filter(120),
  address: filter(400),
});

export const directorySearchSchema = storeSearchSchema.extend({
  email: filter(254),
});

export const textColumns = {
  name: Prisma.sql`"name"`,
  email: Prisma.sql`"email"`,
  address: Prisma.sql`"address"`,
};

export function textConditions(query) {
  return Object.entries(textColumns)
    .filter(([key]) => query[key] !== undefined)
    .map(([key, column]) => {
      const escaped = query[key].replace(
        /[\\%_]/g,
        (character) => '\\' + character,
      );
      return Prisma.sql`${column} ILIKE ${'%' + escaped + '%'}`;
    });
}

export function whereConditions(conditions) {
  return conditions.length
    ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
    : Prisma.empty;
}

export async function readPage(prisma, query, columns, rows) {
  const direction =
    query.sortOrder === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const order = Prisma.sql`${columns[query.sortBy]} ${direction} NULLS LAST, "id" ASC`;
  const offset = (query.page - 1) * query.pageSize;

  const [{ items, total }] = await prisma.$queryRaw`
    WITH filtered AS (${rows}), page AS (
      SELECT * FROM filtered ORDER BY ${order} LIMIT ${query.pageSize} OFFSET ${offset}
    )
    SELECT (SELECT COUNT(*)::integer FROM filtered) AS "total",
           COALESCE((SELECT jsonb_agg(page ORDER BY ${order}) FROM page), '[]'::jsonb) AS "items"
  `;
  return {
    items,
    pagination: { page: query.page, pageSize: query.pageSize, total },
  };
}
