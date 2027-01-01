import {
  BadRequestException,
  ConflictException,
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
  isNull,
  or,
  type SQL,
} from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { DbService } from '../db/db.service';
import {
  products,
  productSuppliers,
  purchaseOrders,
  suppliers,
  type PurchaseOrderStatus,
} from '../db/schema';
import type { CreateSupplierDto } from './dto/create-supplier.dto';
import type { LinkSupplierProductDto } from './dto/link-supplier-product.dto';
import type { QuerySuppliersDto } from './dto/query-suppliers.dto';
import type { UpdateSupplierDto } from './dto/update-supplier.dto';

export interface SupplierRecord {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SuppliedProductItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantityOnHand: number;
  sellingPrice: string;
  lastUnitCost: string | null;
  archivedAt: Date | null;
}

export interface SupplierPurchaseOrderSummary {
  id: string;
  number: string;
  status: PurchaseOrderStatus;
  orderedAt: Date | null;
  createdAt: Date;
}

export interface SupplierDetailResponse extends SupplierRecord {
  products: SuppliedProductItem[];
  purchaseOrders: SupplierPurchaseOrderSummary[];
}

@Injectable()
export class SuppliersService {
  constructor(
    private readonly dbService: DbService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(
    query: QuerySuppliersDto,
  ): Promise<PaginatedResponse<SupplierRecord>> {
    const conditions: SQL[] = [];

    if (!query.includeArchived) {
      conditions.push(isNull(suppliers.archivedAt));
    }

    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      const searchCond = or(
        ilike(suppliers.name, pattern),
        ilike(suppliers.contactPerson, pattern),
        ilike(suppliers.phone, pattern),
        ilike(suppliers.email, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;

    const [totalRow] = await this.dbService.db
      .select({ total: count() })
      .from(suppliers)
      .where(whereClause);

    const rows = await this.dbService.db
      .select()
      .from(suppliers)
      .where(whereClause)
      .orderBy(asc(suppliers.name), asc(suppliers.id))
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

  async findOne(id: string): Promise<SupplierDetailResponse> {
    const [supplier] = await this.dbService.db
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, id))
      .limit(1);

    if (!supplier) {
      throw new NotFoundException({
        code: 'SUPPLIER_NOT_FOUND',
        message: 'Supplier not found.',
        details: { id },
      });
    }

    const suppliedProducts = await this.dbService.db
      .select({
        productId: products.id,
        sku: products.sku,
        name: products.name,
        unit: products.unit,
        quantityOnHand: products.quantityOnHand,
        sellingPrice: products.sellingPrice,
        lastUnitCost: productSuppliers.lastUnitCost,
        archivedAt: products.archivedAt,
      })
      .from(productSuppliers)
      .innerJoin(products, eq(productSuppliers.productId, products.id))
      .where(eq(productSuppliers.supplierId, id))
      .orderBy(asc(products.name));

    const orders = await this.dbService.db
      .select({
        id: purchaseOrders.id,
        number: purchaseOrders.number,
        status: purchaseOrders.status,
        orderedAt: purchaseOrders.orderedAt,
        createdAt: purchaseOrders.createdAt,
      })
      .from(purchaseOrders)
      .where(eq(purchaseOrders.supplierId, id))
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(50);

    return {
      ...supplier,
      products: suppliedProducts,
      purchaseOrders: orders,
    };
  }

  async create(
    dto: CreateSupplierDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SupplierRecord> {
    return this.dbService.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(suppliers)
        .values({
          name: dto.name.trim(),
          contactPerson: dto.contactPerson ?? null,
          phone: dto.phone ?? null,
          email: dto.email ?? null,
          address: dto.address ?? null,
        })
        .returning();

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'supplier.created',
          entityType: 'supplier',
          entityId: created.id,
          before: null,
          after: {
            name: created.name,
            contactPerson: created.contactPerson,
            phone: created.phone,
            email: created.email,
            address: created.address,
          },
          ip,
        },
        tx,
      );

      return created;
    });
  }

  async update(
    id: string,
    dto: UpdateSupplierDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SupplierRecord> {
    if (
      dto.name === undefined &&
      dto.contactPerson === undefined &&
      dto.phone === undefined &&
      dto.email === undefined &&
      dto.address === undefined
    ) {
      throw new BadRequestException({
        code: 'NO_CHANGES',
        message: 'At least one updatable field must be provided.',
        details: null,
      });
    }

    return this.dbService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException({
          code: 'SUPPLIER_NOT_FOUND',
          message: 'Supplier not found.',
          details: { id },
        });
      }

      const updateFields: Partial<typeof suppliers.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (dto.name !== undefined) updateFields.name = dto.name.trim();
      if (dto.contactPerson !== undefined) {
        updateFields.contactPerson = dto.contactPerson;
      }
      if (dto.phone !== undefined) updateFields.phone = dto.phone;
      if (dto.email !== undefined) updateFields.email = dto.email;
      if (dto.address !== undefined) updateFields.address = dto.address;

      const [updated] = await tx
        .update(suppliers)
        .set(updateFields)
        .where(eq(suppliers.id, id))
        .returning();

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'supplier.updated',
          entityType: 'supplier',
          entityId: updated.id,
          before: {
            name: existing.name,
            contactPerson: existing.contactPerson,
            phone: existing.phone,
            email: existing.email,
            address: existing.address,
          },
          after: {
            name: updated.name,
            contactPerson: updated.contactPerson,
            phone: updated.phone,
            email: updated.email,
            address: updated.address,
          },
          ip,
        },
        tx,
      );

      return updated;
    });
  }

  async linkProduct(
    supplierId: string,
    productId: string,
    dto: LinkSupplierProductDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<{
    supplierId: string;
    productId: string;
    lastUnitCost: string | null;
  }> {
    return this.dbService.db.transaction(async (tx) => {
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
          message: 'Cannot link products to an archived supplier.',
          details: { supplierId },
        });
      }

      const [product] = await tx
        .select({ id: products.id, archivedAt: products.archivedAt })
        .from(products)
        .where(eq(products.id, productId))
        .limit(1);

      if (!product) {
        throw new NotFoundException({
          code: 'PRODUCT_NOT_FOUND',
          message: 'Product not found.',
          details: { productId },
        });
      }

      const [existingLink] = await tx
        .select({
          id: productSuppliers.id,
          lastUnitCost: productSuppliers.lastUnitCost,
        })
        .from(productSuppliers)
        .where(
          and(
            eq(productSuppliers.supplierId, supplierId),
            eq(productSuppliers.productId, productId),
          ),
        )
        .limit(1);

      const formattedCost =
        dto.lastUnitCost === undefined
          ? (existingLink?.lastUnitCost ?? null)
          : dto.lastUnitCost === null
            ? null
            : dto.lastUnitCost.toFixed(4);

      const now = new Date();
      const [saved] = await tx
        .insert(productSuppliers)
        .values({
          supplierId,
          productId,
          lastUnitCost: formattedCost,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [productSuppliers.productId, productSuppliers.supplierId],
          set: {
            lastUnitCost: formattedCost,
            updatedAt: now,
          },
        })
        .returning({
          supplierId: productSuppliers.supplierId,
          productId: productSuppliers.productId,
          lastUnitCost: productSuppliers.lastUnitCost,
        });

      await this.auditService.log(
        {
          userId: actor.id,
          action: existingLink
            ? 'supplier.product_updated'
            : 'supplier.product_linked',
          entityType: 'supplier',
          entityId: supplierId,
          before: existingLink
            ? { productId, lastUnitCost: existingLink.lastUnitCost }
            : null,
          after: { productId, lastUnitCost: saved.lastUnitCost },
          ip,
        },
        tx,
      );

      return saved;
    });
  }

  async unlinkProduct(
    supplierId: string,
    productId: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<{ success: true }> {
    return this.dbService.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(productSuppliers)
        .where(
          and(
            eq(productSuppliers.supplierId, supplierId),
            eq(productSuppliers.productId, productId),
          ),
        )
        .returning({
          id: productSuppliers.id,
          lastUnitCost: productSuppliers.lastUnitCost,
        });

      if (!deleted) {
        throw new NotFoundException({
          code: 'SUPPLIER_PRODUCT_LINK_NOT_FOUND',
          message: 'Product is not linked to this supplier.',
          details: { supplierId, productId },
        });
      }

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'supplier.product_unlinked',
          entityType: 'supplier',
          entityId: supplierId,
          before: { productId, lastUnitCost: deleted.lastUnitCost },
          after: null,
          ip,
        },
        tx,
      );

      return { success: true };
    });
  }

  async archive(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SupplierRecord> {
    return this.dbService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException({
          code: 'SUPPLIER_NOT_FOUND',
          message: 'Supplier not found.',
          details: { id },
        });
      }

      if (existing.archivedAt) {
        return existing;
      }

      const now = new Date();
      const [updated] = await tx
        .update(suppliers)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(suppliers.id, id))
        .returning();

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'supplier.archived',
          entityType: 'supplier',
          entityId: id,
          before: { archivedAt: null },
          after: { archivedAt: now.toISOString() },
          ip,
        },
        tx,
      );

      return updated;
    });
  }
}
