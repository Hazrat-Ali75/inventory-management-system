import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { DbService } from '../db/db.service';
import { products, stockMovements, users } from '../db/schema';
import { canViewCost } from '../products/products.service';
import type { CreateStockMovementDto } from './dto/create-stock-movement.dto';
import type { QueryStockMovementsDto } from './dto/query-stock-movements.dto';
import { calculateWeightedAverageCost } from './stock-cost.util';
import type {
  AppliedStockMovementResult,
  ApplyStockMovementInput,
  StockMovementListItem,
  StockTransactionExecutor,
} from './stock.types';

/**
 * Sole writer of `products.quantity_on_hand`.
 * Every stock mutation updates the product, appends an immutable row to
 * `stock_movements`, and writes an entry to `audit_logs` within a single
 * PostgreSQL transaction.
 */
@Injectable()
export class StockService {
  constructor(
    private readonly dbService: DbService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(
    query: QueryStockMovementsDto,
  ): Promise<PaginatedResponse<StockMovementListItem>> {
    const conditions: SQL[] = [];

    if (query.productId) {
      conditions.push(eq(stockMovements.productId, query.productId));
    }
    if (query.type) {
      conditions.push(eq(stockMovements.type, query.type));
    }
    if (query.userId) {
      conditions.push(eq(stockMovements.userId, query.userId));
    }
    if (query.from) {
      conditions.push(gte(stockMovements.createdAt, new Date(query.from)));
    }
    if (query.to) {
      conditions.push(lte(stockMovements.createdAt, new Date(query.to)));
    }
    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      const searchCond = or(
        ilike(products.name, pattern),
        ilike(products.sku, pattern),
        ilike(stockMovements.reason, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;

    const [totalRow] = await this.dbService.db
      .select({ total: count() })
      .from(stockMovements)
      .innerJoin(products, eq(stockMovements.productId, products.id))
      .where(whereClause);

    const rows = await this.dbService.db
      .select({
        id: stockMovements.id,
        productId: stockMovements.productId,
        productSku: products.sku,
        productName: products.name,
        productUnit: products.unit,
        type: stockMovements.type,
        quantity: stockMovements.quantity,
        quantityAfter: stockMovements.quantityAfter,
        referenceType: stockMovements.referenceType,
        referenceId: stockMovements.referenceId,
        reason: stockMovements.reason,
        userId: stockMovements.userId,
        userName: users.name,
        userEmail: users.email,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .innerJoin(products, eq(stockMovements.productId, products.id))
      .leftJoin(users, eq(stockMovements.userId, users.id))
      .where(whereClause)
      .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
      .limit(query.limit)
      .offset(offset);

    return {
      data: rows,
      meta: {
        page: query.page,
        limit: query.limit,
        total: Number(totalRow?.total ?? 0),
      },
    };
  }

  async createManualMovement(
    dto: CreateStockMovementDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<AppliedStockMovementResult> {
    if (dto.type === 'adjustment' && actor.role === 'staff') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only Admin and Manager can record stock adjustments.',
        details: null,
      });
    }

    if (dto.unitCost !== undefined) {
      if (!canViewCost(actor.role)) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Only Admin and Manager can specify unit cost.',
          details: null,
        });
      }
      if (dto.type !== 'manual_in') {
        throw new BadRequestException({
          code: 'UNIT_COST_NOT_ALLOWED',
          message: 'Unit cost can only be specified on manual stock-in movements.',
          details: null,
        });
      }
    }

    let delta: number;
    if (dto.type === 'manual_in') {
      if (dto.quantity <= 0) {
        throw new BadRequestException({
          code: 'INVALID_QUANTITY',
          message: 'Stock-in quantity must be a positive integer.',
          details: { quantity: dto.quantity },
        });
      }
      delta = dto.quantity;
    } else if (dto.type === 'manual_out') {
      if (dto.quantity <= 0) {
        throw new BadRequestException({
          code: 'INVALID_QUANTITY',
          message: 'Stock-out quantity must be a positive integer.',
          details: { quantity: dto.quantity },
        });
      }
      delta = -dto.quantity;
    } else {
      if (dto.quantity === 0) {
        throw new BadRequestException({
          code: 'INVALID_QUANTITY',
          message: 'Adjustment quantity cannot be zero.',
          details: null,
        });
      }
      delta = dto.quantity;
    }

    const result = await this.dbService.db.transaction(async (tx) =>
      this.applyMovementInTx(tx, {
        productId: dto.productId,
        type: dto.type,
        delta,
        unitCost: dto.unitCost,
        reason: dto.reason.trim(),
        userId: actor.id,
        ip,
        referenceType: 'manual',
        referenceId: null,
      }),
    );

    if (!canViewCost(actor.role)) {
      const { averageCost: _hidden, ...productWithoutCost } = result.product;
      return {
        movement: result.movement,
        product: productWithoutCost,
      };
    }

    return result;
  }

  /**
   * Applies multiple stock movements in ascending `productId` order inside an
   * existing transaction to guarantee deadlock-free multi-line order updates.
   */
  async applyBatchMovementsInTx(
    tx: StockTransactionExecutor,
    inputs: ApplyStockMovementInput[],
  ): Promise<AppliedStockMovementResult[]> {
    const ordered = [...inputs].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );
    const results: AppliedStockMovementResult[] = [];
    for (const input of ordered) {
      results.push(await this.applyMovementInTx(tx, input));
    }
    return results;
  }

  /**
   * Core transactional stock mutation primitive used by manual movements,
   * purchase order receiving (Phase 5), and sales order confirm/cancel (Phase 6).
   */
  async applyMovementInTx(
    tx: StockTransactionExecutor,
    input: ApplyStockMovementInput,
  ): Promise<AppliedStockMovementResult> {
    if (!Number.isInteger(input.delta) || input.delta === 0) {
      throw new BadRequestException({
        code: 'INVALID_QUANTITY',
        message: 'Stock change quantity must be a non-zero integer.',
        details: { delta: input.delta },
      });
    }

    const now = new Date();
    let updatedProduct: {
      id: string;
      sku: string;
      name: string;
      quantityOnHand: number;
      averageCost: string;
    };
    let quantityBefore: number;
    let averageCostBefore: string;

    if (input.delta < 0) {
      const removeQty = -input.delta;
      const whereConditions: SQL[] = [
        eq(products.id, input.productId),
        gte(products.quantityOnHand, removeQty),
      ];
      if (!input.allowArchived) {
        whereConditions.push(isNull(products.archivedAt));
      }

      // Conditional atomic UPDATE prevents stock from ever dropping below zero under concurrency.
      const updatedRows = await tx
        .update(products)
        .set({
          quantityOnHand: sql`${products.quantityOnHand} - ${removeQty}`,
          updatedAt: now,
        })
        .where(and(...whereConditions))
        .returning({
          id: products.id,
          sku: products.sku,
          name: products.name,
          quantityOnHand: products.quantityOnHand,
          averageCost: products.averageCost,
        });

      if (updatedRows.length === 0) {
        const [existing] = await tx
          .select({
            id: products.id,
            quantityOnHand: products.quantityOnHand,
            archivedAt: products.archivedAt,
          })
          .from(products)
          .where(eq(products.id, input.productId))
          .limit(1);

        if (!existing) {
          throw new NotFoundException({
            code: 'PRODUCT_NOT_FOUND',
            message: 'Product not found.',
            details: { productId: input.productId },
          });
        }

        if (!input.allowArchived && existing.archivedAt) {
          throw new ConflictException({
            code: 'PRODUCT_ARCHIVED',
            message: 'Cannot modify stock of an archived product.',
            details: { productId: input.productId },
          });
        }

        throw new ConflictException({
          code: 'INSUFFICIENT_STOCK',
          message: `Insufficient stock. Requested ${removeQty}, available ${existing.quantityOnHand}.`,
          details: {
            productId: input.productId,
            requested: removeQty,
            available: existing.quantityOnHand,
          },
        });
      }

      updatedProduct = updatedRows[0];
      quantityBefore = updatedProduct.quantityOnHand + removeQty;
      averageCostBefore = updatedProduct.averageCost;
    } else {
      // Lock product row FOR UPDATE so concurrent stock-ins serialize weighted average cost & balance.
      const [locked] = await tx
        .select({
          id: products.id,
          sku: products.sku,
          name: products.name,
          quantityOnHand: products.quantityOnHand,
          averageCost: products.averageCost,
          archivedAt: products.archivedAt,
        })
        .from(products)
        .where(eq(products.id, input.productId))
        .for('update')
        .limit(1);

      if (!locked) {
        throw new NotFoundException({
          code: 'PRODUCT_NOT_FOUND',
          message: 'Product not found.',
          details: { productId: input.productId },
        });
      }

      if (!input.allowArchived && locked.archivedAt) {
        throw new ConflictException({
          code: 'PRODUCT_ARCHIVED',
          message: 'Cannot modify stock of an archived product.',
          details: { productId: input.productId },
        });
      }

      quantityBefore = locked.quantityOnHand;
      averageCostBefore = locked.averageCost;

      const nextAverageCost =
        input.unitCost !== undefined && input.unitCost !== null
          ? calculateWeightedAverageCost(
              locked.quantityOnHand,
              locked.averageCost,
              input.delta,
              input.unitCost,
            )
          : locked.averageCost;

      const [updated] = await tx
        .update(products)
        .set({
          quantityOnHand: sql`${products.quantityOnHand} + ${input.delta}`,
          averageCost: nextAverageCost,
          updatedAt: now,
        })
        .where(eq(products.id, input.productId))
        .returning({
          id: products.id,
          sku: products.sku,
          name: products.name,
          quantityOnHand: products.quantityOnHand,
          averageCost: products.averageCost,
        });

      updatedProduct = updated;
    }

    const [movement] = await tx
      .insert(stockMovements)
      .values({
        productId: input.productId,
        type: input.type,
        quantity: input.delta,
        quantityAfter: updatedProduct.quantityOnHand,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        reason: input.reason,
        userId: input.userId,
      })
      .returning({
        id: stockMovements.id,
        productId: stockMovements.productId,
        type: stockMovements.type,
        quantity: stockMovements.quantity,
        quantityAfter: stockMovements.quantityAfter,
        referenceType: stockMovements.referenceType,
        referenceId: stockMovements.referenceId,
        reason: stockMovements.reason,
        userId: stockMovements.userId,
        createdAt: stockMovements.createdAt,
      });

    await this.auditService.log(
      {
        userId: input.userId,
        action: `stock.${input.type}`,
        entityType: 'product',
        entityId: input.productId,
        before: {
          quantityOnHand: quantityBefore,
          averageCost: averageCostBefore,
        },
        after: {
          quantityOnHand: updatedProduct.quantityOnHand,
          averageCost: updatedProduct.averageCost,
          movementId: movement.id,
          type: movement.type,
          delta: movement.quantity,
          reason: movement.reason,
          ...(input.unitCost !== undefined && input.unitCost !== null
            ? { unitCost: input.unitCost.toFixed(4) }
            : {}),
        },
        ip: input.ip ?? null,
      },
      tx,
    );

    return {
      movement,
      product: updatedProduct,
    };
  }
}
