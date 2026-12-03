import bcrypt from 'bcrypt';
import { json, Router } from 'express';
import { ApiError, rateLimit } from '../http.js';
import { createAccount, hashPassword } from './accounts.js';
import {
  accountFields,
  createSession,
  publicUser,
  unauthenticated,
} from './session.js';
import {
  invalidCredentials,
  loginSchema,
  passwordSchema,
  signupSchema,
  validateBody,
} from './validation.js';

const dummyPasswordHash =
  '$2b$12$PMbC/PZrb3m0P08m0QSD5unBnzAXg7PDD/zmZSr69h4V8SwMN3PJu';
const attemptWindow = 15 * 60 * 1000;

export function createAuthRouter(options) {
  const { prisma } = options;
  const session = createSession(options);
  const router = Router();
  const parseJson = json({ limit: '8kb' });

  router.post(
    '/signup',
    rateLimit(5, attemptWindow),
    parseJson,
    validateBody(signupSchema),
    async (_request, response) => {
      const user = await createAccount(prisma, response.locals.body, 'USER');
      response.status(201).json({ data: { user } });
    },
  );

  router.post(
    '/login',
    rateLimit(10, attemptWindow),
    parseJson,
    validateBody(loginSchema, invalidCredentials),
    async (_request, response) => {
      const { email, password } = response.locals.body;
      const account = await prisma.user.findUnique({
        where: { email },
        select: accountFields,
      });
      const matches = await bcrypt.compare(
        password,
        account?.passwordHash ?? dummyPasswordHash,
      );
      if (!account || !matches) throw invalidCredentials();

      session.issue(response, account);
      response.json({ data: { user: publicUser(account) } });
    },
  );

  router.get('/me', session.authenticate, (_request, response) => {
    response.json({ data: { user: publicUser(response.locals.account) } });
  });

  router.patch(
    '/password',
    session.authenticate,
    parseJson,
    validateBody(passwordSchema),
    async (_request, response) => {
      const { account, body: input } = response.locals;
      if (!(await bcrypt.compare(input.currentPassword, account.passwordHash)))
        throw invalidCredentials();
      if (input.currentPassword === input.newPassword) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'New password must differ from the current password.',
        );
      }

      const passwordHash = await hashPassword(input.newPassword);
      const result = await prisma.user.updateMany({
        where: { id: account.id, passwordHash: account.passwordHash },
        data: { passwordHash },
      });
      if (result.count !== 1) throw unauthenticated();

      session.clear(response);
      response.json({ data: null });
    },
  );

  router.post('/logout', (_request, response) => {
    session.clear(response);
    response.json({ data: null });
  });

  return router;
}
