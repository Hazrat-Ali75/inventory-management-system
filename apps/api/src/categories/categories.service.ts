import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { asc, count, eq, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import { DbService } from '../db/db.service';
import { categories, products } from '../db/schema';
import type { CreateCategoryDto } from './dto/create-category.dto';
import type { UpdateCategoryDto } from './dto/update-category.dto';

export interface CategoryRecord {
  id: string;
  name: string;
  productCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly dbService: DbService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(): Promise<{ data: CategoryRecord[] }> {
    const rows = await this.dbService.db
      .select({
        id: categories.id,
        name: categories.name,
        productCount: sql<number>`count(${products.id})::int`,
        createdAt: categories.createdAt,
        updatedAt: categories.updatedAt,
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(asc(categories.name));

    return {
      data: rows.map((row) => ({
        ...row,
        productCount: Number(row.productCount ?? 0),
      })),
    };
  }

  async create(
    dto: CreateCategoryDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<CategoryRecord> {
    const trimmed = dto.name.trim();

    const duplicate = await this.dbService.db
      .select({ id: categories.id })
      .from(categories)
      .where(sql`lower(${categories.name}) = ${trimmed.toLowerCase()}`)
      .limit(1);

    if (duplicate.length > 0) {
      throw new ConflictException({
        code: 'DUPLICATE_CATEGORY',
        message: 'A category with this name already exists.',
        details: { name: trimmed },
      });
    }

    return this.dbService.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(categories)
        .values({ name: trimmed })
        .returning({
          id: categories.id,
          name: categories.name,
          createdAt: categories.createdAt,
          updatedAt: categories.updatedAt,
        });

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'category.created',
          entityType: 'category',
          entityId: created.id,
          before: null,
          after: { id: created.id, name: created.name },
          ip,
        },
        tx,
      );

      return created;
    });
  }

  async update(
    id: string,
    dto: UpdateCategoryDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<CategoryRecord> {
    const trimmed = dto.name.trim();

    return this.dbService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: categories.id,
          name: categories.name,
          createdAt: categories.createdAt,
          updatedAt: categories.updatedAt,
        })
        .from(categories)
        .where(eq(categories.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException({
          code: 'CATEGORY_NOT_FOUND',
          message: 'Category not found.',
          details: { id },
        });
      }

      const duplicate = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(sql`lower(${categories.name}) = ${trimmed.toLowerCase()}`)
        .limit(1);

      if (duplicate.length > 0 && duplicate[0].id !== id) {
        throw new ConflictException({
          code: 'DUPLICATE_CATEGORY',
          message: 'A category with this name already exists.',
          details: { name: trimmed },
        });
      }

      const [updated] = await tx
        .update(categories)
        .set({ name: trimmed, updatedAt: new Date() })
        .where(eq(categories.id, id))
        .returning({
          id: categories.id,
          name: categories.name,
          createdAt: categories.createdAt,
          updatedAt: categories.updatedAt,
        });

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'category.updated',
          entityType: 'category',
          entityId: updated.id,
          before: { name: existing.name },
          after: { name: updated.name },
          ip,
        },
        tx,
      );

      return updated;
    });
  }

  async remove(
    id: string,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<{ success: true }> {
    return this.dbService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: categories.id,
          name: categories.name,
        })
        .from(categories)
        .where(eq(categories.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException({
          code: 'CATEGORY_NOT_FOUND',
          message: 'Category not found.',
          details: { id },
        });
      }

      const [usage] = await tx
        .select({ productCount: count() })
        .from(products)
        .where(eq(products.categoryId, id));

      const productCount = Number(usage?.productCount ?? 0);
      if (productCount > 0) {
        throw new ConflictException({
          code: 'CATEGORY_IN_USE',
          message:
            productCount === 1
              ? 'Cannot delete a category assigned to 1 product. Reassign that product to another category first.'
              : `Cannot delete a category assigned to ${productCount} products. Reassign those products to another category first.`,
          details: { id, productCount },
        });
      }

      try {
        await tx.delete(categories).where(eq(categories.id, id));
      } catch (err) {
        const pgCode =
          (err as { code?: string; cause?: { code?: string } })?.code ??
          (err as { cause?: { code?: string } })?.cause?.code;
        if (pgCode === '23503') {
          throw new ConflictException({
            code: 'CATEGORY_IN_USE',
            message:
              'Cannot delete a category that still has products assigned to it. Reassign those products to another category first.',
            details: { id },
          });
        }
        throw err;
      }

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'category.deleted',
          entityType: 'category',
          entityId: existing.id,
          before: { id: existing.id, name: existing.name },
          after: null,
          ip,
        },
        tx,
      );

      return { success: true };
    });
  }
}
