import { createApp } from './app.js';
import { serverEnvSchema } from './config.js';
import { createPrismaClient } from './db.js';

const serverEnv = serverEnvSchema.safeParse(process.env);

if (!serverEnv.success) {
  const fields = [
    ...new Set(serverEnv.error.issues.map(({ path }) => path[0])),
  ];
  console.error(`Invalid API environment variables: ${fields.join(', ')}.`);
  process.exit(1);
}

const { HOST, PORT, DATABASE_URL, FRONTEND_ORIGIN, JWT_SECRET, NODE_ENV } =
  serverEnv.data;
const prisma = createPrismaClient(DATABASE_URL);
const app = createApp({
  prisma,
  secret: JWT_SECRET,
  frontendOrigin: FRONTEND_ORIGIN,
  secure: NODE_ENV === 'production',
});
const server = app.listen(PORT, HOST);

server.once('listening', () => {
  console.log(`API listening on ${HOST}:${PORT}`);
});

server.once('error', (error) => {
  console.error(`API server failed: ${error.code ?? 'unknown error'}`);
  process.exitCode = 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async (error) => {
      try {
        await prisma.$disconnect();
        if (error) throw error;
      } catch {
        console.error('API shutdown failed.');
        process.exitCode = 1;
      }
    });
  });
}
