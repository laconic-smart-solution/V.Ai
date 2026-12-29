import { expect, type Page, test } from '@playwright/test';

// Set the test users' password first: python -m app.cli set-password --username <name>
const PASSWORD = process.env.E2E_PASSWORD ?? '';

async function loginAs(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel(/username/i).fill(username);
  await page.getByLabel(/^password$/i).fill(PASSWORD);
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.describe('ctu admin E2E', () => {
  test('auditor flow: login as audrey, admin & audit pages visible, user editing hidden', async ({
    page,
  }) => {
    await loginAs(page, 'audrey');

    // Auditor lands on /admin and sees all admin/audit menu links
    await expect(page.getByRole('heading', { name: 'Platform Overview' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('link', { name: 'Audit Log' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Users & Depts' })).toBeVisible();

    // Navigate to Audit Log
    await page.getByRole('link', { name: 'Audit Log' }).click();
    await expect(page.getByRole('heading', { name: 'Audit Log' })).toBeVisible();

    // Navigate to Users & Depts -> verify Create user / Edit buttons are NOT shown
    await page.getByRole('link', { name: 'Users & Depts' }).click();
    await expect(page.getByRole('heading', { name: 'Users & Departments' })).toBeVisible();
    await expect(page.getByText(/Read-only directory/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /create user/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^edit/i })).toHaveCount(0);
  });
});
