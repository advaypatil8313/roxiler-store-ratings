// Root .env configures the API's runtime mode, independently of asset builds.
process.env.NODE_ENV = 'production';
const { build } = await import('vite');
await build();
