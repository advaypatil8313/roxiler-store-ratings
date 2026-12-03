import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:5173';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
};
const user = {
  id: 'audit-user',
  role: 'USER',
  name: 'Aditi Suresh Narayanan',
  email: 'audit@example.test',
};
const directory = '**/api/user/stores?*';

function storeRow(id, name) {
  return {
    id,
    name,
    address: 'Pune',
    averageRating: null,
    ratingCount: 0,
    submittedRating: null,
  };
}

function respond(route, data) {
  return route.fulfill({ json: { data }, headers });
}

function listResponse(stores, page = 1, total = stores.length) {
  return { stores, pagination: { page, pageSize: 10, total } };
}

function signedIn(page) {
  return page.route('**/api/auth/me', (route) => respond(route, { user }));
}

test('an out-of-range page reports zero visible rows and remains navigable', async ({
  page,
}) => {
  await signedIn(page);
  const rows = Array.from({ length: 10 }, (_, index) =>
    storeRow(String(index), `Store ${index + 1}`),
  );
  await page.route(directory, (route) => {
    const current = new URL(route.request().url()).searchParams.get('page');
    return respond(
      route,
      current === '2' ? listResponse([], 2, 10) : listResponse(rows, 1, 11),
    );
  });

  await page.goto('/user');
  const pages = page.getByRole('navigation', { name: 'Pagination' });
  await expect(pages).toContainText('1–10 of 11');
  await pages.getByRole('button', { name: 'Next' }).click();
  await expect(
    page.getByRole('heading', { name: 'No results on this page' }),
  ).toBeVisible();
  await expect(pages).toContainText('0 of 10 on this page');
  await expect(pages.getByRole('button', { name: 'Next' })).toBeDisabled();
  await pages.getByRole('button', { name: 'Previous' }).click();
  await expect(
    page.getByRole('table', { name: 'Store directory' }),
  ).toBeVisible();
});

test('directory retries after a network failure', async ({ page }) => {
  await signedIn(page);
  await page.route(directory, (route) => route.abort('failed'));
  await page.goto('/user');
  await expect(page.getByRole('alert')).toHaveText(
    'The server could not be reached. Try again.',
  );
  await page.unroute(directory);
  await page.route(directory, (route) =>
    respond(route, listResponse([storeRow('retry', 'Recovered store')])),
  );
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByRole('row', { name: /Recovered store/ }),
  ).toBeVisible();
});

test('late filter results are ignored and store names render as plain text', async ({
  page,
}) => {
  await signedIn(page);
  let started;
  let release;
  let finished;
  const waiting = new Promise((resolve) => {
    started = resolve;
  });
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  const completed = new Promise((resolve) => {
    finished = resolve;
  });

  await page.route(directory, async (route) => {
    const filter = new URL(route.request().url()).searchParams.get('name');
    if (filter === 'older') {
      started();
      await delayed;
      try {
        await respond(route, listResponse([storeRow('old', 'Older result')]));
      } finally {
        finished();
      }
      return;
    }
    return respond(
      route,
      listResponse([
        storeRow('new', filter ? '<em>Literal store</em>' : 'Initial store'),
      ]),
    );
  });

  await page.goto('/user');
  const search = page.getByLabel('Store name', { exact: true });
  try {
    await search.fill('older');
    await waiting;
    await search.fill('newer');
    await expect(
      page.getByText('<em>Literal store</em>', { exact: true }),
    ).toBeVisible();
  } finally {
    release();
  }
  await completed;
  await expect(
    page.getByRole('table', { name: 'Store directory' }).locator('em'),
  ).toHaveCount(0);
  await expect(page.getByText('Older result', { exact: true })).toHaveCount(0);
  await expect(
    page.getByText('<em>Literal store</em>', { exact: true }),
  ).toBeVisible();
});

test('sign-in suppresses repeated submits while pending and can retry after a network failure', async ({
  page,
}) => {
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  let submissions = 0;

  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 401,
      headers,
      json: {
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' },
      },
    }),
  );
  await page.route('**/api/auth/login', async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers });
    submissions++;
    if (submissions === 1) {
      await pending;
      return route.abort('failed');
    }
    return respond(route, { user });
  });
  await page.route(directory, (route) => respond(route, listResponse([])));

  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('Current!123');
  try {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Signing in…' }),
    ).toBeDisabled();
    await expect.poll(() => submissions).toBe(1);
    await page.locator('form').evaluate((form) => {
      form.requestSubmit();
      form.requestSubmit();
    });
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toHaveText(
    'The server could not be reached. Try again.',
  );
  expect(submissions).toBe(1);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/user$/);
  expect(submissions).toBe(2);
});
