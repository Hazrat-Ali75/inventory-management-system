import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@inventory.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'Admin1234!';
const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1'
).replace(/\/+$/, '');

test.describe.serial('End-to-end purchase and sale workflow', () => {
  const runId = Date.now().toString(36).toUpperCase();
  const supplierName = `AAA E2E Supplier ${runId}`;
  const productSku = `E2E-${runId}`;
  const productName = `AAA E2E Thermal Printer ${runId}`;
  const customerName = `E2E Customer ${runId}`;

  let supplierId = '';
  let productId = '';

  test('completes a purchase order (draft -> ordered -> partial receipt -> full receipt)', async ({
    page,
  }) => {
    // 1. Sign in via the Login screen
    await page.goto('/login');
    await page.fill('#email', ADMIN_EMAIL);
    await page.fill('#password', ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/dashboard/);

    // 2. Provision an isolated test supplier and product via the authenticated session
    const categoriesRes = await page.request.get(`${API_BASE_URL}/categories`);
    expect(categoriesRes.ok()).toBeTruthy();
    const categoriesBody = (await categoriesRes.json()) as {
      data: Array<{ id: string; name: string }>;
    };
    expect(categoriesBody.data.length).toBeGreaterThan(0);
    const categoryId = categoriesBody.data[0].id;

    const supplierRes = await page.request.post(`${API_BASE_URL}/suppliers`, {
      data: {
        name: supplierName,
        contactPerson: 'Playwright QA',
        phone: '+8801700-000111',
      },
    });
    expect(supplierRes.ok()).toBeTruthy();
    const supplier = (await supplierRes.json()) as { id: string };
    supplierId = supplier.id;

    const productRes = await page.request.post(`${API_BASE_URL}/products`, {
      data: {
        sku: productSku,
        name: productName,
        categoryId,
        unit: 'piece',
        sellingPrice: 500,
        minStockLevel: 5,
      },
    });
    expect(productRes.ok()).toBeTruthy();
    const product = (await productRes.json()) as { id: string };
    productId = product.id;

    // 3. Create a Draft Purchase Order through the UI
    await page.goto('/purchases');
    await page.getByRole('button', { name: 'New purchase order' }).click();

    const poDialog = page.getByRole('dialog');
    await expect(poDialog).toBeVisible();

    await poDialog.locator('#po-supplier').selectOption(supplierId);
    await poDialog.locator('#po-line-product-0').selectOption(productId);
    await poDialog.locator('#po-line-qty-0').fill('10');
    await poDialog.locator('#po-line-cost-0').fill('250.00');
    await poDialog.getByRole('button', { name: 'Create draft' }).click();

    await expect(page).toHaveURL(/\/purchases\/[0-9a-f-]+$/);
    await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('0 / 10 units')).toBeVisible();

    // 4. Send the Purchase Order (Draft -> Ordered)
    await page.getByRole('button', { name: 'Send order' }).click();
    const sendConfirm = page.getByRole('dialog');
    await expect(sendConfirm).toBeVisible();
    await sendConfirm.getByRole('button', { name: 'Send order' }).click();

    await expect(page.getByText('Ordered', { exact: true }).first()).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Receive Purchased Goods' }),
    ).toBeVisible();

    // 5. Partial receipt: receive 6 of 10
    const qtyInput = page.locator(`#receive-qty-${productId}`);
    await qtyInput.fill('6');
    await page.getByRole('button', { name: 'Receive 6 units' }).click();
    const partialConfirm = page.getByRole('dialog');
    await expect(partialConfirm).toBeVisible();
    await partialConfirm.getByRole('button', { name: 'Confirm receipt' }).click();

    await expect(
      page.getByText('Partly Received', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText('6 / 10 units')).toBeVisible();

    // 6. Receive remaining 4 of 10
    await expect(qtyInput).toHaveValue('4');
    await page.getByRole('button', { name: 'Receive 4 units' }).click();
    const finalConfirm = page.getByRole('dialog');
    await expect(finalConfirm).toBeVisible();
    await finalConfirm.getByRole('button', { name: 'Confirm receipt' }).click();

    await expect(page.getByText('Received', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('10 / 10 units')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Goods Receipts (2)' }),
    ).toBeVisible();

    // 7. Verify stock updated to 10 and weighted average cost to BDT 250.00 on product detail
    await page.goto(`/products/${productId}`);
    await expect(page.getByRole('heading', { name: productName })).toBeVisible();
    const stockCard = page
      .locator('p', { hasText: 'Stock on Hand' })
      .locator('..');
    await expect(stockCard).toContainText('10 piece');
    const avgCostCard = page
      .locator('p', { hasText: 'Weighted Avg Cost' })
      .locator('..');
    await expect(avgCostCard).toContainText('BDT 250.00');
  });

  test('completes a sales order (draft -> confirmed -> printable invoice) and reconciles stock', async ({
    page,
  }) => {
    expect(productId).toBeTruthy();

    // 1. Sign in
    await page.goto('/login');
    await page.fill('#email', ADMIN_EMAIL);
    await page.fill('#password', ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // 2. Create a Draft Sales Order through the UI
    await page.goto('/sales');
    await page.getByRole('button', { name: 'New sales order' }).click();

    const soDialog = page.getByRole('dialog');
    await expect(soDialog).toBeVisible();

    await soDialog.locator('#so-customer-name').fill(customerName);
    await soDialog.locator('#so-customer-phone').fill('01700001234');
    await soDialog.locator('#so-line-product-0').selectOption(productId);
    await soDialog.locator('#so-line-qty-0').fill('3');
    await expect(soDialog.locator('#so-line-price-0')).toHaveValue('500.00');
    await soDialog.getByRole('button', { name: 'Create draft' }).click();

    await expect(page).toHaveURL(/\/sales\/[0-9a-f-]+$/);
    await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('BDT 1,500.00').first()).toBeVisible();

    // 3. Confirm the Sales Order (Draft -> Confirmed + numbered invoice)
    await page.getByRole('button', { name: 'Confirm sale' }).click();
    const confirmDialog = page.getByRole('dialog');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Confirm sale' }).click();

    await expect(page.getByText('Confirmed', { exact: true }).first()).toBeVisible();
    const invoiceHeading = page.locator('h1');
    await expect(invoiceHeading).toHaveText(/^INV-\d{4}-\d{6}$/);
    const invoiceNumber = (await invoiceHeading.textContent())?.trim() ?? '';

    // 4. Open and verify the printable invoice page
    await page.getByRole('link', { name: 'Print invoice' }).click();
    await expect(page).toHaveURL(/\/sales\/[0-9a-f-]+\/invoice$/);
    await expect(
      page.getByRole('heading', { name: 'SALES INVOICE' }),
    ).toBeVisible();
    await expect(page.getByText(invoiceNumber)).toBeVisible();
    await expect(page.getByText(customerName)).toBeVisible();
    await expect(page.getByText(productName)).toBeVisible();
    await expect(page.getByText('BDT 1,500.00').first()).toBeVisible();

    // 5. Verify final stock on hand is 7 (10 received - 3 sold)
    await page.goto(`/products/${productId}`);
    await expect(page.getByRole('heading', { name: productName })).toBeVisible();
    const stockCard = page
      .locator('p', { hasText: 'Stock on Hand' })
      .locator('..');
    await expect(stockCard).toContainText('7 piece');
  });
});
