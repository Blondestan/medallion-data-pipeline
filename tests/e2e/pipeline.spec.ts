import { type Page, expect, test } from '@playwright/test';

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
const STEP_COUNT = 12;

const title = (page: Page) => page.locator('#step-title');
const next = (page: Page) => page.locator('#next');
const dot = (page: Page, step: number) => page.locator('.dot').nth(step - 1);

async function goOutside(page: Page): Promise<void> {
  await page.locator('#begin').click();
  await expect(page.locator('#scroll')).toBeHidden();
}

/** Collects script errors and blocked content, which must never happen. */
function watchForProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  return problems;
}

for (const season of SEASONS) {
  test(`takes a batch from raw to gold in ${season}`, async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto(`/?season=${season}&batch=7`);
    await expect(page.locator('html')).toHaveAttribute('data-season', season);
    await expect(page.locator('html')).not.toHaveClass(/flat/);
    await goOutside(page);
    for (let step = 1; step < STEP_COUNT; step++) {
      await expect(page.locator('#step-place')).toContainText(`step ${step} of ${STEP_COUNT}`);
      await next(page).click();
    }
    await expect(title(page)).toHaveText('Draw conclusions');
    await expect(page.locator('.findings li')).toHaveCount(5);
    await expect(page.locator('.month')).toHaveCount(6);
    expect(problems).toEqual([]);
  });
}

test('shows what a step repaired, and all rows on request', async ({ page }) => {
  await page.goto('/?batch=7');
  await goOutside(page);
  await dot(page, 6).click();
  const rows = page.locator('tbody tr');
  await expect(page.locator('ins').first()).toBeVisible();
  const changed = await rows.count();
  await page.getByLabel('Show only what changed').uncheck();
  expect(await rows.count()).toBeGreaterThan(changed);
});

test('follows one record to the end and back', async ({ page }) => {
  await page.goto('/?batch=7');
  await goOutside(page);
  await dot(page, 9).click();
  await page.locator('.record').first().click();
  await expect(page.locator('.trail li')).toHaveCount(10);
  await expect(page.locator('.trail li').last()).toContainText('Counts in');
  await page.getByRole('button', { name: 'Back to the table' }).click();
  await expect(page.locator('.record').first()).toBeFocused();
});

test('gives the reason when a record stops', async ({ page }) => {
  await page.goto('/?batch=7');
  await goOutside(page);
  await dot(page, 7).click();
  await expect(page.locator('#signs [data-layer=aside]')).toBeVisible();
  await page.locator('.removed .record').first().click();
  await expect(page.locator('.trail li').last()).toContainText('It stops here.');
});

test('the signs lead to their layers', async ({ page }) => {
  await page.goto('/?batch=7&season=spring');
  await goOutside(page);
  for (const [layer, place] of [
    ['bronze', 'Bronze, step 2'],
    ['gold', 'Gold, step 10'],
    ['aside', 'Silver, step 7'],
  ]) {
    await page.locator(`#signs [data-layer=${layer}]`).click();
    await expect(page.locator('#step-place')).toContainText(`${place} of`);
  }
});

test('makes new data, but keeps the batch when the scroll changes nothing', async ({ page }) => {
  await page.goto('/?batch=7');
  await goOutside(page);
  const table = page.locator('#step-view');
  const first = await table.textContent();
  await page.locator('#open-scroll').click();
  await goOutside(page);
  expect(await table.textContent()).toBe(first);

  await page.locator('#open-scroll').click();
  await page.getByLabel('A family household').check();
  await goOutside(page);
  await expect(table).toContainText(/payroll/i);

  const household = await table.textContent();
  await page.locator('#new-batch').click();
  expect(await table.textContent()).not.toBe(household);
});

test('works with the keyboard alone', async ({ page }) => {
  await page.goto('/?batch=7');
  await expect(page.locator('#begin')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(next(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Copy every line, change nothing');
});

test('keeps the keyboard focus on the step dots and after Back', async ({ page }) => {
  await page.goto('/?batch=7');
  await goOutside(page);
  await dot(page, 2).focus();
  await page.keyboard.press('Enter');
  await expect(dot(page, 2)).toBeFocused();
  await page.locator('#back').focus();
  await page.keyboard.press('Enter');
  await expect(next(page)).toBeFocused();
});

test('focusing a sign outside the view does not push the landscape away', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?batch=7');
  await goOutside(page);
  await page.locator('#signs [data-layer=gold]').focus();
  expect(await page.locator('.scene').evaluate((scene) => scene.scrollLeft)).toBe(0);
});

test('Escape and a click beside the scroll go outside', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Escape');
  await expect(page.locator('#scroll')).toBeHidden();
  await page.locator('#open-scroll').click();
  await page.mouse.click(3, 300);
  await expect(page.locator('#scroll')).toBeHidden();
});

for (const { timezoneId, season } of [
  { timezoneId: 'Europe/Zagreb', season: 'winter' },
  { timezoneId: 'Australia/Sydney', season: 'summer' },
]) {
  test.describe(`in December in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test(`auto means ${season}, and another season can still be chosen`, async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-24T10:00:00Z'));
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-season', season);
      await expect(page.locator('.seasons [aria-current]')).toHaveText(`Auto (${season})`);
      await page.getByRole('link', { name: 'Autumn' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-season', 'autumn');
    });
  });
}

/** Runs in a page: the average brightness of a PNG picture, from 0 to 255. */
async function averageBrightness(picture: string): Promise<number> {
  const bytes = Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
  if (!canvas) return Number.NaN;
  canvas.drawImage(image, 0, 0);
  const { data } = canvas.getImageData(0, 0, image.width, image.height);
  return data.reduce((sum, value, index) => (index % 4 === 3 ? sum : sum + value), 0) / (data.length * 0.75);
}

for (const season of SEASONS) {
  test(`the night in ${season} is darker than the day, and draws without errors`, async ({ page, context }) => {
    const problems = watchForProblems(page);
    const reader = await context.newPage();
    const brightness: number[] = [];
    for (const time of ['12:00', '23:59']) {
      await page.goto(`/?season=${season}&batch=7&layout=0&time=${time}`);
      await goOutside(page);
      const picture = (await page.locator('#world').screenshot()).toString('base64');
      brightness.push(await reader.evaluate(averageBrightness, picture));
    }
    const [day = 0, night = 0] = brightness;
    expect(night).toBeLessThan(day * 0.75);
    expect(night).toBeGreaterThan(20);
    expect(problems).toEqual([]);
  });
}

test('the focus stays visible on the dark landscape', async ({ page }) => {
  const outline = async (time: string) => {
    await page.goto(`/?season=winter&time=${time}`);
    await page.keyboard.press('Enter');
    await expect(page.locator('#scroll')).toBeHidden();
    await page.locator('#home').focus();
    return page.locator('#home').evaluate((link) => getComputedStyle(link).outlineColor);
  };
  expect(await outline('12:00')).toBe('rgb(31, 43, 56)');
  expect(await outline('23:00')).toBe('rgb(248, 244, 234)');
});

test('the light follows the clock while the page is open', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 24, 12) });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-light', 'day');
  await page.clock.fastForward('08:00:00');
  await expect(page.locator('html')).toHaveAttribute('data-light', 'night');
});

test('a chosen time stays with another season, and a wrong one is ignored', async ({ page }) => {
  await page.goto('/?season=winter&time=23:00');
  await page.getByRole('link', { name: 'Summer' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-season', 'summer');
  await expect(page.locator('html')).toHaveAttribute('data-light', 'night');
  await page.clock.setFixedTime(new Date(2026, 5, 24, 12));
  await page.goto('/?time=99:99');
  await expect(page.locator('html')).toHaveAttribute('data-light', 'day');
});

test('nothing flashes light blue when it is tapped', async ({ page }) => {
  await page.goto('/?batch=7');
  const colors = await page
    .locator('button, a, label, canvas')
    .evaluateAll((items) => items.map((item) => getComputedStyle(item).getPropertyValue('-webkit-tap-highlight-color')));
  expect(new Set(colors)).toEqual(new Set(['rgba(0, 0, 0, 0)']));
});

test('links back to the main page', async ({ page }) => {
  await page.goto('/');
  await goOutside(page);
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#home')).toHaveAttribute('href', 'https://blondestan.github.io/');
});

test('a hostile address cannot inject anything', async ({ page }) => {
  const problems = watchForProblems(page);
  const attack = encodeURIComponent('"><img src=x onerror=document.title="hacked">');
  await page.goto(`/?season=${attack}&batch=${attack}&layout=${attack}#${attack}`);
  await expect(page.locator('html')).toHaveAttribute('data-season', /^(spring|summer|autumn|winter)$/);
  await expect(page.locator('img')).toHaveCount(0);
  await expect(page).toHaveTitle('Medallion data pipeline');
  await expect(title(page)).toHaveText('Three messy files arrive');
  expect(problems).toEqual([]);
});

test('the content security policy blocks injected scripts and outside requests', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'document.title = "hacked"';
    document.head.append(script);
    const request = await fetch('/favicon.svg').then(
      () => 'allowed',
      () => 'blocked',
    );
    return { title: document.title, request };
  });
  expect(result).toEqual({ title: 'Medallion data pipeline', request: 'blocked' });
});

test('only talks to its own host and stores nothing', async ({ page, context }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).host !== '127.0.0.1:4173') outside.push(request.url());
  });
  await page.goto('/');
  await goOutside(page);
  await dot(page, STEP_COUNT).click();
  expect(outside).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

test('works inside a sandboxed frame', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.route('**/host', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe sandbox="allow-scripts" src="/?season=summer" style="width:1000px;height:440px"></iframe>',
    }),
  );
  await page.goto('/host');
  const frame = page.frameLocator('iframe');
  await frame.locator('#begin').click();
  await expect(frame.locator('#scroll')).toBeHidden();
  await expect(frame.locator('#home')).toBeHidden();
  await frame.locator('#next').click();
  await expect(frame.locator('#step-title')).toHaveText('Copy every line, change nothing');
  // Browsers note that a framed page may not take the focus by itself. That is fine here.
  expect(problems.filter((problem) => !/focus/i.test(problem))).toEqual([]);
});

test('goes on without the landscape when 3D stops midway', async ({ page }) => {
  await page.goto('/?batch=7');
  await goOutside(page);
  await next(page).click();
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await expect(page.locator('html')).toHaveClass(/flat/);
  await page.locator('#signs [data-layer=gold]').click();
  await expect(page.locator('#step-place')).toContainText('Gold, step 10');
});

for (const has3D of [true, false]) {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 740, height: 340 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    test(`fits ${viewport.width} by ${viewport.height} ${has3D ? 'with' : 'without'} 3D`, async ({ page }) => {
      if (!has3D) await page.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null));
      await page.setViewportSize(viewport);
      await page.goto('/?batch=7&season=winter');
      await goOutside(page);
      await page.locator('#signs [data-layer=silver]').evaluate((sign: HTMLElement) => sign.click());
      for (const button of ['#next', '#back', '#new-batch', '#open-scroll', '#home']) {
        await expect(page.locator(button)).toBeInViewport({ ratio: 1 });
        await page.locator(button).click({ trial: true });
      }
      await page.locator('#signs [data-layer=aside]').click();
      await page.locator('.record').first().click();
      await expect(page.locator('.trail')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    });
  }
}
