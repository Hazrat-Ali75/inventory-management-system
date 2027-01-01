import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  like,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { DbService } from '../db/db.service';
import {
  goodsReceipts,
  products,
  productSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  users,
  type PurchaseOrderStatus,
  type UserRole,
} from '../db/schema';
import { StockService } from '../stock/stock.service';
import type { StockTransactionExecutor } from '../stock/stock.types';
import type { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import type { PurchaseOrderItemInputDto } from './dto/purchase-order-item.dto';
import type { QueryPurchaseOrdersDto } from './dto/query-purchase-orders.dto';
import type { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import type { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import {
  calculateLineTotal,
  calculateOrderTotal,
  canTransitionPurchaseOrderStatus,
  determinePostReceiptStatus,
  formatPurchaseOrderNumber,
  parsePurchaseOrderSequence,
  serializePurchaseOrderDetailForRole,
  serializePurchaseOrderListItemForRole,
} from './purchase-order.util';
import type {
  GoodsReceiptSummary,
  PurchaseOrderDetailResponse,
  PurchaseOrderDetailWithCost,
  PurchaseOrderListItem,
  PurchaseOrderListItemWithCost,
  ReceivePurchaseOrderResponse,
} from './purchases.types';

const STAFF_OPEN_STATUSES: readonly PurchaseOrderStatus[] = [
  'ordered',
  'partly_received',
];

const STAFF_READABLE_STATUSES: readonly PurchaseOrderStatus[] = [
  'ordered',
  'partly_received',
  'received',
  'closed',
];

@Injectable()
export class PurchasesService {
  constructor(
    private readonly dbService: DbService,
    private readonly stockService: StockService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(
    query: QueryPurchaseOrdersDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<PurchaseOrderListItem>> {
    const conditions: SQL[] = [];

    if (actor.role === 'staff') {
      if (query.status) {
        if (!STAFF_READABLE_STATUSES.includes(query.status)) {
          return {
            data: [],
            meta: { page: query.page, limit: query.limit, total: 0 },
          };
        }
        conditions.push(eq(purchaseOrders.status, query.status));
      } else {
        conditions.push(
          inArray(purchaseOrders.status, [...STAFF_OPEN_STATUSES]),
        );
      }
    } else if (query.status) {
      conditions.push(eq(purchaseOrders.status, query.status));
    }

    if (query.supplierId) {
      conditions.push(eq(purchaseOrders.supplierId, query.supplierId));
    }

    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      const searchCond = or(
        ilike(purchaseOrders.number, pattern),
        ilike(suppliers.name, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;

    const [totalRow] = await this.dbService.db
      .select({ total: count() })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(whereClause);

    const rows = await this.dbService.db
      .select({
        id: purchaseOrders.id,
        number: purchaseOrders.number,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        status: purchaseOrders.status,
        createdBy: purchaseOrders.createdBy,
        createdByName: users.name,
        orderedAt: purchaseOrders.orderedAt,
        createdAt: purchaseOrders.createdAt,
        updatedAt: purchaseOrders.updatedAt,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .leftJoin(users, eq(purchaseOrders.createdBy, users.id))
      .where(whereClause)
      .orderBy(desc(purchaseOrders.createdAt), desc(purchaseOrders.id))
      .limit(query.limit)
      .offset(offset);

    const orderIds = rows.map((row) => row.id);
    const itemsByOrder = new Map<
      string,
      Array<{ quantity: number; receivedQuantity: number; unitCost: string }>
    >();

    if (orderIds.length > 0) {
      const itemRows = await this.dbService.db
        .select({
          purchaseOrderId: purchaseOrderItems.purchaseOrderId,
          quantity: purchaseOrderItems.quantity,
          receivedQuantity: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
        })
        .from(purchaseOrderItems)
        .where(inArray(purchaseOrderItems.purchaseOrderId, orderIds));

      for (const item of itemRows) {
        const list = itemsByOrder.get(item.purchaseOrderId) ?? [];
        list.push(item);
        itemsByOrder.set(item.purchaseOrderId, list);
      }
    }

    const data: PurchaseOrderListItem[] = rows.map((row) => {
      const lineItems = itemsByOrder.get(row.id) ?? [];
      let totalQuantity = 0;
      let receivedQuantity = 0;
      for (const item of lineItems) {
        totalQuantity += item.quantity;
        receivedQuantity += item.receivedQuantity;
      }

      const full: PurchaseOrderListItemWithCost = {
        ...row,
        itemCount: lineItems.length,
        totalQuantity,
        receivedQuantity,
        totalCost: calculateOrderTotal(lineItems),
      };

      return serializePurchaseOrderListItemForRole(full, actor.role);
    });

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total: Number(totalRow?.total ?? 0),
      },
    };
  }

  async findOne(
    id: string,
    actor: AuthenticatedUser,
  ): Promise<PurchaseOrderDetailResponse> {
    const detail = await this.loadDetail(this.dbService.db, id);
    if (!detail) {
      throw new NotFoundException({
        code: 'PURCHASE_ORDER_NOT_FOUND',
        message: 'Purchase order not found.',
        details: { id },
      });
    }

    if (actor.role === 'staff' && detail.status === 'draft') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Staff cannot view draft purchase orders.',
        details: null,
      });
    }

    return serializePurchaseOrderDetailForRole(detail, actor.role);
  }

  async create(
    dto: CreatePurchaseOrderDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<PurchaseOrderDetailResponse> {
    this.assertNoDuplicateProducts(dto.items, 'DUPLICATE_ORDER_ITEM');

    return this.dbService.db.transaction(async (tx) => {
      await this.assertActiveSupplier(tx, dto.supplierId);
      await this.assertActiveProducts(
        tx,
        dto.items.map((item) => item.productId),
      );

      const poNumber = await this.generateNextOrderNumber(tx);

      const [created] = await tx
        .insert(purchaseOrders)
        .values({
          number: poNumber,
          supplierId: dto.supplierId,
          status: 'draft',
          createdBy: actor.id,
        })
        .returning();

      const itemValues = dto.items.map((item) => ({
        purchaseOrderId: created.id,
        productId: item.productId,
        quantity: item.quantity,
        receivedQuantity: 0,
        unitCost: item.unitCost.toFixed(4),
      }));

      await tx.insert(purchaseOrderItems).values(itemValues);

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'purchase_order.created',
          entityType: 'purchase_order',
          entityId: created.id,
          before: null,
          after: {
            number: created.number,
            supplierId: created.supplierId,
            status: created.status,
            items: itemValues.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              unitCost: i.unitCost,
            })),
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, created.id);
      return serializePurchaseOrderDetailForRole(detail, actor.role);
    });
  }

  async update(
    id: string,
    dto: UpdatePurchaseOrderDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<PurchaseOrderDetailResponse> {
    if (dto.supplierId === undefined && dto.items === undefined) {
      throw new BadRequestException({
        code: 'NO_CHANGES',
        message: 'At least supplierId or items must be provided.',
        details: null,
      });
    }

    if (dto.items !== undefined) {
      this.assertNoDuplicateProducts(dto.items, 'DUPLICATE_ORDER_ITEM');
    }

    return this.dbService.db.transaction(async (tx) => {
      const existing = await this.lockOrderOrThrow(tx, id);
      if (existing.status !== 'draft') {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message: 'Only draft purchase orders can be edited.',
          details: { status: existing.status },
        });
      }

      const beforeItems = await tx
        .select({
          productId: purchaseOrderItems.productId,
          quantity: purchaseOrderItems.quantity,
          unitCost: purchaseOrderItems.unitCost,
        })
        .from(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, id))
        .orderBy(asc(purchaseOrderItems.productId));

      const targetSupplierId = dto.supplierId ?? existing.supplierId;
      await this.assertActiveSupplier(tx, targetSupplierId);

      let nextAuditItems = beforeItems;
      if (dto.items !== undefined) {
        await this.assertActiveProducts(
          tx,
          dto.items.map((item) => item.productId),
        );

        await tx
          .delete(purchaseOrderItems)
          .where(eq(purchaseOrderItems.purchaseOrderId, id));

        const newItemValues = dto.items.map((item) => ({
          purchaseOrderId: id,
          productId: item.productId,
          quantity: item.quantity,
          receivedQuantity: 0,
          unitCost: item.unitCost.toFixed(4),
        }));

        await tx.insert(purchaseOrderItems).values(newItemValues);
        nextAuditItems = newItemValues.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitCost: i.unitCost,
        }));
      }

      await tx
        .update(purchaseOrders)
        .set({
          supplierId: targetSupplierId,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'purchase_order.updated',
          entityType: 'purchase_order',
          entityId: id,
          before: {
            supplierId: existing.supplierId,
            items: beforeItems,
          },
          after: {
            supplierId: targetSupplierId,
            items: nextAuditItems,
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      return serializePurchaseOrderDetailForRole(detail, actor.role);
    });
  }

  async order(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.dbService.db.transaction(async (tx) => {
      const existing = await this.lockOrderOrThrow(tx, id);

      if (!canTransitionPurchaseOrderStatus(existing.status, 'ordered')) {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message: `Cannot send a purchase order with status "${existing.status}".`,
          details: { status: existing.status },
        });
      }

      await this.assertActiveSupplier(tx, existing.supplierId);

      const items = await tx
        .select({
          productId: purchaseOrderItems.productId,
          archivedAt: products.archivedAt,
        })
        .from(purchaseOrderItems)
        .innerJoin(products, eq(purchaseOrderItems.productId, products.id))
        .where(eq(purchaseOrderItems.purchaseOrderId, id));

      if (items.length === 0) {
        throw new BadRequestException({
          code: 'EMPTY_PURCHASE_ORDER',
          message: 'Cannot send a purchase order with no line items.',
          details: { id },
        });
      }

      const archivedItem = items.find((item) => item.archivedAt !== null);
      if (archivedItem) {
        throw new ConflictException({
          code: 'PRODUCT_ARCHIVED',
          message: 'Cannot send a purchase order containing archived products.',
          details: { productId: archivedItem.productId },
        });
      }

      const now = new Date();
      await tx
        .update(purchaseOrders)
        .set({
          status: 'ordered',
          orderedAt: now,
          updatedAt: now,
        })
        .where(eq(purchaseOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'purchase_order.ordered',
          entityType: 'purchase_order',
          entityId: id,
          before: {
            status: existing.status,
            orderedAt: existing.orderedAt,
          },
          after: {
            status: 'ordered',
            orderedAt: now.toISOString(),
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      return serializePurchaseOrderDetailForRole(detail, actor.role);
    });
  }

  async cancel(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.dbService.db.transaction(async (tx) => {
      const existing = await this.lockOrderOrThrow(tx, id);

      if (!canTransitionPurchaseOrderStatus(existing.status, 'cancelled')) {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message: `Cannot cancel a purchase order with status "${existing.status}".`,
          details: { status: existing.status },
        });
      }

      const now = new Date();
      await tx
        .update(purchaseOrders)
        .set({
          status: 'cancelled',
          updatedAt: now,
        })
        .where(eq(purchaseOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'purchase_order.cancelled',
          entityType: 'purchase_order',
          entityId: id,
          before: { status: existing.status },
          after: { status: 'cancelled' },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      return serializePurchaseOrderDetailForRole(detail, actor.role);
    });
  }

  async close(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.dbService.db.transaction(async (tx) => {
      const existing = await this.lockOrderOrThrow(tx, id);

      if (!canTransitionPurchaseOrderStatus(existing.status, 'closed')) {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message:
            'Only partly received purchase orders can be closed to stop waiting for remaining items.',
          details: { status: existing.status },
        });
      }

      const now = new Date();
      await tx
        .update(purchaseOrders)
        .set({
          status: 'closed',
          updatedAt: now,
        })
        .where(eq(purchaseOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'purchase_order.closed',
          entityType: 'purchase_order',
          entityId: id,
          before: { status: existing.status },
          after: { status: 'closed' },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      return serializePurchaseOrderDetailForRole(detail, actor.role);
    });
  }

  async receive(
    id: string,
    dto: ReceivePurchaseOrderDto,
    idempotencyKeyHeader: string | undefined,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<ReceivePurchaseOrderResponse> {
    const idempotencyKey = this.resolveIdempotencyKey(
      dto.idempotencyKey,
      idempotencyKeyHeader,
    );
    this.assertNoDuplicateProducts(dto.items, 'DUPLICATE_RECEIVE_ITEM');

    return this.dbService.db.transaction(async (tx) => {
      // Lock the PO row first so concurrent receives (including duplicate idempotency keys)
      // serialize cleanly before inspecting goods_receipts and order status.
      const existing = await this.lockOrderOrThrow(tx, id);

      const [existingReceipt] = await tx
        .select({
          id: goodsReceipts.id,
          purchaseOrderId: goodsReceipts.purchaseOrderId,
          idempotencyKey: goodsReceipts.idempotencyKey,
          receivedBy: goodsReceipts.receivedBy,
          receivedByName: users.name,
          createdAt: goodsReceipts.createdAt,
        })
        .from(goodsReceipts)
        .leftJoin(users, eq(goodsReceipts.receivedBy, users.id))
        .where(eq(goodsReceipts.idempotencyKey, idempotencyKey))
        .limit(1);

      if (existingReceipt) {
        if (existingReceipt.purchaseOrderId !== id) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_KEY_CONFLICT',
            message:
              'This idempotency key was already used for another purchase order.',
            details: { idempotencyKey },
          });
        }

        const detail = await this.loadDetailOrThrow(tx, id);
        return {
          order: serializePurchaseOrderDetailForRole(detail, actor.role),
          receipt: existingReceipt,
          idempotentReplay: true,
        };
      }

      if (
        existing.status !== 'ordered' &&
        existing.status !== 'partly_received'
      ) {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message: `Cannot receive goods for a purchase order with status "${existing.status}".`,
          details: { status: existing.status },
        });
      }

      const orderItems = await tx
        .select({
          id: purchaseOrderItems.id,
          productId: purchaseOrderItems.productId,
          quantity: purchaseOrderItems.quantity,
          receivedQuantity: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
        })
        .from(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, id))
        .orderBy(asc(purchaseOrderItems.productId));

      const itemByProductId = new Map(
        orderItems.map((item) => [item.productId, item]),
      );

      for (const reqItem of dto.items) {
        const orderItem = itemByProductId.get(reqItem.productId);
        if (!orderItem) {
          throw new BadRequestException({
            code: 'ITEM_NOT_ON_ORDER',
            message: 'Product is not on this purchase order.',
            details: { productId: reqItem.productId },
          });
        }

        const remaining = orderItem.quantity - orderItem.receivedQuantity;
        if (reqItem.quantity > remaining) {
          throw new ConflictException({
            code: 'OVER_RECEIPT_NOT_ALLOWED',
            message: `Cannot receive ${reqItem.quantity} units; only ${remaining} remaining on order.`,
            details: {
              productId: reqItem.productId,
              requested: reqItem.quantity,
              remaining,
              ordered: orderItem.quantity,
              alreadyReceived: orderItem.receivedQuantity,
            },
          });
        }
      }

      const now = new Date();
      const [createdReceipt] = await tx
        .insert(goodsReceipts)
        .values({
          purchaseOrderId: id,
          idempotencyKey,
          receivedBy: actor.id,
        })
        .returning({
          id: goodsReceipts.id,
          purchaseOrderId: goodsReceipts.purchaseOrderId,
          idempotencyKey: goodsReceipts.idempotencyKey,
          receivedBy: goodsReceipts.receivedBy,
          createdAt: goodsReceipts.createdAt,
        });

      const orderedReceives = [...dto.items].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      );

      const beforeReceivedMap = new Map<string, number>();
      const afterReceivedMap = new Map<string, number>();

      for (const item of orderItems) {
        beforeReceivedMap.set(item.productId, item.receivedQuantity);
        afterReceivedMap.set(item.productId, item.receivedQuantity);
      }

      for (const reqItem of orderedReceives) {
        const orderItem = itemByProductId.get(reqItem.productId)!;
        const nextReceived = orderItem.receivedQuantity + reqItem.quantity;
        afterReceivedMap.set(reqItem.productId, nextReceived);

        await tx
          .update(purchaseOrderItems)
          .set({
            receivedQuantity: nextReceived,
            updatedAt: now,
          })
          .where(eq(purchaseOrderItems.id, orderItem.id));
      }

      // Single stock writer: updates quantity_on_hand, weighted average_cost,
      // inserts immutable purchase_receipt movements, and writes product audit entries.
      await this.stockService.applyBatchMovementsInTx(
        tx,
        orderedReceives.map((reqItem) => {
          const orderItem = itemByProductId.get(reqItem.productId)!;
          return {
            productId: reqItem.productId,
            type: 'purchase_receipt',
            delta: reqItem.quantity,
            unitCost: Number(orderItem.unitCost),
            reason: `Purchase order ${existing.number} receipt`,
            userId: actor.id,
            ip,
            referenceType: 'purchase_order',
            referenceId: id,
          };
        }),
      );

      // Update supplier's last unit cost for each received product (ascending productId order).
      for (const reqItem of orderedReceives) {
        const orderItem = itemByProductId.get(reqItem.productId)!;
        await tx
          .insert(productSuppliers)
          .values({
            productId: reqItem.productId,
            supplierId: existing.supplierId,
            lastUnitCost: orderItem.unitCost,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [productSuppliers.productId, productSuppliers.supplierId],
            set: {
              lastUnitCost: orderItem.unitCost,
              updatedAt: now,
            },
          });
      }

      const nextStatus = determinePostReceiptStatus(
        orderItems.map((item) => ({
          quantity: item.quantity,
          receivedQuantity: afterReceivedMap.get(item.productId) ?? 0,
        })),
      );

      await tx
        .update(purchaseOrders)
        .set({
          status: nextStatus,
          updatedAt: now,
        })
        .where(eq(purchaseOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'purchase_order.received',
          entityType: 'purchase_order',
          entityId: id,
          before: {
            status: existing.status,
            receivedByProduct: Object.fromEntries(beforeReceivedMap),
          },
          after: {
            status: nextStatus,
            receiptId: createdReceipt.id,
            idempotencyKey,
            receivedItems: orderedReceives.map((r) => ({
              productId: r.productId,
              quantity: r.quantity,
            })),
            receivedByProduct: Object.fromEntries(afterReceivedMap),
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      const receipt: GoodsReceiptSummary = {
        ...createdReceipt,
        receivedByName: actor.name,
      };

      return {
        order: serializePurchaseOrderDetailForRole(detail, actor.role),
        receipt,
        idempotentReplay: false,
      };
    });
  }

  private resolveIdempotencyKey(
    bodyKey: string | undefined,
    headerKey: string | undefined,
  ): string {
    const trimmedBody = bodyKey?.trim() ?? '';
    const trimmedHeader = headerKey?.trim() ?? '';

    if (trimmedBody && trimmedHeader && trimmedBody !== trimmedHeader) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_MISMATCH',
        message:
          'Idempotency-Key header and body idempotencyKey do not match.',
        details: null,
      });
    }

    const resolved = trimmedBody || trimmedHeader;
    if (!resolved) {
      throw new BadRequestException({
        code: 'MISSING_IDEMPOTENCY_KEY',
        message:
          'An idempotency key is required via the Idempotency-Key header or request body.',
        details: null,
      });
    }

    if (resolved.length > 255) {
      throw new BadRequestException({
        code: 'INVALID_IDEMPOTENCY_KEY',
        message: 'Idempotency key must be 255 characters or fewer.',
        details: null,
      });
    }

    return resolved;
  }

  private assertNoDuplicateProducts(
    items: ReadonlyArray<{ productId: string }>,
    code: string,
  ): void {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.productId)) {
        throw new BadRequestException({
          code,
          message: 'Each product may appear only once per request.',
          details: { productId: item.productId },
        });
      }
      seen.add(item.productId);
    }
  }

  private async assertActiveSupplier(
    tx: StockTransactionExecutor,
    supplierId: string,
  ): Promise<void> {
    const [supplier] = await tx
      .select({ id: suppliers.id, archivedAt: suppliers.archivedAt })
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1);

    if (!supplier) {
      throw new NotFoundException({
        code: 'SUPPLIER_NOT_FOUND',
        message: 'Supplier not found.',
        details: { supplierId },
      });
    }

    if (supplier.archivedAt) {
      throw new ConflictException({
        code: 'SUPPLIER_ARCHIVED',
        message: 'Cannot use an archived supplier on a purchase order.',
        details: { supplierId },
      });
    }
  }

  private async assertActiveProducts(
    tx: StockTransactionExecutor,
    productIds: string[],
  ): Promise<void> {
    const rows = await tx
      .select({ id: products.id, archivedAt: products.archivedAt })
      .from(products)
      .where(inArray(products.id, productIds));

    const byId = new Map(rows.map((row) => [row.id, row]));

    for (const productId of productIds) {
      const product = byId.get(productId);
      if (!product) {
        throw new NotFoundException({
          code: 'PRODUCT_NOT_FOUND',
          message: 'Product not found.',
          details: { productId },
        });
      }
      if (product.archivedAt) {
        throw new ConflictException({
          code: 'PRODUCT_ARCHIVED',
          message: 'Archived products cannot be added to purchase orders.',
          details: { productId },
        });
      }
    }
  }

  private async generateNextOrderNumber(
    tx: StockTransactionExecutor,
  ): Promise<string> {
    const year = new Date().getUTCFullYear();
    const lockKey = `purchase_orders_number_${year}`;

    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

    const prefix = `PO-${year}-`;
    const [latest] = await tx
      .select({ number: purchaseOrders.number })
      .from(purchaseOrders)
      .where(like(purchaseOrders.number, `${prefix}%`))
      .orderBy(desc(purchaseOrders.number))
      .limit(1);

    const lastSeq = latest ? parsePurchaseOrderSequence(latest.number, year) : 0;
    return formatPurchaseOrderNumber(year, lastSeq + 1);
  }

  private async lockOrderOrThrow(
    tx: StockTransactionExecutor,
    id: string,
  ): Promise<typeof purchaseOrders.$inferSelect> {
    const [order] = await tx
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, id))
      .for('update')
      .limit(1);

    if (!order) {
      throw new NotFoundException({
        code: 'PURCHASE_ORDER_NOT_FOUND',
        message: 'Purchase order not found.',
        details: { id },
      });
    }

    return order;
  }

  private async loadDetailOrThrow(
    executor: DbService['db'] | StockTransactionExecutor,
    id: string,
  ): Promise<PurchaseOrderDetailWithCost> {
    const detail = await this.loadDetail(executor, id);
    if (!detail) {
      throw new NotFoundException({
        code: 'PURCHASE_ORDER_NOT_FOUND',
        message: 'Purchase order not found.',
        details: { id },
      });
    }
    return detail;
  }

  private async loadDetail(
    executor: DbService['db'] | StockTransactionExecutor,
    id: string,
  ): Promise<PurchaseOrderDetailWithCost | null> {
    const [header] = await executor
      .select({
        id: purchaseOrders.id,
        number: purchaseOrders.number,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        supplierContactPerson: suppliers.contactPerson,
        supplierPhone: suppliers.phone,
        supplierEmail: suppliers.email,
        status: purchaseOrders.status,
        createdBy: purchaseOrders.createdBy,
        createdByName: users.name,
        orderedAt: purchaseOrders.orderedAt,
        createdAt: purchaseOrders.createdAt,
        updatedAt: purchaseOrders.updatedAt,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .leftJoin(users, eq(purchaseOrders.createdBy, users.id))
      .where(eq(purchaseOrders.id, id))
      .limit(1);

    if (!header) {
      return null;
    }

    const rawItems = await executor
      .select({
        id: purchaseOrderItems.id,
        productId: purchaseOrderItems.productId,
        productSku: products.sku,
        productName: products.name,
        productUnit: products.unit,
        productArchivedAt: products.archivedAt,
        quantity: purchaseOrderItems.quantity,
        receivedQuantity: purchaseOrderItems.receivedQuantity,
        unitCost: purchaseOrderItems.unitCost,
      })
      .from(purchaseOrderItems)
      .innerJoin(products, eq(purchaseOrderItems.productId, products.id))
      .where(eq(purchaseOrderItems.purchaseOrderId, id))
      .orderBy(asc(purchaseOrderItems.createdAt), asc(purchaseOrderItems.id));

    const items = rawItems.map((item) => ({
      ...item,
      remainingQuantity: item.quantity - item.receivedQuantity,
      lineTotal: calculateLineTotal(item.quantity, item.unitCost),
    }));

    const receipts = await executor
      .select({
        id: goodsReceipts.id,
        purchaseOrderId: goodsReceipts.purchaseOrderId,
        idempotencyKey: goodsReceipts.idempotencyKey,
        receivedBy: goodsReceipts.receivedBy,
        receivedByName: users.name,
        createdAt: goodsReceipts.createdAt,
      })
      .from(goodsReceipts)
      .leftJoin(users, eq(goodsReceipts.receivedBy, users.id))
      .where(eq(goodsReceipts.purchaseOrderId, id))
      .orderBy(desc(goodsReceipts.createdAt), desc(goodsReceipts.id));

    return {
      ...header,
      totalCost: calculateOrderTotal(rawItems),
      items,
      receipts,
    };
  }
}

// Re-export DTO type for controller/tests convenience
export type { PurchaseOrderItemInputDto, UserRole };
