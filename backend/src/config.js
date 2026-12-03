import { z } from 'zod';

export const serverEnvSchema = z
  .object({
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
    FRONTEND_ORIGIN: z.url({ protocol: /^https?$/ }).refine((value) => {
      try {
        return new URL(value).origin === value;
      } catch {
        return false;
      }
    }, 'Use a complete origin without a path or trailing slash.'),
    JWT_SECRET: z
      .string()
      .refine(
        (value) =>
          Buffer.byteLength(value) >= 32 &&
          value.trim() === value &&
          value.trim().length > 0,
      ),
  })
  .refine(
    ({ NODE_ENV, FRONTEND_ORIGIN }) =>
      NODE_ENV !== 'production' || FRONTEND_ORIGIN.startsWith('https://'),
    {
      path: ['FRONTEND_ORIGIN'],
      message: 'Use an HTTPS origin in production.',
    },
  );
