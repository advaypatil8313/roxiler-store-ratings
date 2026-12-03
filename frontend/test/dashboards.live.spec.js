import { createHash, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { expect, test } from '@playwright/test';
import { createPrismaClient } from '../../backend/src/db.js';

const frontend = 'http://127.0.0.1:5173';
const backend = 'http://127.0.0.1:3000';
const seedPassword = 'RoxilerDev!2026';
const fixturePassword = 'Current!123';
const tag = `phase6-${randomUUID()}`;
const domain = `@${tag}.example.test`;
const marker = tag.slice(0, 15);
const address = `Pune, Maharashtra ${marker}`;
let prisma;
let before;

async function fingerprint() {
  const rows = await Promise.all(
    [prisma.user, prisma.store, prisma.rating].map((model) =>
      model.findMany({ orderBy: { id: 'asc' } }),
    ),
  );
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}

test.beforeAll(async () => {
  loadEnvFile(new URL('../../.env', import.meta.url));
  if (new URL(process.env.DATABASE_URL).hostname !== '127.0.0.1') {
    throw new Error(
      'Live browser fixtures require the local development database.',
    );
  }
  prisma = createPrismaClient(process.env.DATABASE_URL);
  before = await fingerprint();
});

async function cleanFixtures() {
  await prisma.$transaction([
    prisma.store.deleteMany({ where: { email: { endsWith: domain } } }),
    prisma.user.deleteMany({ where: { email: { endsWith: domain } } }),
  ]);
}

test.afterEach(async () => {
  if (prisma) await cleanFixtures();
});

test.afterAll(async () => {
  if (!prisma) return;
  try {
    await cleanFixtures();
    expect(await fingerprint(), 'Development data changed').toBe(before);
  } finally {
    await prisma.$disconnect();
  }
});

async function signIn(page, email, path, password = seedPassword) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(frontend + path);
}

async function requestData(context, path, method = 'GET', data) {
  const response = await context.request.fetch(backend + path, {
    method,
    data,
    headers: { Origin: frontend },
  });
  expect(
    response.ok(),
    `${method} ${path} returned ${response.status()}`,
  ).toBeTruthy();
  return (await response.json()).data;
}

function apiResponse(page, path, method) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === path &&
      response.request().method() === method,
  );
}

async function makeUser(page, { name, email, role }) {
  await page.getByRole('button', { name: 'Create user', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create user' });
  await dialog.getByLabel('Full name').fill(name);
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await dialog.getByLabel('Address').fill(address);
  await dialog.getByLabel('Password', { exact: true }).fill(fixturePassword);
  await dialog.getByLabel('Role', { exact: true }).selectOption(role);
  const response = apiResponse(page, '/api/admin/users', 'POST');
  await dialog
    .getByRole('button', { name: 'Create user', exact: true })
    .click();
  expect((await response).status()).toBe(201);
  await expect(dialog).toBeHidden();
  return (await (await response).json()).data.user;
}

async function chooseOwner(dialog, email) {
  await dialog.getByLabel('Owner email').fill(email);
  await dialog
    .getByRole('button', { name: `Select ${email}`, exact: true })
    .click();
}

async function makeStore(page, { name, email, ownerEmail }) {
  await page.getByRole('button', { name: 'Create store', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create store' });
  await dialog.getByLabel('Store name').fill(name);
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await dialog.getByLabel('Address').fill(address);
  if (ownerEmail) {
    await dialog
      .getByRole('button', { name: 'Choose an owner (optional)', exact: true })
      .click();
    await chooseOwner(dialog, ownerEmail);
  }
  const response = apiResponse(page, '/api/admin/stores', 'POST');
  await dialog
    .getByRole('button', { name: 'Create store', exact: true })
    .click();
  expect((await response).status()).toBe(201);
  await expect(dialog).toBeHidden();
  return (await (await response).json()).data.store;
}

async function manageOwner(page, name, email, button = 'Save owner') {
  await page
    .getByRole('button', { name: `Manage owner for ${name}`, exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Manage owner' });
  if (email) await chooseOwner(dialog, email);
  if (button) {
    await dialog.getByRole('button', { name: button, exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  return dialog;
}

test('completes administrator, normal-user, and owner workflows against PostgreSQL', async ({
  page,
  browser,
  context,
}) => {
  await signIn(page, 'admin@roxiler.example.test', '/admin');
  const counts = await requestData(context, '/api/admin/stats');
  const totals = page.getByRole('region', { name: 'Platform totals' });
  await expect(totals.locator('dd')).toHaveText([
    counts.totalUsers.toLocaleString(),
    counts.totalStores.toLocaleString(),
    counts.totalRatings.toLocaleString(),
  ]);

  let release;
  const loadingBarrier = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/admin/stats', async (route) => {
    await loadingBarrier;
    await route.fulfill({
      status: 503,
      headers: {
        'Access-Control-Allow-Origin': frontend,
        'Access-Control-Allow-Credentials': 'true',
      },
      json: {
        error: {
          code: 'UNAVAILABLE',
          message: 'Platform totals are temporarily unavailable.',
        },
      },
    });
  });
  try {
    await page.reload();
    await expect(page.getByText('Loading platform totals…')).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toHaveText(
    'Platform totals are temporarily unavailable.',
  );
  await page.unroute('**/api/admin/stats');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(totals.locator('dd').first()).toHaveText(
    counts.totalUsers.toLocaleString(),
  );
  await page.getByRole('link', { name: 'Manage users' }).click();

  const administrator = await makeUser(page, {
    name: 'Ananya Rajesh Kulkarni',
    email: 'admin' + domain,
    role: 'ADMIN',
  });
  const user = await makeUser(page, {
    name: 'Meera Lakshmi Srinivasan',
    email: 'reviewer' + domain,
    role: 'USER',
  });
  const firstOwner = await makeUser(page, {
    name: 'Raghav Madhav Bhandarkar',
    email: 'first' + domain,
    role: 'STORE_OWNER',
  });
  const secondOwner = await makeUser(page, {
    name: 'Nandini Suresh Krishnamurthy',
    email: 'second' + domain,
    role: 'STORE_OWNER',
  });
  expect([
    administrator.role,
    user.role,
    firstOwner.role,
    secondOwner.role,
  ]).toEqual(['ADMIN', 'USER', 'STORE_OWNER', 'STORE_OWNER']);

  await page.getByRole('button', { name: 'Create user', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: 'Create user' });
  await createDialog
    .getByRole('button', { name: 'Create user', exact: true })
    .click();
  await expect(
    createDialog.getByLabel('Full name'),
  ).toHaveAccessibleDescription(/20–60 characters/);
  await createDialog.getByLabel('Full name').fill(user.name);
  await createDialog
    .getByLabel('Email', { exact: true })
    .fill(user.email.toUpperCase());
  await createDialog.getByLabel('Address').fill(address);
  await createDialog
    .getByLabel('Password', { exact: true })
    .fill(fixturePassword);
  await createDialog
    .getByRole('button', { name: 'Create user', exact: true })
    .click();
  await expect(
    createDialog.getByLabel('Email', { exact: true }),
  ).toHaveAccessibleDescription('Email is already registered.');
  await page.keyboard.press('Escape');
  await expect(createDialog).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Create user', exact: true }),
  ).toBeFocused();

  const usersTable = page.getByRole('table', { name: 'Users', exact: true });
  await page.getByLabel('Rows per page').selectOption('5');
  await expect(
    page.getByRole('navigation', { name: 'Pagination' }),
  ).toContainText('1–5 of');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(
    page.getByRole('navigation', { name: 'Pagination' }),
  ).toContainText('6–10 of');
  const userFilters = page.getByRole('region', { name: 'User filters' });
  await userFilters
    .getByLabel('Email', { exact: true })
    .fill(tag.toUpperCase());
  await userFilters.getByLabel('Address').fill(marker.toUpperCase());
  await userFilters.getByLabel('Role').selectOption('STORE_OWNER');
  await expect(usersTable.locator('tbody tr')).toHaveCount(2);
  await usersTable.getByRole('button', { name: 'Name', exact: true }).click();
  await expect(
    usersTable.getByRole('columnheader', { name: 'Name' }),
  ).toHaveAttribute('aria-sort', 'descending');
  await expect(usersTable.locator('tbody tr').first()).toContainText(
    firstOwner.name,
  );
  await page
    .getByRole('button', {
      name: `View details for ${firstOwner.email}`,
      exact: true,
    })
    .click();
  await expect(page.getByRole('dialog')).toContainText('No store assigned.');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('link', { name: 'Stores', exact: true }).click();
  const firstName = `Kothrud Grocery Market ${marker}`;
  const secondName = `Camp General Bookshop ${marker}`;
  const firstStore = await makeStore(page, {
    name: firstName,
    email: 'grocery' + domain,
    ownerEmail: firstOwner.email,
  });
  const secondStore = await makeStore(page, {
    name: secondName,
    email: 'books' + domain,
  });
  expect(firstStore.ownerId).toBe(firstOwner.id);
  expect(secondStore.ownerId).toBeNull();
  const storeFilters = page.getByRole('region', { name: 'Store filters' });
  await storeFilters.getByLabel('Name', { exact: true }).fill(marker);
  await storeFilters.getByLabel('Email', { exact: true }).fill(tag);
  await storeFilters.getByLabel('Address').fill(marker);
  const storesTable = page.getByRole('table', { name: 'Stores', exact: true });
  await expect(storesTable.locator('tbody tr')).toHaveCount(2);
  await expect(
    storesTable.getByRole('row', { name: new RegExp(firstName) }),
  ).toContainText('Not rated');
  await storesTable
    .getByRole('button', { name: 'Overall rating', exact: true })
    .click();
  await expect(
    storesTable.getByRole('columnheader', { name: 'Overall rating' }),
  ).toHaveAttribute('aria-sort', 'ascending');

  const conflict = await manageOwner(page, firstName, secondOwner.email, null);
  const other = await requestData(context, '/api/admin/stores', 'POST', {
    name: 'Pune Stationery Corner',
    email: 'conflict' + domain,
    address,
    ownerId: secondOwner.id,
  });
  await conflict
    .getByRole('button', { name: 'Save owner', exact: true })
    .click();
  await expect(conflict.getByRole('alert')).toContainText(
    /owner already|owner.*store/i,
  );
  await conflict.getByRole('button', { name: 'Close', exact: true }).click();
  await requestData(
    context,
    `/api/admin/stores/${other.store.id}/owner`,
    'PATCH',
    { ownerId: null },
  );

  await manageOwner(page, firstName, secondOwner.email);
  await expect(
    page.getByRole('status').filter({ hasText: 'Owner saved' }),
  ).toBeVisible();
  expect(
    (await requestData(context, `/api/admin/users/${secondOwner.id}`)).user
      .store.id,
  ).toBe(firstStore.id);
  await manageOwner(page, firstName, null, 'Remove owner');
  expect(
    (await requestData(context, `/api/admin/users/${secondOwner.id}`)).user
      .store,
  ).toBeNull();
  await manageOwner(page, firstName, firstOwner.email);

  const userContext = await browser.newContext({
    baseURL: frontend,
    viewport: { width: 390, height: 844 },
  });
  const customer = await userContext.newPage();
  try {
    await signIn(customer, user.email, '/user', fixturePassword);
    await customer.goto('/admin/users');
    await expect(customer).toHaveURL(frontend + '/user');
    const directory = customer.getByRole('region', { name: 'Store search' });
    await directory.getByLabel('Store name').fill('No store ' + marker);
    await expect(
      customer.getByRole('heading', { name: 'No matching stores' }),
    ).toBeVisible();
    await directory.getByLabel('Store name').fill(firstName.toUpperCase());
    await directory.getByLabel('Address').fill(marker.toUpperCase());
    const row = customer.getByRole('row', { name: new RegExp(firstName) });
    await expect(row).toContainText('Not rated');
    expect(
      await customer.evaluate(
        () => globalThis.document.documentElement.scrollWidth,
      ),
    ).toBe(390);
    for (const [label, score, expectedCount] of [
      ['Rate', 2, 1],
      ['Edit rating', 5, 1],
    ]) {
      await row
        .getByRole('button', { name: `${label} for ${firstName}`, exact: true })
        .click();
      const dialog = customer.getByRole('dialog');
      await dialog
        .getByRole('radio', { name: `${score} stars`, exact: true })
        .focus();
      await customer.keyboard.press('Space');
      await expect(
        dialog.getByRole('radio', { name: `${score} stars`, exact: true }),
      ).toBeChecked();
      const saved = apiResponse(
        customer,
        `/api/user/stores/${firstStore.id}/rating`,
        'PUT',
      );
      await dialog
        .getByRole('button', { name: 'Confirm rating', exact: true })
        .click();
      const { data } = await (await saved).json();
      expect(data.store).toMatchObject({
        averageRating: score,
        ratingCount: expectedCount,
      });
      await expect(dialog).toBeHidden();
      await expect(
        row.getByRole('cell').filter({ hasText: new RegExp(`${score} / 5`) }),
      ).toHaveCount(2);
      await expect(row).toContainText('1 rating');
    }
    await expect(directory.getByLabel('Store name')).toHaveValue(
      firstName.toUpperCase(),
    );
  } finally {
    await userContext.close();
  }

  const ownerContext = await browser.newContext({ baseURL: frontend });
  const owner = await ownerContext.newPage();
  try {
    await signIn(owner, firstOwner.email, '/owner', fixturePassword);
    await owner.goto('/user');
    await expect(owner).toHaveURL(frontend + '/owner');
    const summary = owner.getByRole('region', { name: firstName });
    await expect(summary).toContainText(address);
    await expect(summary).toContainText('5 / 5');
    await expect(summary.locator('dd').last()).toHaveText('1');
    const reviewers = owner.getByRole('table', { name: 'Store reviewers' });
    await expect(reviewers).toContainText(user.email);
    await expect(reviewers.locator('time')).toHaveCount(2);
    await reviewers.getByRole('button', { name: 'Score', exact: true }).click();
    await expect(
      reviewers.getByRole('columnheader', { name: 'Score' }),
    ).toHaveAttribute('aria-sort', 'ascending');
    await expect(reviewers).not.toContainText(user.address);
  } finally {
    await ownerContext.close();
  }

  const emptyContext = await browser.newContext({ baseURL: frontend });
  const emptyOwner = await emptyContext.newPage();
  try {
    await signIn(emptyOwner, secondOwner.email, '/owner', fixturePassword);
    await expect(
      emptyOwner.getByRole('heading', { name: 'No store assigned' }),
    ).toBeVisible();
    await requestData(
      context,
      `/api/admin/stores/${secondStore.id}/owner`,
      'PATCH',
      { ownerId: secondOwner.id },
    );
    await emptyOwner.reload();
    await expect(
      emptyOwner.getByRole('heading', { name: secondName }),
    ).toBeVisible();
    await expect(
      emptyOwner.getByText('Not rated', { exact: true }),
    ).toBeVisible();
    await expect(
      emptyOwner.getByRole('heading', { name: 'No ratings yet' }),
    ).toBeVisible();
  } finally {
    await emptyContext.close();
  }

  await page.getByRole('link', { name: 'Users', exact: true }).click();
  await page
    .getByRole('region', { name: 'User filters' })
    .getByLabel('Email', { exact: true })
    .fill(firstOwner.email);
  await page
    .getByRole('button', {
      name: `View details for ${firstOwner.email}`,
      exact: true,
    })
    .click();
  const detail = page.getByRole('dialog', { name: 'User details' });
  await expect(detail).toContainText(firstName);
  await expect(detail).toContainText('5 / 5');
});

test('captures all three completed dashboards at desktop and mobile sizes', async ({
  browser,
}) => {
  const output = 'test-results/phase6';
  await mkdir(output, { recursive: true });
  for (const [role, email, path, ready] of [
    ['admin', 'admin@roxiler.example.test', '/admin', 'Platform totals'],
    ['user', 'aarav@roxiler.example.test', '/user', 'Store directory'],
    ['owner', 'raghav@roxiler.example.test', '/owner', 'Store reviewers'],
  ]) {
    const context = await browser.newContext({
      baseURL: frontend,
      viewport: { width: 1366, height: 850 },
    });
    try {
      const page = await context.newPage();
      await signIn(page, email, path);
      const locator =
        role === 'admin'
          ? page.getByRole('region', { name: ready }).locator('dd').first()
          : page.getByRole('table', { name: ready, exact: true });
      await expect(locator).toBeVisible();
      await page.screenshot({ path: `${output}/${role}-desktop.png` });
      await page.setViewportSize({ width: 390, height: 844 });
      expect(
        await page.evaluate(
          () => globalThis.document.documentElement.scrollWidth,
        ),
      ).toBe(390);
      await page.screenshot({ path: `${output}/${role}-mobile.png` });
      if (role === 'admin') {
        await page.getByRole('button', { name: 'Menu' }).click();
        await page.getByRole('link', { name: 'Users', exact: true }).click();
        await expect(
          page.getByRole('table', { name: 'Users', exact: true }),
        ).toBeVisible();
        await page.screenshot({ path: `${output}/admin-users-mobile.png` });
        await page.setViewportSize({ width: 1366, height: 850 });
        await page.getByRole('link', { name: 'Stores', exact: true }).click();
        await expect(
          page.getByRole('table', { name: 'Stores', exact: true }),
        ).toBeVisible();
        await page.screenshot({ path: `${output}/admin-stores-desktop.png` });
      }
    } finally {
      await context.close();
    }
  }
});
