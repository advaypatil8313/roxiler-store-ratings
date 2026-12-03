import { expect, test } from '@playwright/test';

const appOrigin = 'http://127.0.0.1:5173';
const password = 'Current!123';
const roles = [
  {
    role: 'ADMIN',
    path: '/admin',
    heading: 'Administrator dashboard',
    link: 'Administration',
  },
  {
    role: 'USER',
    path: '/user',
    heading: 'User dashboard',
    link: 'Store directory',
  },
  {
    role: 'STORE_OWNER',
    path: '/owner',
    heading: 'Store owner dashboard',
    link: 'Store overview',
  },
];

function account(role = 'USER') {
  return {
    id: 'fixture-user',
    role,
    name: 'Aditi Suresh Narayanan',
    email: 'aditi@example.test',
  };
}

async function mockAuth(page, options = {}) {
  let user = options.initialUser ?? null;
  const pagination = { page: 1, pageSize: 10, total: 0 };
  const dashboardData = {
    '/api/admin/stats': { totalUsers: 0, totalStores: 0, totalRatings: 0 },
    '/api/user/stores': { stores: [], pagination },
    '/api/owner/dashboard': { store: null },
  };
  for (const [path, data] of Object.entries(dashboardData)) {
    await page.route(`**${path}**`, (route) =>
      route.fulfill({
        json: { data },
        headers: {
          'Access-Control-Allow-Origin': appOrigin,
          'Access-Control-Allow-Credentials': 'true',
        },
      }),
    );
  }
  await page.route('**/api/auth/*', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.split('/').at(-1);
    const headers = {
      'Access-Control-Allow-Origin': appOrigin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH',
    };
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers });
    const success = (data, status = 200) =>
      route.fulfill({ status, headers, json: { data } });
    const failure = (status, code, message, details) =>
      route.fulfill({
        status,
        headers,
        json: { error: { code, message, details } },
      });

    if (endpoint === 'me') {
      await options.beforeRestore?.();
      if (user) return success({ user });
      return failure(401, 'UNAUTHENTICATED', 'Authentication required.');
    }
    if (endpoint === 'login') {
      const input = request.postDataJSON();
      if (input.password !== password)
        return failure(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
      user = account(options.role);
      return success({ user });
    }
    if (endpoint === 'signup') {
      const input = request.postDataJSON();
      options.onSignup?.(input);
      if (input.email.startsWith('taken'))
        return failure(409, 'EMAIL_IN_USE', 'Email is already registered.');
      if (input.email.startsWith('denied')) {
        return failure(400, 'VALIDATION_ERROR', 'Request validation failed.', [
          { field: 'address', message: 'Enter a valid address.' },
        ]);
      }
      return success({ user: account() }, 201);
    }
    if (endpoint === 'password') {
      const input = request.postDataJSON();
      options.onPassword?.(input);
      if (options.expired)
        return failure(401, 'UNAUTHENTICATED', 'Authentication required.');
      if (input.currentPassword !== password)
        return failure(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
      user = null;
      return success(null);
    }
    if (endpoint === 'logout') {
      user = null;
      return success(null);
    }
    throw new Error(`Unexpected auth request: ${endpoint}`);
  });
}

async function signIn(page, currentPassword = password) {
  await page.getByLabel('Email', { exact: true }).fill('aditi@example.test');
  await page.getByLabel('Password', { exact: true }).fill(currentPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('waits for session restoration before showing content and redirects a guest to sign in', async ({
  page,
}) => {
  let restore;
  const pending = new Promise((resolve) => {
    restore = resolve;
  });
  await mockAuth(page, { beforeRestore: () => pending });
  await page.goto('/admin');
  try {
    await expect(page.getByRole('status')).toHaveText('Checking session…');
    await expect(page.getByRole('heading')).toHaveCount(0);
  } finally {
    restore();
  }
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

for (const workspace of roles) {
  test(`routes ${workspace.role} from login and restores the role after reload`, async ({
    page,
  }) => {
    await mockAuth(page, { role: workspace.role });
    await page.goto('/login');
    await signIn(page);
    await expect(page).toHaveURL(new RegExp(`${workspace.path}$`));
    await expect(
      page.getByRole('heading', { name: workspace.heading }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: workspace.link }),
    ).toHaveAttribute('aria-current', 'page');
    await page.reload();
    await expect(
      page.getByRole('heading', { name: workspace.heading }),
    ).toBeVisible();
    const other = roles.find(({ role }) => role !== workspace.role);
    await page.goto(other.path);
    await expect(page).toHaveURL(new RegExp(`${workspace.path}$`));
    await expect(
      page.getByRole('heading', { name: other.heading }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => [
        globalThis.localStorage.length,
        globalThis.sessionStorage.length,
      ]),
    ).toEqual([0, 0]);
  });
}

test('login exposes keyboard-accessible validation and password visibility feedback', async ({
  page,
}) => {
  await mockAuth(page);
  await page.goto('/login');
  const email = page.getByLabel('Email', { exact: true });
  const passwordControl = page.getByLabel('Password', { exact: true });
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAccessibleDescription(
    'Enter a valid email address.',
  );
  await email.fill('aditi@example.test');
  await page.keyboard.press('Tab');
  await expect(passwordControl).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: 'Show password' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(passwordControl).toHaveAttribute('type', 'text');
  await page.keyboard.press('Enter');
  await expect(passwordControl).toHaveAttribute('type', 'password');
  await signIn(page, 'Wrong!123');
  await expect(page.getByRole('alert')).toHaveText('Invalid credentials.');
  await expect(page).toHaveURL(/\/login$/);
});

test('registration validates fields, maps server errors and requires a separate sign-in', async ({
  page,
}) => {
  const submissions = [];
  await mockAuth(page, { onSignup: (body) => submissions.push(body) });
  await page.goto('/register');
  const create = page.getByRole('button', { name: 'Create account' });
  const name = page.getByLabel('Full name');
  const email = page.getByLabel('Email', { exact: true });
  await create.click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription(
    'Enter a name with 20–60 characters.',
  );
  expect(submissions).toHaveLength(0);
  await name.fill(' Aditi Suresh Narayanan ');
  await page.getByLabel('Address').fill(' Pune, Maharashtra ');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await email.fill('TAKEN@example.test');
  await create.click();
  await expect(email).toHaveAccessibleDescription(
    'Email is already registered.',
  );
  await email.fill('denied@example.test');
  await create.click();
  await expect(page.getByLabel('Address')).toHaveAccessibleDescription(
    'Enter a valid address.',
  );
  await email.fill(' Aditi@EXAMPLE.test ');
  await create.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('status')).toHaveText(
    'Account created. Sign in to continue.',
  );
  await expect(email).toHaveValue('aditi@example.test');
  expect(submissions.at(-1)).toEqual({
    name: 'Aditi Suresh Narayanan',
    email: 'aditi@example.test',
    address: 'Pune, Maharashtra',
    password,
  });
});

test('password changes validate confirmation, preserve sessions after a wrong password, and sign out on success', async ({
  page,
}) => {
  const submissions = [];
  await mockAuth(page, {
    initialUser: account(),
    onPassword: (body) => submissions.push(body),
  });
  await page.goto('/account/password');
  const current = page.getByLabel('Current password', { exact: true });
  const confirmation = page.getByLabel('Confirm new password', { exact: true });
  const save = page.getByRole('button', { name: 'Save password' });
  await current.fill('Wrong!123');
  await page
    .getByLabel('New password', { exact: true })
    .fill('Replacement!123');
  await confirmation.fill('incorrect');
  await save.click();
  await expect(confirmation).toHaveAccessibleDescription(
    'Re-enter the new password exactly.',
  );
  expect(submissions).toHaveLength(0);
  await confirmation.fill('Replacement!123');
  await save.click();
  await expect(page.getByRole('alert')).toHaveText('Invalid credentials.');
  await expect(page).toHaveURL(/\/account\/password$/);
  await current.fill(password);
  await save.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('status')).toHaveText(
    'Password changed. Sign in with your new password.',
  );
  expect(submissions.at(-1)).toEqual({
    currentPassword: password,
    newPassword: 'Replacement!123',
  });
});

test('a protected API 401 sends expired sessions to sign in', async ({
  page,
}) => {
  await mockAuth(page, { initialUser: account(), expired: true });
  await page.goto('/account/password');
  await page.getByLabel('Current password', { exact: true }).fill(password);
  await page
    .getByLabel('New password', { exact: true })
    .fill('Replacement!123');
  await page
    .getByLabel('Confirm new password', { exact: true })
    .fill('Replacement!123');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('status')).toHaveText(
    'Your session ended. Sign in again.',
  );
});

test('mobile navigation works from the keyboard and logout keeps protected routes closed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAuth(page, { initialUser: account() });
  await page.goto('/user');
  const toggle = page.getByRole('button', { name: 'Menu' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('link', { name: 'Change password' }),
  ).toBeHidden();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('link', { name: 'Change password' }),
  ).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Store directory' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/user');
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await page.evaluate(() => globalThis.document.documentElement.scrollWidth),
  ).toBe(390);
});
