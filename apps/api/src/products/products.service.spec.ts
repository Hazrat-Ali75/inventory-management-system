import {
  canViewCost,
  serializeProductForRole,
  type ProductWithCost,
} from './products.service';

describe('ProductsService role serialization', () => {
  const sampleProduct: ProductWithCost = {
    id: 'prod-1',
    sku: 'SKU-001',
    name: 'Wireless Mouse',
    categoryId: 'cat-1',
    categoryName: 'Electronics',
    unit: 'piece',
    averageCost: '450.0000',
    sellingPrice: '799.00',
    quantityOnHand: 12,
    minStockLevel: 5,
    imageUrl: null,
    archivedAt: null,
    createdAt: new Date('2026-12-27T00:00:00.000Z'),
    updatedAt: new Date('2026-12-27T00:00:00.000Z'),
  };

  it('allows Admin and Manager to view cost prices', () => {
    expect(canViewCost('admin')).toBe(true);
    expect(canViewCost('manager')).toBe(true);
    expect(canViewCost('staff')).toBe(false);
  });

  it('includes averageCost for Admin and Manager', () => {
    const adminView = serializeProductForRole(sampleProduct, 'admin');
    const managerView = serializeProductForRole(sampleProduct, 'manager');

    expect('averageCost' in adminView).toBe(true);
    expect('averageCost' in managerView).toBe(true);
  });

  it('strips averageCost completely for Staff', () => {
    const staffView = serializeProductForRole(sampleProduct, 'staff');

    expect('averageCost' in staffView).toBe(false);
    expect(staffView.sellingPrice).toBe('799.00');
    expect(staffView.quantityOnHand).toBe(12);
  });
});
