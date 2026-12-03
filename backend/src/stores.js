import { Prisma } from '../generated/prisma/client.ts';
import {
  readPage,
  textColumns,
  textConditions,
  whereConditions,
} from './lists.js';

const storeColumns = {
  ...textColumns,
  averageRating: Prisma.sql`"averageRating"`,
};

export const ratingAggregateColumns = Prisma.sql`
  AVG(r."score")::double precision AS "averageRating",
  COUNT(r."id")::integer AS "ratingCount"
`;

export async function listStores(prisma, query, viewerId) {
  const visibleColumn =
    viewerId === undefined
      ? Prisma.sql`s."email"`
      : Prisma.sql`MAX(r."score") FILTER (WHERE r."userId" = ${viewerId}::uuid) AS "submittedRating"`;
  const { items, pagination } = await readPage(
    prisma,
    query,
    storeColumns,
    Prisma.sql`
    SELECT s."id", s."name", s."address", ${visibleColumn}, ${ratingAggregateColumns}
    FROM "Store" AS s
    LEFT JOIN "Rating" AS r ON r."storeId" = s."id"
    ${whereConditions(textConditions(query))}
    GROUP BY s."id"
  `,
  );
  return { stores: items, pagination };
}
