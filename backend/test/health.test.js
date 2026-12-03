import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.js';

test('GET /api/health reports liveness without a database connection', async () => {
  const response = await request(createApp())
    .get('/api/health')
    .expect(200)
    .expect('Content-Type', /json/)
    .expect('Cache-Control', 'no-store');

  expect(response.body).toEqual({ status: 'ok' });
});
