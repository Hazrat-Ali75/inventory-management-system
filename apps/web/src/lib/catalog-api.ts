import { apiFetch } from './api-client';
import type {
  Category,
  PaginatedResponse,
  Product,
  ProductDetail,
  ProductSortOption,
  ProductStockStatus,
  Supplier,
  SupplierDetail,
} from './types';

export interface ListProductsParams {
  page?: number;
  limit?: number;
  q?: string;
  categoryId?: string;
  supplierId?: string;
  stockStatus?: ProductStockStatus | '';
  includeArchived?: boolean;
  sort?: ProductSortOption;
}

export interface CreateProductPayload {
  sku: string;
  name: string;
  categoryId: string;
  unit: string;
  averageCost?: number;
  sellingPrice: number;
  minStockLevel?: number;
}

export interface UpdateProductPayload {
  sku?: string;
  name?: string;
  categoryId?: string;
  unit?: string;
  averageCost?: number;
  sellingPrice?: number;
  minStockLevel?: number;
}

export interface ListSuppliersParams {
  page?: number;
  limit?: number;
  q?: string;
  includeArchived?: boolean;
}

export interface CreateSupplierPayload {
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
}

export interface UpdateSupplierPayload {
  name?: string;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

export const categoriesApi = {
  list(): Promise<{ data: Category[] }> {
    return apiFetch<{ data: Category[] }>('/categories', { method: 'GET' });
  },

  create(name: string): Promise<Category> {
    return apiFetch<Category>('/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  update(id: string, name: string): Promise<Category> {
    return apiFetch<Category>(`/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  },

  remove(id: string): Promise<{ success: true }> {
    return apiFetch<{ success: true }>(`/categories/${id}`, {
      method: 'DELETE',
    });
  },
};

export const productsApi = {
  list(params: ListProductsParams = {}): Promise<PaginatedResponse<Product>> {
    const search = new URLSearchParams();
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.categoryId) search.set('categoryId', params.categoryId);
    if (params.supplierId) search.set('supplierId', params.supplierId);
    if (params.stockStatus) search.set('stockStatus', params.stockStatus);
    if (params.includeArchived) search.set('includeArchived', 'true');
    if (params.sort) search.set('sort', params.sort);

    const qs = search.toString();
    return apiFetch<PaginatedResponse<Product>>(
      qs ? `/products?${qs}` : '/products',
      { method: 'GET' },
    );
  },

  get(id: string): Promise<ProductDetail> {
    return apiFetch<ProductDetail>(`/products/${id}`, { method: 'GET' });
  },

  create(payload: CreateProductPayload): Promise<Product> {
    return apiFetch<Product>('/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(id: string, payload: UpdateProductPayload): Promise<Product> {
    return apiFetch<Product>(`/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  uploadImage(id: string, file: File): Promise<Product> {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch<Product>(`/products/${id}/image`, {
      method: 'POST',
      body: formData,
    });
  },

  archive(id: string): Promise<Product> {
    return apiFetch<Product>(`/products/${id}/archive`, {
      method: 'POST',
    });
  },
};

export const suppliersApi = {
  list(params: ListSuppliersParams = {}): Promise<PaginatedResponse<Supplier>> {
    const search = new URLSearchParams();
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.includeArchived) search.set('includeArchived', 'true');

    const qs = search.toString();
    return apiFetch<PaginatedResponse<Supplier>>(
      qs ? `/suppliers?${qs}` : '/suppliers',
      { method: 'GET' },
    );
  },

  get(id: string): Promise<SupplierDetail> {
    return apiFetch<SupplierDetail>(`/suppliers/${id}`, { method: 'GET' });
  },

  create(payload: CreateSupplierPayload): Promise<Supplier> {
    return apiFetch<Supplier>('/suppliers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(id: string, payload: UpdateSupplierPayload): Promise<Supplier> {
    return apiFetch<Supplier>(`/suppliers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  linkProduct(
    supplierId: string,
    productId: string,
    lastUnitCost?: number | null,
  ): Promise<{
    supplierId: string;
    productId: string;
    lastUnitCost: string | null;
  }> {
    return apiFetch(`/suppliers/${supplierId}/products/${productId}`, {
      method: 'PUT',
      body: JSON.stringify({ lastUnitCost }),
    });
  },

  unlinkProduct(
    supplierId: string,
    productId: string,
  ): Promise<{ success: true }> {
    return apiFetch(`/suppliers/${supplierId}/products/${productId}`, {
      method: 'DELETE',
    });
  },

  archive(id: string): Promise<Supplier> {
    return apiFetch<Supplier>(`/suppliers/${id}/archive`, {
      method: 'POST',
    });
  },
};
