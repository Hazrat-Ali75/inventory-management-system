import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['admin', 'manager', 'staff']);

export const purchaseOrderStatusEnum = pgEnum('purchase_order_status', [
  'draft',
  'ordered',
  'partly_received',
  'received',
  'cancelled',
  'closed',
]);

export const salesOrderStatusEnum = pgEnum('sales_order_status', [
  'draft',
  'confirmed',
  'cancelled',
]);

export const stockMovementTypeEnum = pgEnum('stock_movement_type', [
  'purchase_receipt',
  'sale',
  'sale_reversal',
  'manual_in',
  'manual_out',
  'adjustment',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull().default('staff'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex('users_email_lower_uq').on(sql`lower(${table.email})`)],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: varchar('token_hash', { length: 255 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('refresh_tokens_token_hash_uq').on(table.tokenHash),
    index('refresh_tokens_user_id_idx').on(table.userId),
  ],
);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('categories_name_lower_uq').on(sql`lower(${table.name})`),
  ],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sku: varchar('sku', { length: 100 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    unit: varchar('unit', { length: 50 }).notNull(),
    averageCost: numeric('average_cost', { precision: 12, scale: 4 })
      .notNull()
      .default('0.0000'),
    sellingPrice: numeric('selling_price', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    quantityOnHand: integer('quantity_on_hand').notNull().default(0),
    minStockLevel: integer('min_stock_level').notNull().default(0),
    imageUrl: text('image_url'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('products_sku_lower_uq').on(sql`lower(${table.sku})`),
    index('products_category_id_idx').on(table.categoryId),
    index('products_name_trgm_idx').using(
      'gin',
      sql`${table.name} gin_trgm_ops`,
    ),
    index('products_sku_trgm_idx').using('gin', sql`${table.sku} gin_trgm_ops`),
    check('products_quantity_on_hand_non_negative', sql`${table.quantityOnHand} >= 0`),
    check('products_min_stock_level_non_negative', sql`${table.minStockLevel} >= 0`),
    check('products_average_cost_non_negative', sql`${table.averageCost} >= 0`),
    check('products_selling_price_non_negative', sql`${table.sellingPrice} >= 0`),
  ],
);

export const suppliers = pgTable('suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  contactPerson: varchar('contact_person', { length: 255 }),
  phone: varchar('phone', { length: 50 }),
  email: varchar('email', { length: 255 }),
  address: text('address'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const productSuppliers = pgTable(
  'product_suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    lastUnitCost: numeric('last_unit_cost', { precision: 12, scale: 4 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('product_suppliers_product_supplier_uq').on(
      table.productId,
      table.supplierId,
    ),
    index('product_suppliers_supplier_id_idx').on(table.supplierId),
    check(
      'product_suppliers_last_unit_cost_non_negative',
      sql`${table.lastUnitCost} IS NULL OR ${table.lastUnitCost} >= 0`,
    ),
  ],
);

export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    number: varchar('number', { length: 50 }).notNull(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    status: purchaseOrderStatusEnum('status').notNull().default('draft'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    orderedAt: timestamp('ordered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('purchase_orders_number_uq').on(table.number),
    index('purchase_orders_supplier_id_idx').on(table.supplierId),
    index('purchase_orders_status_idx').on(table.status),
  ],
);

export const purchaseOrderItems = pgTable(
  'purchase_order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    quantity: integer('quantity').notNull(),
    receivedQuantity: integer('received_quantity').notNull().default(0),
    unitCost: numeric('unit_cost', { precision: 12, scale: 4 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('purchase_order_items_order_product_uq').on(
      table.purchaseOrderId,
      table.productId,
    ),
    index('purchase_order_items_product_id_idx').on(table.productId),
    check('purchase_order_items_quantity_positive', sql`${table.quantity} > 0`),
    check(
      'purchase_order_items_received_bounds',
      sql`${table.receivedQuantity} >= 0 AND ${table.receivedQuantity} <= ${table.quantity}`,
    ),
    check('purchase_order_items_unit_cost_non_negative', sql`${table.unitCost} >= 0`),
  ],
);

export const goodsReceipts = pgTable(
  'goods_receipts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id),
    idempotencyKey: varchar('idempotency_key', { length: 255 }).notNull(),
    receivedBy: uuid('received_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('goods_receipts_idempotency_key_uq').on(table.idempotencyKey),
    index('goods_receipts_purchase_order_id_idx').on(table.purchaseOrderId),
  ],
);

export const salesOrders = pgTable(
  'sales_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    invoiceNumber: varchar('invoice_number', { length: 50 }),
    customerName: varchar('customer_name', { length: 255 }).notNull(),
    customerPhone: varchar('customer_phone', { length: 50 }),
    status: salesOrderStatusEnum('status').notNull().default('draft'),
    total: numeric('total', { precision: 12, scale: 2 }).notNull().default('0.00'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('sales_orders_invoice_number_uq').on(table.invoiceNumber),
    index('sales_orders_status_confirmed_at_idx').on(
      table.status,
      table.confirmedAt,
    ),
  ],
);

export const salesOrderItems = pgTable(
  'sales_order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    salesOrderId: uuid('sales_order_id')
      .notNull()
      .references(() => salesOrders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 12, scale: 4 })
      .notNull()
      .default('0.0000'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('sales_order_items_order_product_uq').on(
      table.salesOrderId,
      table.productId,
    ),
    index('sales_order_items_product_id_idx').on(table.productId),
    check('sales_order_items_quantity_positive', sql`${table.quantity} > 0`),
    check('sales_order_items_unit_price_non_negative', sql`${table.unitPrice} >= 0`),
    check('sales_order_items_unit_cost_non_negative', sql`${table.unitCost} >= 0`),
  ],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    type: stockMovementTypeEnum('type').notNull(),
    quantity: integer('quantity').notNull(),
    quantityAfter: integer('quantity_after').notNull(),
    referenceType: varchar('reference_type', { length: 50 }),
    referenceId: uuid('reference_id'),
    reason: text('reason').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('stock_movements_product_created_at_idx').on(
      table.productId,
      table.createdAt,
    ),
    check('stock_movements_quantity_non_zero', sql`${table.quantity} <> 0`),
    check('stock_movements_quantity_after_non_negative', sql`${table.quantityAfter} >= 0`),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id),
    action: varchar('action', { length: 100 }).notNull(),
    entityType: varchar('entity_type', { length: 100 }).notNull(),
    entityId: uuid('entity_id'),
    before: jsonb('before').$type<Record<string, unknown> | null>(),
    after: jsonb('after').$type<Record<string, unknown> | null>(),
    ip: varchar('ip', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('audit_logs_entity_idx').on(table.entityType, table.entityId),
    index('audit_logs_created_at_idx').on(table.createdAt),
  ],
);

export const invoiceCounters = pgTable(
  'invoice_counters',
  {
    year: integer('year').primaryKey(),
    lastNumber: integer('last_number').notNull().default(0),
  },
  (table) => [
    check('invoice_counters_last_number_non_negative', sql`${table.lastNumber} >= 0`),
  ],
);

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type PurchaseOrderStatus =
  (typeof purchaseOrderStatusEnum.enumValues)[number];
export type SalesOrderStatus = (typeof salesOrderStatusEnum.enumValues)[number];
export type StockMovementType =
  (typeof stockMovementTypeEnum.enumValues)[number];
