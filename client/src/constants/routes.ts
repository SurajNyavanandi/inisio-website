export const TAB_PATHS: Record<string, string> = {
  home: '/',
  assessment: '/assessment',
  pricing: '/pricing',
  'how-it-works': '/how-it-works',
  about: '/about',
  industries: '/industries',
  faq: '/faq',
  contact: '/contact',
  blogs: '/blogs',
  'user-dashboard': '/dashboard',
  'ca-dashboard': '/ca-dashboard',
  'ca-admin-dashboard': '/ca-admin',
  'dpr-dashboard': '/dpr-dashboard',
  'prosync-dashboard': '/prosync-dashboard',
  'admin-dashboard': '/admin',
};

export const HOME_ANCHOR_MAP: Record<string, string> = {
  solutions: 'solutions',
  'home-industries': 'industries',
  faqs: 'faqs',
  'home-contact': 'contact',
};

export const FULL_SCREEN_TABS = new Set([
  'user-dashboard',
  'ca-dashboard',
  'dpr-dashboard',
  'prosync-dashboard',
  'ca-admin-dashboard',
  'admin-dashboard',
  'assessment',
]);

export const getTabFromLocation = (pathname: string): { tab: string; blogSlug: string } => {
  if (pathname === '/user-dashboard' || pathname === '/dashboard' || pathname === '/promoter-portal') {
    return { tab: 'user-dashboard', blogSlug: '' };
  }
  if (pathname === '/ca-admin-dashboard' || pathname === '/ca-admin') {
    return { tab: 'ca-admin-dashboard', blogSlug: '' };
  }
  if (pathname === '/ca-dashboard') return { tab: 'ca-dashboard', blogSlug: '' };
  if (pathname === '/dpr-dashboard') return { tab: 'dpr-dashboard', blogSlug: '' };
  if (pathname === '/prosync-dashboard') return { tab: 'prosync-dashboard', blogSlug: '' };
  if (pathname === '/admin-dashboard' || pathname === '/admin' || pathname === '/admin-panel') {
    return { tab: 'admin-dashboard', blogSlug: '' };
  }
  if (pathname === '/blogs' || pathname.startsWith('/blogs/') || pathname === '/blog' || pathname.startsWith('/blog/')) {
    const slug = pathname.startsWith('/blogs/')
      ? pathname.replace('/blogs/', '')
      : pathname.startsWith('/blog/')
      ? pathname.replace('/blog/', '')
      : '';
    return { tab: 'blogs', blogSlug: slug };
  }
  if (pathname === '/assessment') return { tab: 'assessment', blogSlug: '' };
  if (pathname === '/pricing' || pathname === '/membership') return { tab: 'pricing', blogSlug: '' };
  if (pathname === '/how-it-works') return { tab: 'how-it-works', blogSlug: '' };
  if (pathname === '/about') return { tab: 'about', blogSlug: '' };
  if (pathname === '/industries') return { tab: 'industries', blogSlug: '' };
  if (pathname === '/faq') return { tab: 'faq', blogSlug: '' };
  if (pathname === '/contact') return { tab: 'contact', blogSlug: '' };
  return { tab: 'home', blogSlug: '' };
};

export const getDashboardTabForRole = (role?: string): string => {
  if (!role) return 'user-dashboard';
  if (role === 'ca_admin') return 'ca-admin-dashboard';
  if (['superadmin', 'admin', 'admin1', 'admin2', 'admin3'].includes(role)) return 'admin-dashboard';
  if (role === 'ca') return 'ca-dashboard';
  if (role === 'prosync_admin' || role === 'prosync') return 'prosync-dashboard';
  if (role === 'dpr_consultant' || role === 'dpr') return 'dpr-dashboard';
  return 'user-dashboard';
};

export const isRoleAuthorizedForDashboard = (role: string | undefined, dashboardTab: string): boolean => {
  if (!role) return false;
  const isAdmin = ['superadmin', 'admin', 'admin1', 'admin2', 'admin3'].includes(role);
  if (isAdmin) return true;

  switch (dashboardTab) {
    case 'user-dashboard':
      return role === 'user';
    case 'admin-dashboard':
      return isAdmin;
    case 'ca-admin-dashboard':
      return role === 'ca_admin';
    case 'ca-dashboard':
      return role === 'ca';
    case 'prosync-dashboard':
      return role === 'prosync_admin' || role === 'prosync';
    case 'dpr-dashboard':
      return role === 'dpr_consultant' || role === 'dpr';
    default:
      return false;
  }
};
