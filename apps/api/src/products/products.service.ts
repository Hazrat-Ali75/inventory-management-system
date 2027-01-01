import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import type { AppConfig } from '../common/config/env.config';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { DbService } from '../db/db.service';
import {
  categories,
  products,
  productSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  stockMovements,
  suppliers,
  users,
  type StockMovementType,
  type UserRole,
} from '../db/schema';
import type { CreateProductDto } from './dto/create-product.dto';
import type {
  ProductSortOption,
  QueryProductsDto,
} from './dto/query-products.dto';
import type { UpdateProductDto } from './dto/update-product.dto';
import {
  resolveUploadDirectory,
  SAFE_UPLOAD_FILENAME_REGEX,
  validateProductImage,
  type UploadedImageFile,
} from './product-image.util';

export interface ProductRecordBase {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  sellingPrice: string;
  quantityOnHand: number;
  minStockLevel: number;
  imageUrl: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductWithCost extends ProductRecordBase {
  averageCost: string;
}

export type ProductResponse = ProductRecordBase | ProductWithCost;

export interface ProductSupplierLinkResponse {
  supplierId: string;
  supplierName: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  lastUnitCost?: string | null;
}

export interface ProductMovementSummary {
  id: string;
  type: StockMovementType;
  quantity: number;
  quantityAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string;
  userId: string;
  userName: string | null;
  createdAt: Date;
}

export type ProductDetailResponse = ProductResponse & {
  suppliers: ProductSupplierLinkResponse[];
  recentMovements: ProductMovementSummary[];
};

const OPEN_PO_STATUSES = ['draft', 'ordered', 'partly_received'] as const;

export function canViewCost(role: UserRole): boolean {
  return role === 'admin' || role === 'manager';
}

export function serializeProductForRole(
  row: ProductWithCost,
  role: UserRole,
): ProductResponse {
  if (canViewCost(role)) {
    return row;
  }

  const { averageCost: _hidden, ...withoutCost } = row;
  return withoutCost;
}

function formatMoney(value: number, scale: number): string {
  return value.toFixed(scale);
}

@Injectable()
export class ProductsService {
  private readonly uploadDir: string;

  constructor(
    private readonly dbService: DbService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService<AppConfig, true>,
  ) {
    this.uploadDir = resolveUploadDirectory(
      this.configService.get('uploadDir', { infer: true }),
    );
  }

  async findAll(
    query: QueryProductsDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<ProductResponse>> {
    const conditions: SQL[] = [];

    if (!query.includeArchived) {
      conditions.push(isNull(products.archivedAt));
    }

    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      const searchCond = or(
        ilike(products.name, pattern),
        ilike(products.sku, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    if (query.categoryId) {
      conditions.push(eq(products.categoryId, query.categoryId));
    }

    if (query.supplierId) {
      conditions.push(
        exists(
          this.dbService.db
            .select({ one: sql`1` })
            .from(productSuppliers)
            .where(
              and(
                eq(productSuppliers.productId, products.id),
                eq(productSuppliers.supplierId, query.supplierId),
              ),
            ),
        ),
      );
    }

    if (query.stockStatus === 'out') {
      conditions.push(eq(products.quantityOnHand, 0));
    } else if (query.stockStatus === 'low') {
      conditions.push(lte(products.quantityOnHand, products.minStockLevel));
    } else if (query.stockStatus === 'in') {
      conditions.push(gt(products.quantityOnHand, products.minStockLevel));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;
    const orderBy = this.resolveSort(query.sort);

    const [totalRow] = await this.dbService.db
      .select({ total: count() })
      .from(products)
      .where(whereClause);

    const rows = await this.dbService.db
      .select({
        id: products.id,
        sku: products.sku,
        name: products.name,
        categoryId: products.categoryId,
        categoryName: categories.name,
        unit: products.unit,
        averageCost: products.averageCost,
        sellingPrice: products.sellingPrice,
        quantityOnHand: products.quantityOnHand,
        minStockLevel: products.minStockLevel,
        imageUrl: products.imageUrl,
        archivedAt: products.archivedAt,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(whereClause)
      .orderBy(...orderBy)
      .limit(query.limit)
      .offset(offset);

    return {
      data: rows.map((row) => serializeProductForRole(row, actor.role)),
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
  ): Promise<ProductDetailResponse> {
    const [product] = await this.dbService.db
      .select({
        id: products.id,
        sku: products.sku,
        name: products.name,
        categoryId: products.categoryId,
        categoryName: categories.name,
        unit: products.unit,
        averageCost: products.averageCost,
        sellingPrice: products.sellingPrice,
        quantityOnHand: products.quantityOnHand,
        minStockLevel: products.minStockLevel,
        imageUrl: products.imageUrl,
        archivedAt: products.archivedAt,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.id, id))
      .limit(1);

    if (!product) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
        details: { id },
      });
    }

    const linkedSuppliers = await this.dbService.db
      .select({
        supplierId: suppliers.id,
        supplierName: suppliers.name,
        contactPerson: suppliers.contactPerson,
        phone: suppliers.phone,
        email: suppliers.email,
        lastUnitCost: productSuppliers.lastUnitCost,
      })
      .from(productSuppliers)
      .innerJoin(suppliers, eq(productSuppliers.supplierId, suppliers.id))
      .where(eq(productSuppliers.productId, id))
      .orderBy(asc(suppliers.name));

    const movements = await this.dbService.db
      .select({
        id: stockMovements.id,
        type: stockMovements.type,
        quantity: stockMovements.quantity,
        quantityAfter: stockMovements.quantityAfter,
        referenceType: stockMovements.referenceType,
        referenceId: stockMovements.referenceId,
        reason: stockMovements.reason,
        userId: stockMovements.userId,
        userName: users.name,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .leftJoin(users, eq(stockMovements.userId, users.id))
      .where(eq(stockMovements.productId, id))
      .orderBy(desc(stockMovements.createdAt))
      .limit(25);

    const includeCost = canViewCost(actor.role);
    const serializedProduct = serializeProductForRole(product, actor.role);

    const serializedSuppliers: ProductSupplierLinkResponse[] =
      linkedSuppliers.map((sup) =>
        includeCost
          ? sup
          : {
              supplierId: sup.supplierId,
              supplierName: sup.supplierName,
              contactPerson: sup.contactPerson,
              phone: sup.phone,
              email: sup.email,
            },
      );

    return {
      ...serializedProduct,
      suppliers: serializedSuppliers,
      recentMovements: movements,
    };
  }

  async create(
    dto: CreateProductDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<ProductWithCost> {
    const sku = dto.sku.trim();
    const name = dto.name.trim();
    const unit = dto.unit.trim();

    const [category] = await this.dbService.db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.id, dto.categoryId))
      .limit(1);

    if (!category) {
      throw new NotFoundException({
        code: 'CATEGORY_NOT_FOUND',
        message: 'Selected category does not exist.',
        details: { categoryId: dto.categoryId },
      });
    }

    const existingSku = await this.dbService.db
      .select({ id: products.id })
      .from(products)
      .where(sql`lower(${products.sku}) = ${sku.toLowerCase()}`)
      .limit(1);

    if (existingSku.length > 0) {
      throw new ConflictException({
        code: 'DUPLICATE_SKU',
        message: 'A product with this SKU already exists.',
        details: { sku },
      });
    }

    const averageCost = formatMoney(dto.averageCost ?? 0, 4);
    const sellingPrice = formatMoney(dto.sellingPrice, 2);
    const minStockLevel = dto.minStockLevel ?? 0;

    return this.dbService.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(products)
        .values({
          sku,
          name,
          categoryId: category.id,
          unit,
          averageCost,
          sellingPrice,
          quantityOnHand: 0,
          minStockLevel,
        })
        .returning();

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'product.created',
          entityType: 'product',
          entityId: created.id,
          before: null,
          after: {
            sku: created.sku,
            name: created.name,
            categoryId: created.categoryId,
            unit: created.unit,
            averageCost: created.averageCost,
            sellingPrice: created.sellingPrice,
            minStockLevel: created.minStockLevel,
            quantityOnHand: created.quantityOnHand,
          },
          ip,
        },
        tx,
      );

      return {
        ...created,
        categoryName: category.name,
      };
    });
  }

  async update(
    id: string,
    dto: UpdateProductDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<ProductWithCost> {
    if (
      dto.sku === undefined &&
      dto.name === undefined &&
      dto.categoryId === undefined &&
      dto.unit === undefined &&
      dto.averageCost === undefined &&
      dto.sellingPrice === undefined &&
      dto.minStockLevel === undefined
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
        .from(products)
        .where(eq(products.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException({
          code: 'PRODUCT_NOT_FOUND',
          message: 'Product not found.',
          details: { id },
        });
      }

      const targetCategoryId = dto.categoryId ?? existing.categoryId;
      const [category] = await tx
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(eq(categories.id, targetCategoryId))
        .limit(1);

      if (!category) {
        throw new NotFoundException({
          code: 'CATEGORY_NOT_FOUND',
          message: 'Selected category does not exist.',
          details: { categoryId: targetCategoryId },
        });
      }
      const categoryName = category.name;

      if (dto.sku !== undefined) {
        const nextSku = dto.sku.trim();
        const duplicateSku = await tx
          .select({ id: products.id })
          .from(products)
          .where(sql`lower(${products.sku}) = ${nextSku.toLowerCase()}`)
          .limit(1);

        if (duplicateSku.length > 0 && duplicateSku[0].id !== id) {
          throw new ConflictException({
            code: 'DUPLICATE_SKU',
            message: 'A product with this SKU already exists.',
            details: { sku: nextSku },
          });
        }
      }

      const updateFields: Partial<typeof products.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (dto.sku !== undefined) updateFields.sku = dto.sku.trim();
      if (dto.name !== undefined) updateFields.name = dto.name.trim();
      if (dto.categoryId !== undefined) updateFields.categoryId = dto.categoryId;
      if (dto.unit !== undefined) updateFields.unit = dto.unit.trim();
      if (dto.averageCost !== undefined) {
        updateFields.averageCost = formatMoney(dto.averageCost, 4);
      }
      if (dto.sellingPrice !== undefined) {
        updateFields.sellingPrice = formatMoney(dto.sellingPrice, 2);
      }
      if (dto.minStockLevel !== undefined) {
        updateFields.minStockLevel = dto.minStockLevel;
      }

      const [updated] = await tx
        .update(products)
        .set(updateFields)
        .where(eq(products.id, id))
        .returning();

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'product.updated',
          entityType: 'product',
          entityId: updated.id,
          before: {
            sku: existing.sku,
            name: existing.name,
            categoryId: existing.categoryId,
            unit: existing.unit,
            averageCost: existing.averageCost,
            sellingPrice: existing.sellingPrice,
            minStockLevel: existing.minStockLevel,
          },
          after: {
            sku: updated.sku,
            name: updated.name,
            categoryId: updated.categoryId,
            unit: updated.unit,
            averageCost: updated.averageCost,
            sellingPrice: updated.sellingPrice,
            minStockLevel: updated.minStockLevel,
          },
          ip,
        },
        tx,
      );

      return {
        ...updated,
        categoryName,
      };
    });
  }

  async uploadImage(
    id: string,
    file: UploadedImageFile | undefined,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<ProductWithCost> {
    const format = validateProductImage(file);

    const [existing] = await this.dbService.db
      .select({
        id: products.id,
        imageUrl: products.imageUrl,
        categoryId: products.categoryId,
        categoryName: categories.name,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
        details: { id },
      });
    }

    await mkdir(this.uploadDir, { recursive: true });
    const filename = `${id}-${randomUUID()}.${format.ext}`;
    const targetPath = join(this.uploadDir, filename);
    await writeFile(targetPath, file!.buffer);

    const imageUrl = `/api/v1/uploads/${filename}`;

    const updated = await this.dbService.db.transaction(async (tx) => {
      const [row] = await tx
        .update(products)
        .set({ imageUrl, updatedAt: new Date() })
        .where(eq(products.id, id))
        .returning();

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'product.image_updated',
          entityType: 'product',
          entityId: id,
          before: { imageUrl: existing.imageUrl },
          after: { imageUrl },
          ip,
        },
        tx,
      );

      return row;
    });

    if (existing.imageUrl?.startsWith('/api/v1/uploads/')) {
      const oldFilename = basename(existing.imageUrl);
      if (SAFE_UPLOAD_FILENAME_REGEX.test(oldFilename)) {
        await unlink(join(this.uploadDir, oldFilename)).catch(() => undefined);
      }
    }

    return {
      ...updated,
      categoryName: existing.categoryName,
    };
  }

  async archive(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<ProductWithCost> {
    return this.dbService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: products.id,
          sku: products.sku,
          name: products.name,
          categoryId: products.categoryId,
          categoryName: categories.name,
          unit: products.unit,
          averageCost: products.averageCost,
          sellingPrice: products.sellingPrice,
          quantityOnHand: products.quantityOnHand,
          minStockLevel: products.minStockLevel,
          imageUrl: products.imageUrl,
          archivedAt: products.archivedAt,
          createdAt: products.createdAt,
          updatedAt: products.updatedAt,
        })
        .from(products)
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .where(eq(products.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException({
          code: 'PRODUCT_NOT_FOUND',
          message: 'Product not found.',
          details: { id },
        });
      }

      if (existing.archivedAt) {
        return existing;
      }

      const openPo = await tx
        .select({ purchaseOrderId: purchaseOrderItems.purchaseOrderId })
        .from(purchaseOrderItems)
        .innerJoin(
          purchaseOrders,
          eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id),
        )
        .where(
          and(
            eq(purchaseOrderItems.productId, id),
            inArray(purchaseOrders.status, [...OPEN_PO_STATUSES]),
          ),
        )
        .limit(1);

      if (openPo.length > 0) {
        throw new ConflictException({
          code: 'PRODUCT_ON_OPEN_PURCHASE_ORDER',
          message:
            'Cannot archive a product that is on an open purchase order.',
          details: { purchaseOrderId: openPo[0].purchaseOrderId },
        });
      }

      const now = new Date();
      const [updated] = await tx
        .update(products)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(products.id, id))
        .returning();

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'product.archived',
          entityType: 'product',
          entityId: id,
          before: { archivedAt: null },
          after: { archivedAt: now.toISOString() },
          ip,
        },
        tx,
      );

      return {
        ...updated,
        categoryName: existing.categoryName,
      };
    });
  }

  private resolveSort(sort?: ProductSortOption) {
    switch (sort) {
      case 'name':
        return [asc(products.name), asc(products.id)];
      case '-name':
        return [desc(products.name), asc(products.id)];
      case 'sku':
        return [asc(products.sku), asc(products.id)];
      case '-sku':
        return [desc(products.sku), asc(products.id)];
      case 'price':
        return [asc(products.sellingPrice), asc(products.id)];
      case '-price':
        return [desc(products.sellingPrice), asc(products.id)];
      case 'quantity':
        return [asc(products.quantityOnHand), asc(products.id)];
      case '-quantity':
        return [desc(products.quantityOnHand), asc(products.id)];
      case 'createdAt':
        return [asc(products.createdAt), asc(products.id)];
      case '-createdAt':
      default:
        return [desc(products.createdAt), asc(products.id)];
    }
  }
}
