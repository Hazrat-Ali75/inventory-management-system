import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@inventory.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'Admin1234!';

test.describe('Fixed sidebar, dashboard charts, dark mode, and Bangla UI', () => {
  test('keeps sidebar fixed on scroll, renders dashboard charts, and persists dark mode & Bangla', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });

    // Sign in as Admin
    await page.goto('/login');
    await page.fill('#email', ADMIN_EMAIL);
    await page.fill('#password', ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // 1. Verify desktop sidebar is fixed and stays pinned at top=0 while scrolling
    const sidebar = page.getByTestId('desktop-sidebar');
    await expect(sidebar).toBeVisible();
    const sidebarPosition = await sidebar.evaluate(
      (el) => window.getComputedStyle(el).position,
    );
    expect(sidebarPosition).toBe('fixed');

    // Wait for dashboard charts to render
    await expect(page.getByTestId('chart-trading-trend')).toBeVisible();
    await expect(page.getByTestId('chart-inventory-health')).toBeVisible();
    await expect(page.getByTestId('chart-top-selling-products')).toBeVisible();
    await expect(page.getByTestId('chart-top-products')).toBeVisible();

    // Scroll down and verify sidebar remains at top=0
    await page.evaluate(() => window.scrollTo(0, 600));
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBeGreaterThan(200);
    const sidebarBox = await sidebar.boundingBox();
    expect(sidebarBox).not.toBeNull();
    expect(Math.round(sidebarBox!.y)).toBe(0);

    // 2. Toggle bar <-> line view on trading trend chart
    const trendSection = page.getByTestId('chart-trading-trend');
    await trendSection.getByRole('button', { name: 'Line' }).click();
    await expect(trendSection.locator('polyline').first()).toBeVisible();
    await trendSection.getByRole('button', { name: 'Bars' }).click();

    // 3. Toggle Dark Mode and verify persistence across reload
    const themeToggle = page.getByTestId('theme-toggle');
    await themeToggle.click();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);

    // 4. Toggle Bangla Language and verify translated dashboard + sidebar + charts
    const languageToggle = page.getByTestId('language-toggle');
    await languageToggle.click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
    await expect(
      page.getByRole('heading', { name: 'ড্যাশবোর্ড' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: '১৪ দিনের বিক্রয় বনাম ক্রয় প্রবণতা' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'ইনভেন্টরি স্বাস্থ্য' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'সর্বাধিক বিক্রিত পণ্য' }),
    ).toBeVisible();
    await expect(sidebar.getByRole('link', { name: /পণ্যসমূহ/ })).toBeVisible();

    // 5. Reload and verify both Dark Mode and Bangla persist
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
    await expect(
      page.getByRole('heading', { name: 'ড্যাশবোর্ড' }),
    ).toBeVisible();

    // 6. Navigate across every main route and verify Bangla content (headings, buttons, table headers)
    const routeChecks: Array<{
      href: string;
      heading: string;
      mustContain: string;
    }> = [
      { href: '/products', heading: 'পণ্যসমূহ', mustContain: 'নতুন পণ্য' },
      { href: '/stock', heading: 'স্টক লেনদেন', mustContain: 'স্টক ইন' },
      { href: '/suppliers', heading: 'সরবরাহকারী', mustContain: 'নতুন সরবরাহকারী' },
      { href: '/purchases', heading: 'ক্রয় আদেশ', mustContain: 'নতুন ক্রয় আদেশ' },
      { href: '/sales', heading: 'বিক্রয় আদেশ', mustContain: 'নতুন বিক্রয় আদেশ' },
      { href: '/reports', heading: 'রিপোর্ট ও এক্সপোর্ট', mustContain: 'CSV ডাউনলোড করুন' },
      { href: '/users', heading: 'ব্যবহারকারী ও ভূমিকা', mustContain: 'নতুন ব্যবহারকারী' },
      { href: '/audit-log', heading: 'অডিট লগ', mustContain: 'অপরিবর্তনীয় · শুধু সংযোজনযোগ্য' },
    ];

    for (const check of routeChecks) {
      await page.goto(check.href);
      await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
      await expect(
        page.getByRole('heading', { name: check.heading }),
      ).toBeVisible();
      await expect(page.getByText(check.mustContain).first()).toBeVisible();
    }
  });
});
