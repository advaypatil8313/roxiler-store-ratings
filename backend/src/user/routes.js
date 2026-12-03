import { json, Router } from 'express';
import { z } from 'zod';
import { authorizeRoles, createSession } from '../auth/session.js';
import { ApiError, requireTrustedOrigin, validateRequest } from '../http.js';
import { idSchema, storeSearchSchema } from '../lists.js';
import { listStores } from '../stores.js';

const listSchema = storeSearchSchema.extend({
  sortBy: z.enum(['name', 'address', 'averageRating']).default('name'),
});

const ratingSchema = z.strictObject({ score: z.number().int().min(1).max(5) });

async function saveRating(prisma, userId, storeId, score) {
  return prisma.$transaction(
    async (tx) => {
      // Serialize rating changes for this store so the aggregate includes the preceding commit.
      const [store] = await tx.$queryRaw`
      SELECT "id" FROM "Store" WHERE "id" = ${storeId}::uuid FOR NO KEY UPDATE
    `;
      if (!store)
        throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found.');

      const [rating] = await tx.$queryRaw`
      INSERT INTO "Rating" ("userId", "storeId", "score", "updatedAt")
      VALUES (${userId}::uuid, ${storeId}::uuid, ${score}::smallint, statement_timestamp())
      ON CONFLICT ("userId", "storeId") DO UPDATE
        SET "score" = EXCLUDED."score", "updatedAt" = EXCLUDED."updatedAt"
      RETURNING "id", "storeId", "score", "createdAt", "updatedAt"
    `;
      const { _avg, _count } = await tx.rating.aggregate({
        where: { storeId },
        _avg: { score: true },
        _count: true,
      });
      return {
        rating,
        store: { id: storeId, averageRating: _avg.score, ratingCount: _count },
      };
    },
    { isolationLevel: 'ReadCommitted' },
  );
}

export function createUserRouter(options) {
  const { prisma, frontendOrigin } = options;
  const { authenticate } = createSession(options);
  const router = Router();
  router.use(
    authenticate,
    authorizeRoles('USER'),
    requireTrustedOrigin(frontendOrigin),
  );

  router.get(
    '/stores',
    validateRequest('query', listSchema),
    async (_request, response) => {
      const { account, query } = response.locals;
      response.json({ data: await listStores(prisma, query, account.id) });
    },
  );

  router.put(
    '/stores/:id/rating',
    validateRequest('params', idSchema),
    json({ limit: '8kb' }),
    validateRequest('body', ratingSchema),
    async (_request, response) => {
      const { account, params, body } = response.locals;
      const data = await saveRating(prisma, account.id, params.id, body.score);
      response.json({ data });
    },
  );

  return router;
}
