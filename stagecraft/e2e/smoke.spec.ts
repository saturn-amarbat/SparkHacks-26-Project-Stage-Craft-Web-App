import { expect, test, type Page } from '@playwright/test';

function trackRuntimeErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return {
    assertClean() {
      expect(consoleErrors, 'Console errors detected').toEqual([]);
      expect(pageErrors, 'Uncaught page errors detected').toEqual([]);
    },
  };
}

test('StageCraft core journey: home, marketplace filters, demo auth, AI search-to-cart, reservation, profile, and gigs', async ({
  page,
}, testInfo) => {
  const errors = trackRuntimeErrors(page);
  const isMobile = testInfo.project.name === 'mobile';

  // Use distinct catalog items per project so sequential desktop -> mobile runs
  // against the shared fixture server both succeed without hitting date conflicts.
  const searchPrompt = isMobile
    ? 'I need Yorick skull prop for Hamlet'
    : 'I need a 1920s Hamlet tuxedo';
  const expectedProductName = isMobile
    ? 'Replica Human Skull (Yorick)'
    : '1920s Black Tuxedo';
  const addPrompt = isMobile
    ? 'Add the skull to my cart'
    : 'Add the tuxedo to my cart';

  // 1. Home page + CSP frame-ancestors header verification
  const homeRes = await page.goto('/');
  expect(homeRes?.status()).toBe(200);
  const cspHeader = homeRes?.headers()['content-security-policy'] ?? '';
  expect(cspHeader).toContain('frame-ancestors');
  expect(cspHeader).toContain('https://saturnmade.tech');
  expect(cspHeader).toContain('https://www.saturnmade.tech');
  await expect(
    page.getByRole('heading', { name: /Theatrical rentals/i }),
  ).toBeVisible();

  // 2. Marketplace URL-backed category & search filtering + Clear filters
  await page.goto('/marketplace?category=Costume');
  await expect(
    page.getByRole('heading', { name: 'Marketplace' }),
  ).toBeVisible();
  await expect(page.getByText('1920s Black Tuxedo')).toBeVisible();

  const searchInput = page.getByLabel('Search marketplace items');
  await searchInput.fill('nonexistentitemxyz');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(
    page.getByText('No matching products found for your active filters'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page).toHaveURL(/\/marketplace$/);

  // 3. Unauthenticated /cart redirects to /login via proxy.ts
  await page.goto('/cart');
  await expect(page).toHaveURL(/\/login\?redirectTo=%2Fcart/);

  // 4. 1-Click Demo Login on /chat -> AI search -> add to cart -> Reservation Request -> Profile
  await page.goto('/chat');
  await page.getByRole('button', { name: /Try Demo Account/i }).click();
  await expect(page.getByPlaceholder('Describe your role...')).toBeVisible();

  const chatInput = page.getByPlaceholder('Describe your role...');
  await chatInput.fill(searchPrompt);
  await chatInput.press('Enter');

  await expect(
    page.locator('h4', { hasText: expectedProductName }).first(),
  ).toBeVisible();

  await chatInput.fill(addPrompt);
  await chatInput.press('Enter');

  await expect(page.getByText(/Added the requested item/i)).toBeVisible();

  // Navigate to Cart and submit Reservation Request
  await page.goto('/cart');
  await expect(
    page.getByRole('heading', { name: 'Shopping Cart' }),
  ).toBeVisible();
  await expect(page.getByText(expectedProductName)).toBeVisible();

  await page
    .getByRole('button', { name: 'Submit Reservation Request' })
    .click();

  await expect(page).toHaveURL(/\/checkout\/success\?orderId=/);
  await expect(
    page.getByRole('heading', { name: 'Reservation Request Submitted' }),
  ).toBeVisible();
  await expect(page.getByText(expectedProductName)).toBeVisible();

  // Verify reservation appears in /profile Rental History with no dead placeholder tabs
  await page.getByRole('link', { name: 'View in Rental History' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(
    page.locator('header').getByRole('link', { name: 'Open profile' }),
  ).toBeVisible();
  await expect(page.locator('header').getByText('Sign In')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: /Rental & Reservation History/i }),
  ).toBeVisible();
  await expect(page.getByText(expectedProductName)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Settings' })).toHaveCount(0);
  await expect(page.getByText('My Listings')).toHaveCount(0);

  // 5. Gigs page inquiry modal (zero dead clicks)
  await page.goto('/gigs');
  await expect(page.getByRole('heading', { name: 'Gigs', exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'Details', exact: true })
    .first()
    .click();
  await page.getByLabel('Your Name').fill('Taylor Stagehand');
  await page
    .getByLabel(/Brief Introduction/i)
    .fill('Available for full rehearsal and run.');
  await page
    .getByRole('button', { name: /Send Casting Inquiry/i })
    .click();
  await expect(
    page.getByText(/Inquiry recorded/i),
  ).toBeVisible();

  errors.assertClean();
});
