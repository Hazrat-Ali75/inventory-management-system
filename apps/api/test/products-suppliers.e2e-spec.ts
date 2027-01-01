import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { CategoriesService } from '../src/categories/categories.service';
import type { AuthenticatedUser } from '../src/common/auth/auth.types';
import { signJwt } from '../src/common/auth/token.util';
import { DbService } from '../src/db/db.service';
import {
  ProductsService,
  serializeProductForRole,
  type ProductWithCost,
} from '../src/products/products.service';
import { SuppliersService } from '../src/suppliers/suppliers.service';

describe('Phase 3: Products, Categories & Suppliers RBAC HTTP (e2e)', () => {
  let app: INestApplication;
  const accessSecret = 'test-access-secret-minimum-32-characters-long';
  const usersStore = new Map<string, AuthenticatedUser>();

  const categoryId = randomUUID();
  const productId = randomUUID();
  const supplierId = randomUUID();

  let managerCookie: string;
  let staffCookie: string;

  const sampleProduct: ProductWithCost = {
    id: productId,
    sku: 'ELEC-100',
    name: 'Mechanical Keyboard',
    categoryId,
    categoryName: 'Electronics',
    unit: 'piece',
    averageCost: '2200.0000',
    sellingPrice: '3500.00',
    quantityOnHand: 8,
    minStockLevel: 5,
    imageUrl: null,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ??
      'postgresql://user:pass@localhost:5432/inventory_test';
    process.env.JWT_ACCESS_SECRET = accessSecret;

    const now = new Date();
    const manager: AuthenticatedUser = {
      id: randomUUID(),
      name: 'Manager User',
      email: 'manager@inventory.local',
      role: 'manager',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const staff: AuthenticatedUser = {
      id: randomUUID(),
      name: 'Staff User',
      email: 'staff@inventory.local',
      role: 'staff',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    usersStore.set(manager.id, manager);
    usersStore.set(staff.id, staff);

    managerCookie = `access_token=${signJwt({ sub: manager.id, role: 'manager', type: 'access' }, accessSecret, 900).token}`;
    staffCookie = `access_token=${signJwt({ sub: staff.id, role: 'staff', type: 'access' }, accessSecret, 900).token}`;

    const mockDbService = {
      checkConnection: jest.fn().mockResolvedValue(true),
      onModuleDestroy: jest.fn().mockResolvedValue(undefined),
      db: {
        select: () => ({
          from: () => ({
            where: (expr: { queryChunks?: Array<{ value?: unknown }> }) => ({
              limit: async () => {
                const paramChunk = (expr?.queryChunks ?? []).find(
                  (c) =>
                    typeof c === 'object' &&
                    c !== null &&
                    'value' in c &&
                    typeof c.value === 'string',
                );
                const found = paramChunk?.value
                  ? usersStore.get(paramChunk.value as string)
                  : undefined;
                return found ? [found] : [];
              },
            }),
          }),
        }),
      },
    };

    const mockCategoriesService = {
      findAll: jest.fn().mockResolvedValue({
        data: [
          {
            id: categoryId,
            name: 'Electronics',
            createdAt: now,
            updatedAt: now,
          },
        ],
      }),
      create: jest.fn().mockResolvedValue({
        id: randomUUID(),
        name: 'Accessories',
        createdAt: now,
        updatedAt: now,
      }),
      update: jest.fn(),
      remove: jest.fn().mockResolvedValue({ success: true }),
    };

    const mockProductsService = {
      findAll: jest.fn(async (_q: unknown, actor: AuthenticatedUser) => ({
        data: [serializeProductForRole(sampleProduct, actor.role)],
        meta: { page: 1, limit: 20, total: 1 },
      })),
      findOne: jest.fn(async (_id: string, actor: AuthenticatedUser) => ({
        ...serializeProductForRole(sampleProduct, actor.role),
        suppliers:
          actor.role === 'staff'
            ? [
                {
                  supplierId,
                  supplierName: 'Dhaka Tech',
                  contactPerson: null,
                  phone: null,
                  email: null,
                },
              ]
            : [
                {
                  supplierId,
                  supplierName: 'Dhaka Tech',
                  contactPerson: null,
                  phone: null,
                  email: null,
                  lastUnitCost: '2150.0000',
                },
              ],
        recentMovements: [],
      })),
      create: jest.fn().mockResolvedValue(sampleProduct),
      update: jest.fn().mockResolvedValue(sampleProduct),
      uploadImage: jest.fn().mockResolvedValue(sampleProduct),
      archive: jest
        .fn()
        .mockResolvedValue({ ...sampleProduct, archivedAt: now }),
    };

    const mockSuppliersService = {
      findAll: jest.fn().mockResolvedValue({
        data: [
          {
            id: supplierId,
            name: 'Dhaka Tech',
            contactPerson: 'Kamrul',
            phone: '+8801700000000',
            email: 'sales@dhakatech.example',
            address: 'Dhaka',
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      linkProduct: jest.fn().mockResolvedValue({
        supplierId,
        productId,
        lastUnitCost: '2150.0000',
      }),
      unlinkProduct: jest.fn(),
      archive: jest.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DbService)
      .useValue(mockDbService)
      .overrideProvider(CategoriesService)
      .useValue(mockCategoriesService)
      .overrideProvider(ProductsService)
      .useValue(mockProductsService)
      .overrideProvider(SuppliersService)
      .useValue(mockSuppliersService)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('hides cost fields from Staff while showing them to Manager on products', async () => {
    const staffList = await request(app.getHttpServer())
      .get('/api/v1/products')
      .set('Cookie', staffCookie)
      .expect(200);
    expect(staffList.body.data[0].averageCost).toBeUndefined();
    expect('averageCost' in staffList.body.data[0]).toBe(false);

    const staffDetail = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set('Cookie', staffCookie)
      .expect(200);
    expect('averageCost' in staffDetail.body).toBe(false);
    expect('lastUnitCost' in staffDetail.body.suppliers[0]).toBe(false);

    const managerList = await request(app.getHttpServer())
      .get('/api/v1/products')
      .set('Cookie', managerCookie)
      .expect(200);
    expect(managerList.body.data[0].averageCost).toBe('2200.0000');

    const managerDetail = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set('Cookie', managerCookie)
      .expect(200);
    expect(managerDetail.body.averageCost).toBe('2200.0000');
    expect(managerDetail.body.suppliers[0].lastUnitCost).toBe('2150.0000');
  });

  it('blocks Staff from write endpoints and supplier endpoints with 403', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/categories')
      .set('Cookie', staffCookie)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set('Cookie', staffCookie)
      .send({ name: 'Blocked' })
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/categories/${categoryId}`)
      .set('Cookie', staffCookie)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Cookie', staffCookie)
      .send({
        sku: 'NEW-1',
        name: 'Blocked Product',
        categoryId,
        unit: 'piece',
        sellingPrice: 100,
      })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/products/${productId}/archive`)
      .set('Cookie', staffCookie)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/suppliers')
      .set('Cookie', staffCookie)
      .expect(403);
  });

  it('rejects quantityOnHand in POST /products via strict DTO validation', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Cookie', managerCookie)
      .send({
        sku: 'NEW-2',
        name: 'Direct Stock Attempt',
        categoryId,
        unit: 'piece',
        sellingPrice: 100,
        quantityOnHand: 50,
      })
      .expect(400);

    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('blocks path traversal filenames on /api/v1/uploads/:filename', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/uploads/..%2F..%2F.env')
      .expect(400);
  });

  it('allows Manager to delete a category and validates UUID params', async () => {
    const deleted = await request(app.getHttpServer())
      .delete(`/api/v1/categories/${categoryId}`)
      .set('Cookie', managerCookie)
      .expect(200);
    expect(deleted.body).toEqual({ success: true });

    await request(app.getHttpServer())
      .delete('/api/v1/categories/not-a-uuid')
      .set('Cookie', managerCookie)
      .expect(400);
  });
});
