import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { DEV_LOG, waitForLink } from './links';

test('npm run dev serves a working app', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Ana');
  await page.getByLabel('Email').fill('ana@example.com');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('printed in the terminal')).toBeVisible();
  await page.goto(await waitForLink('confirm', () => readFile(DEV_LOG, 'utf8')));
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await page.getByLabel('Household name').fill('Maple Street');
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page.getByRole('link', { name: 'Calendar' })).toBeVisible();
  for (const [path, heading] of [['/recipes', 'Recipes'], ['/groceries', 'Groceries'], ['/household', 'Maple Street']]) {
    await page.goto(path!);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
});
