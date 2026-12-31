import { expect, test } from '@playwright/test';

test('npm run dev serves a working app', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Ana');
  await page.getByLabel('Email').fill('ana@example.com');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByLabel('Household name').fill('Maple Street');
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page.getByRole('link', { name: 'Calendar' })).toBeVisible();
  for (const [path, heading] of [['/recipes', 'Recipes'], ['/groceries', 'Groceries'], ['/household', 'Maple Street']]) {
    await page.goto(path!);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
});
