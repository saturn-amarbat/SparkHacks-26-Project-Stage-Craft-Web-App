import { expect, test, type Page, type Locator } from '@playwright/test';

const LAYOUT_AUDIT_ROUTES = ['/', '/marketplace', '/login', '/chat', '/gigs'];

test.describe('Milestone 5 UX/UI & responsive guarantees', () => {
  test('zero horizontal overflow across key routes at current viewport', async ({
    page,
  }) => {
    for (const route of LAYOUT_AUDIT_ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('header')).toBeVisible();
      // Allow web fonts & layout settle briefly
      await page.waitForTimeout(150);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        metrics.scrollWidth,
        `Horizontal overflow detected on ${route}: ${metrics.scrollWidth} > ${metrics.innerWidth}`,
      ).toBeLessThanOrEqual(metrics.innerWidth);
    }
  });

  test('marketplace supports price sorting, era filtering, and chat handoff', async ({
    page,
  }) => {
    await page.goto('/marketplace');

    // Sort price low -> high
    await page.getByLabel('Sort marketplace items').selectOption('price_asc');
    await expect(page).toHaveURL(/sort=price_asc/);

    const priceTexts = await page
      .locator('article p', { hasText: '/ day' })
      .allInnerTexts();
    const numericPrices = priceTexts
      .map((t) => Number.parseFloat(t.replace(/[^0-9.]/g, '')))
      .filter((n) => Number.isFinite(n));
    expect(numericPrices.length).toBeGreaterThan(2);
    for (let i = 1; i < numericPrices.length; i += 1) {
      expect(numericPrices[i]).toBeGreaterThanOrEqual(numericPrices[i - 1]);
    }

    // Apply era filter
    await page.getByRole('link', { name: '1920s / Art Deco' }).click();
    await expect(page).toHaveURL(/era=1920s/);
    await expect(page.getByText('1920s Black Tuxedo')).toBeVisible();

    // Zero-results query links to /chat?q=...
    await page.goto('/marketplace?q=zzzznonexistentprop999');
    await expect(
      page.getByText('No matching products found for your active filters'),
    ).toBeVisible();
    const chatHandoff = page.getByRole('link', {
      name: /Search by scene mood in AI Assistant/i,
    });
    await expect(chatHandoff).toBeVisible();
    await chatHandoff.click();
    await expect(page).toHaveURL(/\/chat\?q=zzzznonexistentprop999/);
  });

  test('unauthenticated /chat shows starter briefs directly while /api/chat returns 401', async ({
    page,
  }) => {
    await page.goto('/chat');

    await expect(page).toHaveURL(/\/chat$/);
    await expect(
      page.getByRole('button', {
        name: /1920s noir Hamlet/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Victorian gothic manor props/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: /DMX lighting & audio kit for black-box theater/i,
      }),
    ).toBeVisible();

    const apiResponse = await page.request.post('/api/chat', {
      data: {
        messages: [{ role: 'user', content: '1920s tuxedo' }],
      },
    });
    expect(apiResponse.status()).toBe(401);
  });

  test('marketplace renders verified catalog assets without placeholders', async ({
    page,
  }) => {
    await page.goto('/marketplace');
    const srcs = await page.locator('article img').evaluateAll((imgs) =>
      imgs.map((img) => img.getAttribute('src') || ''),
    );
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) {
      expect(src).not.toContain('product-placeholder.svg');
    }
  });

  test('site footer renders honest demo disclosure and confident product copy', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/StageCraft — Theatrical Costumes/i);
    await expect(page.getByText('Theater · Film · Live Production')).toBeVisible();
    await expect(
      page.getByText(
        /Describe your scene, period, or technical cue—check availability and request a reservation in minutes\./i,
      ),
    ).toBeVisible();
    await expect(
      page.locator('footer').getByText(
        /Demo catalog — reservation requests are saved for demonstration without billing or physical fulfillment\./i,
      ),
    ).toBeVisible();

    if (testInfo.project.name === 'mobile') {
      const mobileNav = page.getByRole('navigation', {
        name: 'Mobile navigation',
      });
      await expect(mobileNav).toBeVisible();
      await expect(
        mobileNav.getByRole('link', { name: 'Marketplace' }),
      ).toBeVisible();
      await expect(mobileNav.getByRole('link', { name: 'Gigs' })).toBeVisible();
      await expect(
        mobileNav.getByRole('link', { name: 'AI Assistant' }),
      ).toBeVisible();
    }

    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toLowerCase()).not.toContain('prototype marketplace');
    expect(bodyText.toLowerCase()).not.toContain('powered by google gemini');
  });

  test('demo auth keeps SSR header synced on /profile without Sign In flash', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Try Demo Account/i }).click();
    await expect(page).toHaveURL(/\/marketplace$/);

    await page.goto('/profile');
    await expect(page).toHaveURL(/\/profile$/);
    await expect(
      page.locator('header').getByRole('link', { name: 'Open profile' }),
    ).toBeVisible();
    await expect(page.locator('header').getByText('Sign In')).toHaveCount(0);
  });
});

async function expectFits(page: Page, panel?: Locator) {
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - window.innerWidth,
  )).toBeLessThanOrEqual(0);
  if (!panel) return;
  await expect(panel).toBeVisible();
  await expect.poll(() => panel.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 &&
      rect.bottom <= innerHeight + 1 && element.scrollWidth <= element.clientWidth;
  })).toBe(true);
}

test('product date validation, demo return, cart sheet, cart and profile fit the viewport', async ({ page }) => {
  const path = '/marketplace/10000000-0000-4000-8000-000000000003';
  await page.goto(path);
  const add = page.getByRole('button', { name: 'Add to Cart' });
  await expect(add).toBeVisible();
  await expectFits(page);
  await page.getByLabel('Start Date').fill('2035-03-01');
  await add.click();
  await expect(page.getByText('Incomplete rental dates')).toBeVisible();
  await expect(page.getByText('Adding to Cart...')).toHaveCount(0);
  await page.getByLabel('End Date').fill('2035-03-02');
  await add.click();
  await expect(page).toHaveURL(/\/login\?redirectTo=/);
  await page.getByRole('button', { name: /Try Demo Account/i }).click();
  await expect(page).toHaveURL(path);
  await add.click();
  const sheet = page.getByRole('dialog', { name: 'Shopping Cart' });
  await expectFits(page, sheet);
  await expect(sheet.getByText('Art Deco Cufflinks Set')).toBeVisible();
  const checkout = sheet.getByRole('link', { name: 'View Cart & Checkout' });
  await expect(checkout).toBeInViewport({ ratio: 0.99 });
  await checkout.click();
  await expect(page).toHaveURL('/cart');
  const remove = page.getByRole('button', { name: 'Remove Art Deco Cufflinks Set' });
  await expect(remove).toBeVisible();
  await expectFits(page);
  await remove.click();
  await expect(remove).toHaveCount(0);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: /Rental & Reservation History/ })).toBeVisible();
  await expectFits(page);
});

test('gig details and authenticated posting have reachable controls on short screens', async ({ page }) => {
  await page.goto('/gigs');
  const post = page.getByRole('button', { name: 'Post a Gig' });
  await expect(post).toHaveCount(0);
  await page.getByRole('button', { name: 'Details' }).first().click();
  const dialog = page.getByRole('dialog');
  await expectFits(page, dialog);
  await expect(dialog).toHaveCSS('overflow-y', 'auto');
  const inquiry = dialog.getByRole('button', { name: /Send Casting Inquiry/ });
  await inquiry.scrollIntoViewIfNeeded();
  await expect(inquiry).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: /Sign in to post a gig/i }).first().click();
  await page.getByRole('button', { name: /Try Demo Account/i }).click();
  await expect(page).toHaveURL('/gigs');
  await post.first().click();
  await expectFits(page, dialog);
  await expect(dialog).toHaveCSS('overflow-y', 'auto');
  const submit = dialog.getByRole('button', { name: 'Post Gig' });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
  expect(await dialog.evaluate(el => el.clientHeight <= innerHeight * 0.85 + 1)).toBe(true);
});
