import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.ts';
import { authorizeRoles, createSession } from '../auth/session.js';
import { validateRequest } from '../http.js';
import { pageSchema, readPage } from '../lists.js';
import { ratingAggregateColumns } from '../stores.js';

const ratingsSchema = pageSchema.extend({
  sortBy: z.enum(['name', 'email', 'score', 'createdAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

const ratingsSort = {
  name: Prisma.sql`"name"`,
  email: Prisma.sql`"email"`,
  score: Prisma.sql`"score"`,
  createdAt: Prisma.sql`"createdAt"`,
};

export function createOwnerRouter(options) {
  const { prisma } = options;
  const { authenticate } = createSession(options);
  const router = Router();
  router.use(authenticate, authorizeRoles('STORE_OWNER'));

  router.get('/dashboard', async (_request, response) => {
    const { id } = response.locals.account;
    const [store] = await prisma.$queryRaw`
      SELECT s."id", s."name", s."email", s."address", ${ratingAggregateColumns}
      FROM "Store" AS s
      LEFT JOIN "Rating" AS r ON r."storeId" = s."id"
      WHERE s."ownerId" = ${id}::uuid
      GROUP BY s."id"
    `;
    response.json({ data: { store: store ?? null } });
  });

  router.get(
    '/ratings',
    validateRequest('query', ratingsSchema),
    async (_request, response) => {
      const { account, query } = response.locals;
      const { items, pagination } = await readPage(
        prisma,
        query,
        ratingsSort,
        Prisma.sql`
      SELECT r."id", u."name", u."email", r."score", r."createdAt", r."updatedAt"
      FROM "Store" AS s
      JOIN "Rating" AS r ON r."storeId" = s."id"
      JOIN "User" AS u ON u."id" = r."userId"
      WHERE s."ownerId" = ${account.id}::uuid
    `,
      );
      response.json({ data: { ratings: items, pagination } });
    },
  );

  return router;
}
