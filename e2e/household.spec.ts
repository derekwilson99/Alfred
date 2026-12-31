import { type Page, expect, test } from '@playwright/test';
import { addInterval, todayIn } from '../src/shared/recurrence';
import { emailedLink } from './links';

const today = todayIn('America/Chicago');
const inDays = (n: number) => addInterval(today, n, 'day');
const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
const showMonth = (page: Page, d: string) => page.goto(`/?month=${d.slice(0, 7)}`);
const day = (page: Page, d: string) => page.locator(`[data-date="${d}"]`);
const dialog = (page: Page) => page.getByRole('dialog');

async function signUp(page: Page, name: string, email: string) {
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Create account' }).click();
}
async function openDay(page: Page, d: string) {
  await showMonth(page, d);
  // Phones fold away the days before today.
  if (test.info().project.name === 'phone' && d < today && d.slice(0, 7) === today.slice(0, 7)) {
    await page.getByRole('button', { name: 'Show earlier days' }).click();
  }
  await day(page, d).getByRole('button', { name: longDate(d) }).click();
}
async function fillRecipe(page: Page, title: string, ingredients: string[][], steps: string[]) {
  await page.getByLabel('Recipe name').fill(title);
  for (const [i, [quantity, unit, name]] of ingredients.entries()) {
    if (i) await page.getByRole('button', { name: 'Add ingredient' }).click();
    await page.getByLabel(`Ingredient ${i + 1} quantity`).fill(quantity!);
    await page.getByLabel(`Ingredient ${i + 1} unit`).fill(unit!);
    await page.getByLabel(`Ingredient ${i + 1} name`).fill(name!);
  }
  for (const [i, step] of steps.entries()) {
    if (i) await page.getByRole('button', { name: 'Add step' }).click();
    await page.getByLabel(`Step ${i + 1}`, { exact: true }).fill(step);
  }
  await page.getByRole('button', { name: 'Save recipe' }).click();
}

test('a household plans its week', async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) problems.push(m.text()); });
  const tag = info.project.name;

  await test.step('sign up and create a household', async () => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Create an account' }).click();
    await signUp(page, 'Ana', `ana-${tag}@example.com`);
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(page.getByText(`ana-${tag}@example.com`)).toBeVisible();
    // Confirmed on another device: the waiting page moves on by itself, and that device isn't signed in.
    const elsewhere = await (await browser.newContext()).newPage();
    await elsewhere.goto(await emailedLink('confirm', `ana-${tag}@example.com`));
    await elsewhere.getByRole('button', { name: 'Confirm email' }).click();
    await expect(elsewhere.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
    await elsewhere.context().close();
    await page.getByLabel('Household name').fill('Maple Street');
    await page.getByRole('button', { name: 'Create household' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(String(Number(today.slice(0, 4))));
  });

  await test.step('a second person joins by invite', async () => {
    await page.getByRole('link', { name: 'Household' }).click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    const link = await page.getByLabel('Invite link').inputValue();
    const other = await (await browser.newContext()).newPage();
    await other.goto(link);
    await expect(other.getByRole('heading', { name: 'Join Maple Street' })).toBeVisible();
    await signUp(other, 'Bne', `bne-${tag}@example.com`);
    await other.getByRole('button', { name: 'Use a different email' }).click();
    await signUp(other, 'Ben', `ben-${tag}@example.com`);
    await expect(other.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    // A new tab in the same browser comes back to the invite.
    const tab = await other.context().newPage();
    await tab.goto(await emailedLink('confirm', `ben-${tag}@example.com`));
    await tab.getByRole('button', { name: 'Confirm email' }).click();
    await expect(tab.getByRole('button', { name: 'Join household' })).toBeVisible();
    await other.getByRole('button', { name: 'Join household' }).click();
    await expect(other.getByRole('link', { name: 'Calendar' })).toBeVisible();
    await other.context().close();
    await page.reload();
    await expect(page.getByText(`ben-${tag}@example.com`)).toBeVisible();
  });

  await test.step('a recurring chore fills future months', async () => {
    await openDay(page, inDays(-3));
    await dialog(page).getByRole('button', { name: 'Chore', exact: true }).click();
    await page.getByLabel('Chore name').fill('Take out bins and recycling from the back porch');
    await page.getByLabel('Repeats').check();
    await page.getByLabel('Every', { exact: true }).fill('1');
    await page.getByLabel('Unit').selectOption('week');
    await page.getByRole('button', { name: 'Save chore' }).click();
    await expect(dialog(page)).toBeHidden();
    await showMonth(page, inDays(70));
    await expect(day(page, inDays(70)).getByRole('button', { name: /Take out bins/ })).toBeVisible();
  });

  await test.step('completing it late moves later dates', async () => {
    await showMonth(page, today);
    const late = page.getByRole('region', { name: 'Overdue' }).getByRole('button', { name: /Take out bins/ });
    await expect(late).toBeInViewport({ ratio: 1 });
    await late.click();
    await dialog(page).getByRole('button', { name: 'Mark done' }).click();
    await expect(page.getByRole('region', { name: 'Overdue' })).toBeHidden();
    await expect(day(page, today).getByRole('button', { name: /Take out bins.*, done/ })).toBeVisible();
    await showMonth(page, inDays(7));
    await expect(day(page, inDays(7)).getByRole('button', { name: /Take out bins.*, due/ })).toBeVisible();
  });

  await test.step('a one-time chore', async () => {
    await openDay(page, inDays(1));
    for (const name of ['Chore', 'Home cooked meal', 'Restaurant meal']) {
      const option = dialog(page).getByRole('button', { name, exact: true });
      expect(await option.evaluate((el) => el.scrollWidth <= el.clientWidth), name).toBe(true);
    }
    await dialog(page).getByRole('button', { name: 'Chore', exact: true }).click();
    await page.getByLabel('Chore name').fill('Fix the tap');
    await page.getByRole('button', { name: 'Save chore' }).click();
    await expect(day(page, inDays(1)).getByRole('button', { name: /Fix the tap/ })).toBeVisible();
  });

  await test.step('a home cooked meal with a new recipe', async () => {
    await openDay(page, today);
    await dialog(page).getByRole('button', { name: 'Home cooked meal' }).click();
    await page.getByRole('button', { name: 'New recipe' }).click();
    await fillRecipe(page, 'Tomato soup', [['2', '', 'Onions'], ['1 1/2', 'cups', 'Stock'], ['', '', 'Salt']], ['Chop the onions.', 'Simmer for 20 minutes.']);
    await page.getByRole('button', { name: 'Save meal' }).click();
    await day(page, today).getByRole('button', { name: /Tomato soup/ }).click();
    await dialog(page).getByRole('button', { name: 'Add to grocery list' }).click();
    await expect(dialog(page).getByText('On grocery list')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
  });

  await test.step('a restaurant meal', async () => {
    await openDay(page, inDays(2));
    await dialog(page).getByRole('button', { name: 'Restaurant meal' }).click();
    await page.getByRole('textbox', { name: 'Restaurant' }).fill('Luigi’s');
    await page.getByRole('button', { name: 'Save meal' }).click();
    await expect(day(page, inDays(2)).getByRole('button', { name: /Luigi/ })).toBeVisible();
  });

  await test.step('a recipe added from the recipe page', async () => {
    await page.getByRole('link', { name: 'Recipes' }).click();
    await page.getByRole('link', { name: 'New recipe' }).click();
    await fillRecipe(page, 'Salsa', [['1', '', 'onions'], ['3', '', 'Limes']], ['Mix.']);
    await expect(page.getByRole('heading', { name: 'Salsa' })).toBeVisible();
    await page.getByRole('button', { name: 'Add to grocery list' }).click();
    await expect(page.getByText('Added to the grocery list')).toBeVisible();
  });

  await test.step('the grocery list combines, checks off and clears', async () => {
    await page.getByRole('link', { name: 'Groceries' }).click();
    const onions = page.getByRole('checkbox', { name: '3 Onions' });
    await expect(page.getByRole('checkbox', { name: '1 1/2 cup Stock' })).toBeVisible();
    await onions.check();
    await page.getByRole('button', { name: 'Clear checked' }).click();
    await expect(onions).toBeHidden();
    await expect(page.getByRole('checkbox', { name: '3 Limes' })).toBeVisible();
  });

  await test.step('nothing scrolls sideways and nothing errored', async () => {
    for (const path of ['/', '/recipes', '/recipes/new', '/groceries', '/household']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
    expect(problems).toEqual([]);
  });

  await test.step('reset a forgotten password and sign back in', async () => {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('link', { name: 'Forgot your password?' }).click();
    await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
    await page.getByLabel('Email').fill(`ana-${tag}@example.com`);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('If that address has an account')).toBeVisible();
    await page.goto(await emailedLink('reset', `ana-${tag}@example.com`));
    await page.getByLabel('New password').fill('a newer password');
    await page.getByRole('button', { name: 'Save password' }).click();
    await page.getByRole('link', { name: 'Go to sign in' }).click();
    await page.getByLabel('Email').fill(`ana-${tag}@example.com`);
    await page.getByLabel('Password').fill('a newer password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('link', { name: 'Calendar' })).toBeVisible();
  });
});
