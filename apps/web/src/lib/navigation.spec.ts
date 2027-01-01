import { getDefaultRouteForRole, getVisibleNavItems } from './navigation';

describe('navigation role visibility', () => {
  it('routes Staff to /products and Admin/Manager to /dashboard', () => {
    expect(getDefaultRouteForRole('staff')).toBe('/products');
    expect(getDefaultRouteForRole('manager')).toBe('/dashboard');
    expect(getDefaultRouteForRole('admin')).toBe('/dashboard');
  });

  it('shows Admin-only links (Users, Audit Log) only to Admin', () => {
    const adminHrefs = getVisibleNavItems('admin').map((i) => i.href);
    const managerHrefs = getVisibleNavItems('manager').map((i) => i.href);
    const staffHrefs = getVisibleNavItems('staff').map((i) => i.href);

    expect(adminHrefs).toContain('/users');
    expect(adminHrefs).toContain('/audit-log');

    expect(managerHrefs).not.toContain('/users');
    expect(managerHrefs).not.toContain('/audit-log');
    expect(managerHrefs).toContain('/dashboard');
    expect(managerHrefs).toContain('/reports');
    expect(managerHrefs).toContain('/suppliers');

    expect(staffHrefs).not.toContain('/users');
    expect(staffHrefs).not.toContain('/audit-log');
    expect(staffHrefs).not.toContain('/dashboard');
    expect(staffHrefs).not.toContain('/reports');
    expect(staffHrefs).not.toContain('/suppliers');
    expect(staffHrefs).toEqual(['/products', '/stock', '/purchases', '/sales']);
  });
});
