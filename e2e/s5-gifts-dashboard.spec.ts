import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signInReusing } from './helpers';

const CC = process.env.E2E_CC_EMAIL ?? 'cc@e2e.test';
const SHOTS = process.env.E2E_SCREENSHOT_DIR;

test('S5: manage gift stock and see redemptions on the live dashboard', async ({ page }, info) => {
  await signInReusing(page, CC);
  await expect(page.getByRole('heading', { name: 'Live dashboard' })).toBeVisible();
  const giftName = `Tote bag ${randomUUID().slice(0, 8)}`;
  const stockPoint = page
    .getByRole('heading', { name: giftName, exact: true })
    .locator('..')
    .locator('..');

  await page.goto('/gifts');
  await page.getByLabel('Station', { exact: true }).selectOption({ label: 'Sign-Up Booth' });
  await page.getByRole('button', { name: 'New gift point' }).click();
  await page.getByLabel('Gift name').fill(giftName);
  await page.getByLabel('Starting stock').fill('10');
  await page.getByRole('button', { name: 'Create gift point' }).click();
  await expect(stockPoint).toContainText('10 of 10 supplied');

  await stockPoint.getByRole('button', { name: 'Redeem 1', exact: true }).click();
  await expect(stockPoint).toContainText('9 of 10 supplied');
  await stockPoint.getByRole('button', { name: /^Undo/ }).click();
  await expect(stockPoint).toContainText('10 of 10 supplied');

  const dashboard = await page.context().newPage();
  await dashboard.goto('/dashboard');
  const giftRow = dashboard.getByRole('listitem').filter({ hasText: giftName });
  await expect(giftRow).toContainText('10 / 10');

  // Real Postgres must serialize two requests independently of the browser's UI.
  const { codes, id } = await page.evaluate(async (name) => {
    const headers = {
      Authorization: `Bearer ${localStorage.getItem('spoh.token')}`,
      'Content-Type': 'application/json',
    };
    const { points } = (await (await fetch('/api/gifts', { headers })).json()) as {
      points: { id: string; giftName: string }[];
    };
    const point = points.find((item) => item.giftName === name);
    if (!point) throw new Error('Gift point missing');
    const replies = await Promise.all(
      [1, 2].map(() =>
        fetch(`/api/gifts/${point.id}/actions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ kind: 'redeem', quantity: 9, clientId: crypto.randomUUID() }),
        }),
      ),
    );
    return { codes: replies.map((reply) => reply.status).sort(), id: point.id };
  }, giftName);
  expect(id).toBeTruthy();
  expect(codes).toEqual([200, 409]);
  await expect(giftRow).toContainText('1 / 10', { timeout: 15_000 });
  await expect(giftRow).toContainText('LOW');

  await page.bringToFront();
  await expect(stockPoint).toContainText('1 of 10 supplied', { timeout: 15_000 });
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/s5-gifts-${info.project.name}.png`, fullPage: true });
    await dashboard.screenshot({
      path: `${SHOTS}/s5-dashboard-${info.project.name}.png`,
      fullPage: true,
    });
  }

  await stockPoint.getByRole('button', { name: 'Close point', exact: true }).click();
  await stockPoint.getByRole('button', { name: 'Confirm close', exact: true }).click();
  await expect(stockPoint.getByRole('button', { name: 'Redeem 1', exact: true })).toHaveCount(0);
  await dashboard.close();
});
