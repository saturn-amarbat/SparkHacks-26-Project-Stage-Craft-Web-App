import { expect, test } from '@playwright/test';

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
