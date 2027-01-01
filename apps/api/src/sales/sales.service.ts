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
  or,
  type SQL,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { DbService } from '../db/db.service';
import {
  invoiceCounters,
  products,
  salesOrderItems,
  salesOrders,
  users,
} from '../db/schema';
import { StockService } from '../stock/stock.service';
import type { StockTransactionExecutor } from '../stock/stock.types';
import type { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import type { QuerySalesOrdersDto } from './dto/query-sales-orders.dto';
import type { SalesOrderItemInputDto } from './dto/sales-order-item.dto';
import type { UpdateSalesOrderDto } from './dto/update-sales-order.dto';
import {
  calculateSalesLineTotal,
  calculateSalesOrderTotal,
  canTransitionSalesOrderStatus,
  formatInvoiceNumber,
  serializeSalesOrderDetailForRole,
} from './sales-order.util';
import type {
  SalesInvoiceResponse,
  SalesOrderDetailResponse,
  SalesOrderDetailWithCost,
  SalesOrderListItem,
} from './sales.types';

@Injectable()
export class SalesService {
  constructor(
    private readonly dbService: DbService,
    private readonly stockService: StockService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(
    query: QuerySalesOrdersDto,
  ): Promise<PaginatedResponse<SalesOrderListItem>> {
    const conditions: SQL[] = [];

    if (query.status) {
      conditions.push(eq(salesOrders.status, query.status));
    }

    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      const searchCond = or(
        ilike(salesOrders.invoiceNumber, pattern),
        ilike(salesOrders.customerName, pattern),
        ilike(salesOrders.customerPhone, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;

    const [totalRow] = await this.dbService.db
      .select({ total: count() })
      .from(salesOrders)
      .where(whereClause);

    const rows = await this.dbService.db
      .select({
        id: salesOrders.id,
        invoiceNumber: salesOrders.invoiceNumber,
        customerName: salesOrders.customerName,
        customerPhone: salesOrders.customerPhone,
        status: salesOrders.status,
        total: salesOrders.total,
        createdBy: salesOrders.createdBy,
        createdByName: users.name,
        confirmedAt: salesOrders.confirmedAt,
        cancelledAt: salesOrders.cancelledAt,
        createdAt: salesOrders.createdAt,
        updatedAt: salesOrders.updatedAt,
      })
      .from(salesOrders)
      .leftJoin(users, eq(salesOrders.createdBy, users.id))
      .where(whereClause)
      .orderBy(desc(salesOrders.createdAt), desc(salesOrders.id))
      .limit(query.limit)
      .offset(offset);

    const orderIds = rows.map((row) => row.id);
    const itemsByOrder = new Map<string, Array<{ quantity: number }>>();

    if (orderIds.length > 0) {
      const itemRows = await this.dbService.db
        .select({
          salesOrderId: salesOrderItems.salesOrderId,
          quantity: salesOrderItems.quantity,
        })
        .from(salesOrderItems)
        .where(inArray(salesOrderItems.salesOrderId, orderIds));

      for (const item of itemRows) {
        const list = itemsByOrder.get(item.salesOrderId) ?? [];
        list.push(item);
        itemsByOrder.set(item.salesOrderId, list);
      }
    }

    const data: SalesOrderListItem[] = rows.map((row) => {
      const lineItems = itemsByOrder.get(row.id) ?? [];
      let totalQuantity = 0;
      for (const item of lineItems) {
        totalQuantity += item.quantity;
      }

      return {
        ...row,
        itemCount: lineItems.length,
        totalQuantity,
      };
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
  ): Promise<SalesOrderDetailResponse> {
    const detail = await this.loadDetail(this.dbService.db, id);
    if (!detail) {
      throw new NotFoundException({
        code: 'SALES_ORDER_NOT_FOUND',
        message: 'Sales order not found.',
        details: { id },
      });
    }

    return serializeSalesOrderDetailForRole(detail, actor.role);
  }

  async getInvoice(id: string): Promise<SalesInvoiceResponse> {
    const detail = await this.loadDetail(this.dbService.db, id);
    if (!detail) {
      throw new NotFoundException({
        code: 'SALES_ORDER_NOT_FOUND',
        message: 'Sales order not found.',
        details: { id },
      });
    }

    if (!detail.invoiceNumber || detail.status === 'draft') {
      throw new ConflictException({
        code: 'INVOICE_NOT_AVAILABLE',
        message: 'An invoice is only available after a sales order is confirmed.',
        details: { id, status: detail.status },
      });
    }

    return {
      salesOrderId: detail.id,
      invoiceNumber: detail.invoiceNumber,
      status: detail.status,
      isVoid: detail.status === 'cancelled',
      customerName: detail.customerName,
      customerPhone: detail.customerPhone,
      createdByName: detail.createdByName,
      confirmedAt: detail.confirmedAt,
      cancelledAt: detail.cancelledAt,
      currency: 'BDT',
      total: detail.total,
      items: detail.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productSku: item.productSku,
        productName: item.productName,
        productUnit: item.productUnit,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
    };
  }

  async create(
    dto: CreateSalesOrderDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SalesOrderDetailResponse> {
    this.assertNoDuplicateProducts(dto.items);

    return this.dbService.db.transaction(async (tx) => {
      const productMap = await this.loadActiveProducts(
        tx,
        dto.items.map((item) => item.productId),
      );

      const resolvedItems = dto.items.map((item) => {
        const product = productMap.get(item.productId)!;
        const unitPrice =
          item.unitPrice !== undefined
            ? item.unitPrice.toFixed(2)
            : product.sellingPrice;
        return {
          productId: item.productId,
          quantity: item.quantity,
          unitPrice,
          unitCost: '0.0000',
        };
      });

      const total = calculateSalesOrderTotal(resolvedItems);

      const [created] = await tx
        .insert(salesOrders)
        .values({
          invoiceNumber: null,
          customerName: dto.customerName.trim(),
          customerPhone: dto.customerPhone ?? null,
          status: 'draft',
          total,
          createdBy: actor.id,
        })
        .returning();

      await tx.insert(salesOrderItems).values(
        resolvedItems.map((item) => ({
          salesOrderId: created.id,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCost: item.unitCost,
        })),
      );

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'sales_order.created',
          entityType: 'sales_order',
          entityId: created.id,
          before: null,
          after: {
            customerName: created.customerName,
            customerPhone: created.customerPhone,
            status: created.status,
            total: created.total,
            items: resolvedItems.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
            })),
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, created.id);
      return serializeSalesOrderDetailForRole(detail, actor.role);
    });
  }

  async update(
    id: string,
    dto: UpdateSalesOrderDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SalesOrderDetailResponse> {
    if (
      dto.customerName === undefined &&
      dto.customerPhone === undefined &&
      dto.items === undefined
    ) {
      throw new BadRequestException({
        code: 'NO_CHANGES',
        message: 'At least one updatable field must be provided.',
        details: null,
      });
    }

    if (dto.items !== undefined) {
      this.assertNoDuplicateProducts(dto.items);
    }

    return this.dbService.db.transaction(async (tx) => {
      const existing = await this.lockOrderOrThrow(tx, id);
      if (existing.status !== 'draft') {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message: 'Only draft sales orders can be edited.',
          details: { status: existing.status },
        });
      }

      const beforeItems = await tx
        .select({
          productId: salesOrderItems.productId,
          quantity: salesOrderItems.quantity,
          unitPrice: salesOrderItems.unitPrice,
        })
        .from(salesOrderItems)
        .where(eq(salesOrderItems.salesOrderId, id))
        .orderBy(asc(salesOrderItems.productId));

      let nextTotal = existing.total;
      let nextAuditItems = beforeItems;

      if (dto.items !== undefined) {
        const productMap = await this.loadActiveProducts(
          tx,
          dto.items.map((item) => item.productId),
        );

        const resolvedItems = dto.items.map((item) => {
          const product = productMap.get(item.productId)!;
          const unitPrice =
            item.unitPrice !== undefined
              ? item.unitPrice.toFixed(2)
              : product.sellingPrice;
          return {
            productId: item.productId,
            quantity: item.quantity,
            unitPrice,
            unitCost: '0.0000',
          };
        });

        nextTotal = calculateSalesOrderTotal(resolvedItems);

        await tx
          .delete(salesOrderItems)
          .where(eq(salesOrderItems.salesOrderId, id));

        await tx.insert(salesOrderItems).values(
          resolvedItems.map((item) => ({
            salesOrderId: id,
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: item.unitCost,
          })),
        );

        nextAuditItems = resolvedItems.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
        }));
      }

      const nextCustomerName =
        dto.customerName !== undefined
          ? dto.customerName.trim()
          : existing.customerName;
      const nextCustomerPhone =
        dto.customerPhone !== undefined
          ? dto.customerPhone
          : existing.customerPhone;

      await tx
        .update(salesOrders)
        .set({
          customerName: nextCustomerName,
          customerPhone: nextCustomerPhone,
          total: nextTotal,
          updatedAt: new Date(),
        })
        .where(eq(salesOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'sales_order.updated',
          entityType: 'sales_order',
          entityId: id,
          before: {
            customerName: existing.customerName,
            customerPhone: existing.customerPhone,
            total: existing.total,
            items: beforeItems,
          },
          after: {
            customerName: nextCustomerName,
            customerPhone: nextCustomerPhone,
            total: nextTotal,
            items: nextAuditItems,
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      return serializeSalesOrderDetailForRole(detail, actor.role);
    });
  }

  async confirm(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SalesOrderDetailResponse> {
    return this.dbService.db.transaction(async (tx) => {
      // Lock order row FOR UPDATE first to prevent double confirms
      const existing = await this.lockOrderOrThrow(tx, id);

      if (!canTransitionSalesOrderStatus(existing.status, 'confirmed')) {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message: `Cannot confirm a sales order with status "${existing.status}".`,
          details: { status: existing.status },
        });
      }

      const items = await tx
        .select({
          id: salesOrderItems.id,
          productId: salesOrderItems.productId,
          quantity: salesOrderItems.quantity,
          unitPrice: salesOrderItems.unitPrice,
        })
        .from(salesOrderItems)
        .where(eq(salesOrderItems.salesOrderId, id))
        .orderBy(asc(salesOrderItems.productId));

      if (items.length === 0) {
        throw new BadRequestException({
          code: 'EMPTY_SALES_ORDER',
          message: 'Cannot confirm a sales order with no line items.',
          details: { id },
        });
      }

      // Allocate next sequential invoice number from the locked invoice_counters row.
      // Because this runs inside the same transaction, any stock shortage rolls back
      // the counter update automatically so no invoice number is wasted.
      const invoiceNumber = await this.allocateNextInvoiceNumber(tx);

      // Deduct stock atomically in ascending productId order.
      // If any line lacks stock or is archived, the entire transaction rolls back.
      const applied = await this.stockService.applyBatchMovementsInTx(
        tx,
        items.map((item) => ({
          productId: item.productId,
          type: 'sale',
          delta: -item.quantity,
          reason: `Sales order ${invoiceNumber} confirmed`,
          userId: actor.id,
          ip,
          referenceType: 'sales_order',
          referenceId: id,
          allowArchived: false,
        })),
      );

      const costByProductId = new Map<string, string>();
      for (const entry of applied) {
        if (entry.product.averageCost !== undefined) {
          costByProductId.set(entry.product.id, entry.product.averageCost);
        }
      }

      const now = new Date();
      for (const item of items) {
        const snapshotCost = costByProductId.get(item.productId) ?? '0.0000';
        await tx
          .update(salesOrderItems)
          .set({
            unitCost: snapshotCost,
            updatedAt: now,
          })
          .where(eq(salesOrderItems.id, item.id));
      }

      await tx
        .update(salesOrders)
        .set({
          status: 'confirmed',
          invoiceNumber,
          confirmedAt: now,
          updatedAt: now,
        })
        .where(eq(salesOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'sales_order.confirmed',
          entityType: 'sales_order',
          entityId: id,
          before: {
            status: existing.status,
            invoiceNumber: existing.invoiceNumber,
            confirmedAt: existing.confirmedAt,
          },
          after: {
            status: 'confirmed',
            invoiceNumber,
            confirmedAt: now.toISOString(),
            total: existing.total,
            items: items.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              unitCost: costByProductId.get(i.productId) ?? '0.0000',
            })),
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      return serializeSalesOrderDetailForRole(detail, actor.role);
    });
  }

  async cancel(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SalesOrderDetailResponse> {
    return this.dbService.db.transaction(async (tx) => {
      // Lock order row FOR UPDATE first so cancelling twice returns stock at most once
      const existing = await this.lockOrderOrThrow(tx, id);

      if (!canTransitionSalesOrderStatus(existing.status, 'cancelled')) {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS',
          message: `Cannot cancel a sales order with status "${existing.status}".`,
          details: { status: existing.status },
        });
      }

      if (existing.status === 'confirmed' && actor.role === 'staff') {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Only Admin and Manager can cancel a confirmed sales order.',
          details: null,
        });
      }

      let reversedItems: Array<{
        productId: string;
        quantity: number;
        unitCost: string;
      }> = [];

      if (existing.status === 'confirmed') {
        const items = await tx
          .select({
            productId: salesOrderItems.productId,
            quantity: salesOrderItems.quantity,
            unitCost: salesOrderItems.unitCost,
          })
          .from(salesOrderItems)
          .where(eq(salesOrderItems.salesOrderId, id))
          .orderBy(asc(salesOrderItems.productId));

        reversedItems = items;

        // Return stock at the exact unit cost snapshotted on each order line.
        await this.stockService.applyBatchMovementsInTx(
          tx,
          items.map((item) => ({
            productId: item.productId,
            type: 'sale_reversal',
            delta: item.quantity,
            unitCost: Number(item.unitCost),
            reason: `Sales order ${existing.invoiceNumber ?? id} cancelled`,
            userId: actor.id,
            ip,
            referenceType: 'sales_order',
            referenceId: id,
            allowArchived: true,
          })),
        );
      }

      const now = new Date();
      // Preserve existing.invoiceNumber so cancelled invoices are marked VOID and never reused.
      await tx
        .update(salesOrders)
        .set({
          status: 'cancelled',
          cancelledAt: now,
          updatedAt: now,
        })
        .where(eq(salesOrders.id, id));

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'sales_order.cancelled',
          entityType: 'sales_order',
          entityId: id,
          before: {
            status: existing.status,
            invoiceNumber: existing.invoiceNumber,
            cancelledAt: existing.cancelledAt,
          },
          after: {
            status: 'cancelled',
            invoiceNumber: existing.invoiceNumber,
            cancelledAt: now.toISOString(),
            stockReversed: existing.status === 'confirmed',
            ...(reversedItems.length > 0 ? { reversedItems } : {}),
          },
          ip,
        },
        tx,
      );

      const detail = await this.loadDetailOrThrow(tx, id);
      return serializeSalesOrderDetailForRole(detail, actor.role);
    });
  }

  private assertNoDuplicateProducts(
    items: ReadonlyArray<Pick<SalesOrderItemInputDto, 'productId'>>,
  ): void {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.productId)) {
        throw new BadRequestException({
          code: 'DUPLICATE_ORDER_ITEM',
          message: 'Each product may appear only once on a sales order.',
          details: { productId: item.productId },
        });
      }
      seen.add(item.productId);
    }
  }

  private async loadActiveProducts(
    tx: StockTransactionExecutor,
    productIds: string[],
  ): Promise<
    Map<
      string,
      { id: string; sellingPrice: string; archivedAt: Date | null }
    >
  > {
    const rows = await tx
      .select({
        id: products.id,
        sellingPrice: products.sellingPrice,
        archivedAt: products.archivedAt,
      })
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
          message: 'Archived products cannot be added to sales orders.',
          details: { productId },
        });
      }
    }

    return byId;
  }

  private async allocateNextInvoiceNumber(
    tx: StockTransactionExecutor,
  ): Promise<string> {
    const year = new Date().getUTCFullYear();

    await tx
      .insert(invoiceCounters)
      .values({ year, lastNumber: 0 })
      .onConflictDoNothing({ target: invoiceCounters.year });

    const [counter] = await tx
      .select({
        year: invoiceCounters.year,
        lastNumber: invoiceCounters.lastNumber,
      })
      .from(invoiceCounters)
      .where(eq(invoiceCounters.year, year))
      .for('update')
      .limit(1);

    const nextNumber = (counter?.lastNumber ?? 0) + 1;

    await tx
      .update(invoiceCounters)
      .set({ lastNumber: nextNumber })
      .where(eq(invoiceCounters.year, year));

    return formatInvoiceNumber(year, nextNumber);
  }

  private async lockOrderOrThrow(
    tx: StockTransactionExecutor,
    id: string,
  ): Promise<typeof salesOrders.$inferSelect> {
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(eq(salesOrders.id, id))
      .for('update')
      .limit(1);

    if (!order) {
      throw new NotFoundException({
        code: 'SALES_ORDER_NOT_FOUND',
        message: 'Sales order not found.',
        details: { id },
      });
    }

    return order;
  }

  private async loadDetailOrThrow(
    executor: DbService['db'] | StockTransactionExecutor,
    id: string,
  ): Promise<SalesOrderDetailWithCost> {
    const detail = await this.loadDetail(executor, id);
    if (!detail) {
      throw new NotFoundException({
        code: 'SALES_ORDER_NOT_FOUND',
        message: 'Sales order not found.',
        details: { id },
      });
    }
    return detail;
  }

  private async loadDetail(
    executor: DbService['db'] | StockTransactionExecutor,
    id: string,
  ): Promise<SalesOrderDetailWithCost | null> {
    const [header] = await executor
      .select({
        id: salesOrders.id,
        invoiceNumber: salesOrders.invoiceNumber,
        customerName: salesOrders.customerName,
        customerPhone: salesOrders.customerPhone,
        status: salesOrders.status,
        total: salesOrders.total,
        createdBy: salesOrders.createdBy,
        createdByName: users.name,
        confirmedAt: salesOrders.confirmedAt,
        cancelledAt: salesOrders.cancelledAt,
        createdAt: salesOrders.createdAt,
        updatedAt: salesOrders.updatedAt,
      })
      .from(salesOrders)
      .leftJoin(users, eq(salesOrders.createdBy, users.id))
      .where(eq(salesOrders.id, id))
      .limit(1);

    if (!header) {
      return null;
    }

    const rawItems = await executor
      .select({
        id: salesOrderItems.id,
        productId: salesOrderItems.productId,
        productSku: products.sku,
        productName: products.name,
        productUnit: products.unit,
        productArchivedAt: products.archivedAt,
        quantity: salesOrderItems.quantity,
        unitPrice: salesOrderItems.unitPrice,
        unitCost: salesOrderItems.unitCost,
      })
      .from(salesOrderItems)
      .innerJoin(products, eq(salesOrderItems.productId, products.id))
      .where(eq(salesOrderItems.salesOrderId, id))
      .orderBy(asc(salesOrderItems.createdAt), asc(salesOrderItems.id));

    return {
      ...header,
      items: rawItems.map((item) => ({
        ...item,
        lineTotal: calculateSalesLineTotal(item.quantity, item.unitPrice),
      })),
    };
  }
}
