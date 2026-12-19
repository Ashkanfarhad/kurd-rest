import { UserProfile } from '../types/index.ts';

export type AppRoute = '/' | '/admin' | '/admin/login';

export type AdminRouteDecision =
  | 'render_user_app'
  | 'loading'
  | 'role_error'
  | 'render_admin_login'
  | 'redirect_admin_dashboard'
  | 'redirect_admin_login'
  | 'render_admin_dashboard'
  | 'access_denied';

export function normalizeRoutePath(pathname: string, search = ''): AppRoute {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  if (cleanPath === '/admin/login') {
    return '/admin/login';
  }
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    return '/admin';
  }
  if (search && search.includes('admin=1')) {
    return '/admin/login';
  }
  return '/';
}

export function isAdminRoute(route: AppRoute): boolean {
  return route === '/admin' || route === '/admin/login';
}

export function resolveAdminRouteDecision(params: {
  route: AppRoute;
  isLoading: boolean;
  user: Pick<UserProfile, 'role'> | null;
  roleLookupError?: string | null;
}): AdminRouteDecision {
  const { route, isLoading, user, roleLookupError } = params;

  if (!isAdminRoute(route)) {
    return 'render_user_app';
  }

  if (isLoading) {
    return 'loading';
  }

  if (roleLookupError) {
    return 'role_error';
  }

  if (route === '/admin/login') {
    if (!user) {
      return 'render_admin_login';
    }
    if (user.role === 'admin') {
      return 'redirect_admin_dashboard';
    }
    return 'access_denied';
  }

  // Protected /admin route
  if (!user) {
    return 'redirect_admin_login';
  }
  if (user.role === 'admin') {
    return 'render_admin_dashboard';
  }
  return 'access_denied';
}
