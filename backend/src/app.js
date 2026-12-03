import express from 'express';
import { createAdminRouter } from './admin/routes.js';
import { createAuthRouter } from './auth/routes.js';
import {
  ApiError,
  handleError,
  requireTrustedOrigin,
  restrictOrigin,
} from './http.js';
import { createOwnerRouter } from './owner/routes.js';
import { createUserRouter } from './user/routes.js';

export function createApp(authOptions) {
  const app = express();

  app.disable('x-powered-by');

  if (authOptions) {
    app.use(
      ['/api/auth', '/api/admin', '/api/user', '/api/owner'],
      (_request, response, next) => {
        response.set('Cache-Control', 'no-store');
        next();
      },
    );
    app.use('/api', restrictOrigin(authOptions.frontendOrigin));
    app.use('/api/admin', createAdminRouter(authOptions));
    app.use('/api/user', createUserRouter(authOptions));
    app.use('/api/owner', createOwnerRouter(authOptions));
    app.use('/api', requireTrustedOrigin(authOptions.frontendOrigin));
    app.use('/api/auth', createAuthRouter(authOptions));
  }

  app.get('/api/health', (_request, response) => {
    response.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  app.use((_request, _response, next) =>
    next(new ApiError(404, 'NOT_FOUND', 'Route not found.')),
  );
  app.use(handleError);
  return app;
}
