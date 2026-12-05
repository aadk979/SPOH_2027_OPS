import { expect, test } from '@playwright/test';
import { signInReusing } from './helpers';

test('S6: a lost save response retries the same tap and records it only once', async ({
  page,
}, info) => {
  await signInReusing(page, process.env.E2E_CC_EMAIL ?? 'cc@e2e.test');
  await expect(page.getByRole('heading', { name: 'Live dashboard' })).toBeVisible();
  await page.goto('/count');
  await page.getByRole('button', { name: /Sign-Up Booth/ }).click();
  const count = page.getByTestId('station-total');
  await expect(count).toHaveText(/^\d+$/);
  const initial = Number(await count.textContent());

  const requestIds: string[] = [];
  await page.route('**/api/registrations', async (route) => {
    const body = route.request().postDataJSON() as { records: { clientId: string }[] };
    requestIds.push(body.records[0]!.clientId);
    if (requestIds.length === 1) {
      // Commit the first request on the server and then drop only its response.
      const saved = await route.fetch();
      expect(await saved.json()).toEqual({ saved: 1 });
      await saved.dispose();
    }
    if (requestIds.length < 3) await route.abort('failed');
    else await route.continue();
  });

  const tap = page.getByRole('button', { name: 'Sec 4', exact: true });
  expect((await tap.boundingBox())?.height).toBeGreaterThanOrEqual(64);
  await tap.click();
  const retrying = page.getByRole('alert').filter({ hasText: 'Not saved, retrying' });
  await expect(retrying).toBeVisible();
  if (process.env.E2E_SCREENSHOT_DIR) {
    await page.screenshot({
      path: `${process.env.E2E_SCREENSHOT_DIR}/s6-retrying-${info.project.name}.png`,
    });
  }
  await expect(page.getByText('✓ Saved: Sec 4')).toBeVisible({ timeout: 12_000 });
  expect(requestIds).toHaveLength(3);
  expect(new Set(requestIds).size).toBe(1);
  await expect(retrying).toBeHidden();
  await expect(count).toHaveText(String(initial + 1));
  await page.reload();
  await expect(count).toHaveText(String(initial + 1));
  const width = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    view: innerWidth,
  }));
  expect(width.content).toBeLessThanOrEqual(width.view);
});
