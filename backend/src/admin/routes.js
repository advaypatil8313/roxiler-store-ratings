import { json, Router } from 'express';
import { createAccount } from '../auth/accounts.js';
import {
  authorizeRoles,
  createSession,
  publicUserFields,
} from '../auth/session.js';
import { ApiError, requireTrustedOrigin, validateRequest } from '../http.js';
import { idSchema } from '../lists.js';
import { listStores } from '../stores.js';
import { countDashboard, listUsers } from './queries.js';
import {
  createStoreSchema,
  createUserSchema,
  storeListSchema,
  storeOwnerSchema,
  userListSchema,
} from './validation.js';

const storeFields = {
  id: true,
  name: true,
  email: true,
  address: true,
  ownerId: true,
};

async function changeStore(prisma, ownerId, write) {
  try {
    return await prisma.$transaction(async (tx) => {
      if (ownerId !== null) {
        // Keep the owner present and eligible while the store write commits.
        const [owner] = await tx.$queryRaw`
          SELECT "role"::text AS "role" FROM "User" WHERE "id" = ${ownerId}::uuid FOR SHARE
        `;
        if (!owner)
          throw new ApiError(404, 'OWNER_NOT_FOUND', 'Store owner not found.');
        if (owner.role !== 'STORE_OWNER') {
          throw new ApiError(
            400,
            'INVALID_OWNER_ROLE',
            'Assigned user must have the STORE_OWNER role.',
          );
        }
      }
      return write(tx);
    });
  } catch (error) {
    if (error.code === 'P2002')
      throw new ApiError(
        409,
        'OWNER_ALREADY_ASSIGNED',
        'Owner already has a store.',
      );
    if (error.code === 'P2025')
      throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found.');
    throw error;
  }
}

export function createAdminRouter(options) {
  const { prisma } = options;
  const { authenticate } = createSession(options);
  const router = Router();
  const parseJson = json({ limit: '8kb' });
  router.use(
    authenticate,
    authorizeRoles('ADMIN'),
    requireTrustedOrigin(options.frontendOrigin),
  );

  router.get('/stats', async (_request, response) => {
    response.json({ data: await countDashboard(prisma) });
  });

  router.post(
    '/users',
    parseJson,
    validateRequest('body', createUserSchema),
    async (_request, response) => {
      const input = response.locals.body;
      const user = await createAccount(prisma, input, input.role);
      response.status(201).json({ data: { user } });
    },
  );

  router.get(
    '/users',
    validateRequest('query', userListSchema),
    async (_request, response) => {
      response.json({ data: await listUsers(prisma, response.locals.query) });
    },
  );

  router.get(
    '/users/:id',
    validateRequest('params', idSchema),
    async (_request, response) => {
      const user = await prisma.user.findUnique({
        where: { id: response.locals.params.id },
        select: { ...publicUserFields, store: { select: storeFields } },
      });
      if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');

      const { store, ...details } = user;
      if (details.role === 'STORE_OWNER') {
        details.store = null;
        if (store) {
          const { _avg } = await prisma.rating.aggregate({
            where: { storeId: store.id },
            _avg: { score: true },
          });
          details.store = { ...store, averageRating: _avg.score };
        }
      }
      response.json({ data: { user: details } });
    },
  );

  router.post(
    '/stores',
    parseJson,
    validateRequest('body', createStoreSchema),
    async (_request, response) => {
      const { ownerId = null, ...input } = response.locals.body;
      const store = await changeStore(prisma, ownerId, (tx) =>
        tx.store.create({ data: { ...input, ownerId }, select: storeFields }),
      );
      response.status(201).json({ data: { store } });
    },
  );

  router.get(
    '/stores',
    validateRequest('query', storeListSchema),
    async (_request, response) => {
      response.json({ data: await listStores(prisma, response.locals.query) });
    },
  );

  router.patch(
    '/stores/:id/owner',
    validateRequest('params', idSchema),
    parseJson,
    validateRequest('body', storeOwnerSchema),
    async (_request, response) => {
      const { ownerId } = response.locals.body;
      const store = await changeStore(prisma, ownerId, (tx) =>
        tx.store.update({
          where: { id: response.locals.params.id },
          data: { ownerId },
          select: storeFields,
        }),
      );
      response.json({ data: { store } });
    },
  );

  return router;
}
