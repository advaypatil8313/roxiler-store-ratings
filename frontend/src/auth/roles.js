export const workspaces = {
  ADMIN: {
    path: '/admin',
    label: 'Administration',
    title: 'Administrator dashboard',
    navigation: [
      { path: '/admin', label: 'Administration' },
      { path: '/admin/users', label: 'Users', title: 'Users' },
      { path: '/admin/stores', label: 'Stores', title: 'Stores' },
    ],
  },
  USER: {
    path: '/user',
    label: 'Store directory',
    title: 'User dashboard',
    navigation: [{ path: '/user', label: 'Store directory' }],
  },
  STORE_OWNER: {
    path: '/owner',
    label: 'Store overview',
    title: 'Store owner dashboard',
    navigation: [{ path: '/owner', label: 'Store overview' }],
  },
};

export function workspaceFor(role) {
  return Object.hasOwn(workspaces, role) ? workspaces[role] : null;
}

export const roleLabels = {
  ADMIN: 'Administrator',
  USER: 'Normal user',
  STORE_OWNER: 'Store owner',
};

export function pageTitle(pathname) {
  const path = pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/login') return 'Sign in';
  if (path === '/register') return 'Create an account';
  if (path === '/account/password') return 'Change password';
  for (const workspace of Object.values(workspaces)) {
    if (workspace.path === path) return workspace.title;
    const page = workspace.navigation.find((link) => link.path === path);
    if (page) return page.title;
  }
  return undefined;
}
