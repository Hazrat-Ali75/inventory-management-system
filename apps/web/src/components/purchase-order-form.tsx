'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { usePreferences } from '@/components/preferences-provider';
import { productsApi, suppliersApi } from '@/lib/catalog-api';
import { formatBdt } from '@/lib/format';
import type { PurchaseOrderItemPayload } from '@/lib/purchases-api';

interface DraftLine {
  key: string;
  productId: string;
  quantity: string;
  unitCost: string;
}

interface PurchaseOrderFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialSupplierId?: string;
  initialItems?: Array<{
    productId: string;
    quantity: number;
    unitCost: string;
  }>;
  isPending: boolean;
  errorMessage: string | null;
  onSubmit: (payload: {
    supplierId: string;
    items: PurchaseOrderItemPayload[];
  }) => void;
  onClose: () => void;
}

function makeEmptyLine(index: number): DraftLine {
  return {
    key: `line-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
    productId: '',
    quantity: '1',
    unitCost: '',
  };
}

export function PurchaseOrderFormModal({
  open,
  mode,
  initialSupplierId = '',
  initialItems,
  isPending,
  errorMessage,
  onSubmit,
  onClose,
}: PurchaseOrderFormModalProps) {
  const { tx } = usePreferences();
  const [supplierId, setSupplierId] = useState(initialSupplierId);
  const [lines, setLines] = useState<DraftLine[]>([makeEmptyLine(0)]);
  const [validationError, setValidationError] = useState<string | null>(null);

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', 'po-form-options'],
    queryFn: () => suppliersApi.list({ page: 1, limit: 100 }),
    enabled: open,
  });

  const productsQuery = useQuery({
    queryKey: ['products', 'po-form-options'],
    queryFn: () => productsApi.list({ page: 1, limit: 100, sort: 'name' }),
    enabled: open,
  });

  const supplierDetailQuery = useQuery({
    queryKey: ['suppliers', supplierId, 'po-cost-hints'],
    queryFn: () => suppliersApi.get(supplierId),
    enabled: open && Boolean(supplierId),
  });

  const supplierCostByProduct = useMemo(() => {
    const map = new Map<string, string>();
    for (const prod of supplierDetailQuery.data?.products ?? []) {
      if (prod.lastUnitCost !== null) {
        map.set(prod.productId, prod.lastUnitCost);
      }
    }
    return map;
  }, [supplierDetailQuery.data]);

  const products = useMemo(
    () => productsQuery.data?.data ?? [],
    [productsQuery.data],
  );
  const productsById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  useEffect(() => {
    if (!open) return;
    setValidationError(null);
    setSupplierId(initialSupplierId);
    if (initialItems && initialItems.length > 0) {
      setLines(
        initialItems.map((item, idx) => ({
          key: `init-${idx}-${item.productId}`,
          productId: item.productId,
          quantity: String(item.quantity),
          unitCost: Number.parseFloat(item.unitCost).toFixed(2),
        })),
      );
    } else {
      setLines([makeEmptyLine(0)]);
    }
  }, [open, initialSupplierId, initialItems]);

  if (!open) return null;

  const selectedProductIds = new Set(
    lines.map((line) => line.productId).filter(Boolean),
  );

  const orderTotal = lines.reduce((sum, line) => {
    const qty = Number.parseInt(line.quantity, 10);
    const cost = Number.parseFloat(line.unitCost);
    if (Number.isInteger(qty) && qty > 0 && Number.isFinite(cost) && cost >= 0) {
      return sum + qty * cost;
    }
    return sum;
  }, 0);

  function handleProductChange(key: string, nextProductId: string) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        let suggestedCost = line.unitCost;
        if (nextProductId) {
          const fromSupplier = supplierCostByProduct.get(nextProductId);
          const fromProduct = productsById.get(nextProductId)?.averageCost;
          const candidate = fromSupplier ?? fromProduct;
          if (candidate !== undefined && candidate !== null) {
            const parsed = Number.parseFloat(candidate);
            if (Number.isFinite(parsed) && parsed > 0) {
              suggestedCost = parsed.toFixed(2);
            }
          }
        }
        return { ...line, productId: nextProductId, unitCost: suggestedCost };
      }),
    );
  }

  function handleAddLine() {
    setLines((prev) => [...prev, makeEmptyLine(prev.length)]);
  }

  function handleRemoveLine(key: string) {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);

    if (!supplierId) {
      setValidationError('Please select a supplier.');
      return;
    }

    const parsedItems: PurchaseOrderItemPayload[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.productId) {
        setValidationError(`Select a product on line ${i + 1}.`);
        return;
      }
      if (seen.has(line.productId)) {
        setValidationError('Each product may only appear once on a purchase order.');
        return;
      }
      seen.add(line.productId);

      const quantity = Number.parseInt(line.quantity, 10);
      if (!Number.isInteger(quantity) || quantity < 1) {
        setValidationError(`Line ${i + 1} quantity must be a whole number of at least 1.`);
        return;
      }

      const unitCost = Number.parseFloat(line.unitCost);
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        setValidationError(`Line ${i + 1} unit cost must be 0 or greater.`);
        return;
      }

      parsedItems.push({
        productId: line.productId,
        quantity,
        unitCost,
      });
    }

    onSubmit({ supplierId, items: parsedItems });
  }

  const displayError = validationError ?? errorMessage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="po-form-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2
              id="po-form-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              {mode === 'create'
                ? tx('Create Draft Purchase Order', 'খসড়া ক্রয় আদেশ তৈরি করুন')
                : tx('Edit Draft Purchase Order', 'খসড়া ক্রয় আদেশ সম্পাদনা করুন')}
            </h2>
            <p className="text-xs text-slate-500">
              {mode === 'create'
                ? tx(
                    'New purchase orders start as drafts and can be edited until sent to the supplier.',
                    'নতুন ক্রয় আদেশ খসড়া হিসেবে শুরু হয় এবং সরবরাহকারীর কাছে পাঠানোর আগ পর্যন্ত সম্পাদনা করা যায়।',
                  )
                : tx(
                    'Update the supplier or line items while this order is still in draft.',
                    'খসড়া অবস্থায় থাকাকালীন সরবরাহকারী বা পণ্যের তালিকা হালনাগাদ করুন।',
                  )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {displayError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {displayError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          <div>
            <label
              htmlFor="po-supplier"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Supplier
            </label>
            <select
              id="po-supplier"
              required
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Select active supplier...</option>
              {(suppliersQuery.data?.data ?? []).map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                  {sup.contactPerson ? ` (${sup.contactPerson})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">
                Order Line Items
              </span>
              <button
                type="button"
                onClick={handleAddLine}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add line
              </button>
            </div>

            <div className="space-y-2.5">
              {lines.map((line, index) => {
                const qty = Number.parseInt(line.quantity, 10);
                const cost = Number.parseFloat(line.unitCost);
                const lineSubtotal =
                  Number.isInteger(qty) &&
                  qty > 0 &&
                  Number.isFinite(cost) &&
                  cost >= 0
                    ? qty * cost
                    : null;

                return (
                  <div
                    key={line.key}
                    className="grid gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-5">
                      <label
                        htmlFor={`po-line-product-${index}`}
                        className="mb-1 block text-xs font-medium text-slate-600"
                      >
                        Product
                      </label>
                      <select
                        id={`po-line-product-${index}`}
                        required
                        value={line.productId}
                        onChange={(e) =>
                          handleProductChange(line.key, e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="">Select active product...</option>
                        {products.map((prod) => {
                          const disabled =
                            selectedProductIds.has(prod.id) &&
                            prod.id !== line.productId;
                          return (
                            <option
                              key={prod.id}
                              value={prod.id}
                              disabled={disabled}
                            >
                              {prod.sku} — {prod.name} ({prod.unit})
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`po-line-qty-${index}`}
                        className="mb-1 block text-xs font-medium text-slate-600"
                      >
                        Qty
                      </label>
                      <input
                        id={`po-line-qty-${index}`}
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={line.quantity}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.key === line.key
                                ? { ...l, quantity: e.target.value }
                                : l,
                            ),
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`po-line-cost-${index}`}
                        className="mb-1 block text-xs font-medium text-slate-600"
                      >
                        Unit cost (BDT)
                      </label>
                      <input
                        id={`po-line-cost-${index}`}
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={line.unitCost}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.key === line.key
                                ? { ...l, unitCost: e.target.value }
                                : l,
                            ),
                          )
                        }
                        placeholder="0.00"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                      <span className="text-xs font-medium text-slate-700 tabular-nums">
                        {lineSubtotal !== null ? formatBdt(lineSubtotal) : '—'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(line.key)}
                        disabled={lines.length === 1}
                        aria-label={`Remove line ${index + 1}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="text-sm text-slate-600">
              Estimated order total:{' '}
              <strong className="font-semibold text-slate-900 tabular-nums">
                {formatBdt(orderTotal)}
              </strong>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {tx('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isPending
                  ? tx('Saving...', 'সংরক্ষণ হচ্ছে...')
                  : mode === 'create'
                    ? tx('Create draft', 'খসড়া তৈরি করুন')
                    : tx('Save draft', 'খসড়া সংরক্ষণ করুন')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
