import type { UserRole } from './types';

export interface NavItem {
  label: string;
  href: string;
  roles: UserRole[];
  icon:
    | 'dashboard'
    | 'products'
    | 'stock'
    | 'suppliers'
    | 'purchases'
    | 'sales'
    | 'reports'
    | 'users'
    | 'audit';
  implemented: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    roles: ['admin', 'manager'],
    icon: 'dashboard',
    implemented: true,
  },
  {
    label: 'Products',
    href: '/products',
    roles: ['admin', 'manager', 'staff'],
    icon: 'products',
    implemented: true,
  },
  {
    label: 'Stock',
    href: '/stock',
    roles: ['admin', 'manager', 'staff'],
    icon: 'stock',
    implemented: true,
  },
  {
    label: 'Suppliers',
    href: '/suppliers',
    roles: ['admin', 'manager'],
    icon: 'suppliers',
    implemented: true,
  },
  {
    label: 'Purchases',
    href: '/purchases',
    roles: ['admin', 'manager', 'staff'],
    icon: 'purchases',
    implemented: true,
  },
  {
    label: 'Sales',
    href: '/sales',
    roles: ['admin', 'manager', 'staff'],
    icon: 'sales',
    implemented: true,
  },
  {
    label: 'Reports',
    href: '/reports',
    roles: ['admin', 'manager'],
    icon: 'reports',
    implemented: true,
  },
  {
    label: 'Users',
    href: '/users',
    roles: ['admin'],
    icon: 'users',
    implemented: true,
  },
  {
    label: 'Audit Log',
    href: '/audit-log',
    roles: ['admin'],
    icon: 'audit',
    implemented: true,
  },
];

export function getDefaultRouteForRole(role: UserRole): string {
  return role === 'staff' ? '/products' : '/dashboard';
}

export function getVisibleNavItems(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
