import type { Page } from '@playwright/test';
import { expect, test } from './support/mock-api';
import { withSessionCookie } from './session';

/**
 * No page may scroll sideways, at any common screen width. Phones run in the
 * mobile project (touch, mobile viewport), tablets and desktops in the
 * desktop project. Every route is checked with the sample data, so long
 * addresses, amounts, activity entries and the rotation ring are all on
 * screen.
 */

const PHONE_WIDTHS = [320, 360, 375, 390, 414];
const WIDE_WIDTHS = [768, 820, 1024, 1280, 1440];

/** Sample circles (see lib/sample-data.ts). */
const ACTIVE = 'CALLKM364UICPA2XORWCF6Z76EBSSWB6C6RVAIYBG5DP2B5BRVF2XRAT';
const OPEN = 'CA3OVBLDQXNGEPWK7L43PB4DNZBZUPDUNTY3RP3ZACMCL2E5MOSTOWHI';

const ROUTES = [
  '/',
  '/?signin=1',
  '/groups',
  `/groups/${ACTIVE}`,
  `/groups/${OPEN}`,
  `/groups/${OPEN}/join`,
  '/groups/new',
  '/activity',
  '/profile',
];

/** Fail fast on anything that tries to leave the machine (wallet relays, analytics, the RPC). */
async function blockExternalRequests(page: Page, baseURL: string | undefined) {
  await page.route(
    (url) => !!baseURL && !url.href.startsWith(baseURL),
    (route) => route.abort(),
  );
}

/**
 * Elements that stick out of the viewport while their parent doesn't: the
 * ones causing the overflow, not every descendant of them. Elements inside
 * something that clips or scrolls on its own are ignored, since they can't
 * make the page scroll.
 *
 * Animations are paused and checked at several points of their cycle: a
 * rotating element's box grows with the angle (a 300px ring is 424px wide at
 * 45°), so a page can fit at load and overflow a few seconds later.
 */
function findOverflow(page: Page) {
  return page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const outside = (el: Element) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && (box.right > viewport + 0.5 || box.left < -0.5);
    };
    const clipped = (el: Element) => {
      for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
        const { overflowX } = getComputedStyle(node);
        if (overflowX !== 'visible') return true;
      }
      return false;
    };
    const measure = () => {
      const offenders: string[] = [];
      for (const el of document.querySelectorAll('body *')) {
        if (!outside(el) || clipped(el)) continue;
        if (el.parentElement && el.parentElement !== document.body && outside(el.parentElement)) {
          continue;
        }
        const box = el.getBoundingClientRect();
        const name = [el.tagName.toLowerCase(), ...el.classList].join('.');
        offenders.push(`${name} [${Math.round(box.left)}, ${Math.round(box.right)}]`);
      }
      return { scrollWidth: document.documentElement.scrollWidth, offenders };
    };

    const animations = document.getAnimations();
    for (const animation of animations) animation.pause();
    let scrollWidth = 0;
    const offenders = new Set<string>();
    for (let step = 0; step < 8; step++) {
      for (const animation of animations) {
        const { duration, delay = 0 } = animation.effect?.getComputedTiming() ?? {};
        if (typeof duration === 'number' && Number.isFinite(duration)) {
          animation.currentTime = delay + (duration * step) / 8;
        }
      }
      const result = measure();
      scrollWidth = Math.max(scrollWidth, result.scrollWidth);
      // Offenders differ only by position between steps; keep one entry per element.
      for (const offender of result.offenders) offenders.add(offender.replace(/ \[.*\]$/, ''));
    }
    return { scrollWidth, viewport, offenders: [...offenders] };
  });
}

function checkWidths(project: string, widths: number[]) {
  for (const width of widths) {
    test.describe(`${width}px`, () => {
      test.use({ viewport: { width, height: 800 } });

      for (const route of ROUTES) {
        test(`${route} does not scroll sideways`, async ({ page }, testInfo) => {
          test.skip(testInfo.project.name !== project, `runs in the ${project} project`);
          await page.goto(route);
          await expect(page.getByRole('banner')).toBeVisible();
          await expect(page.getByText(/^Loading/)).toHaveCount(0);

          const result = await findOverflow(page);
          expect(result.offenders, `elements sticking out at ${width}px`).toEqual([]);
          expect(result.scrollWidth).toBeLessThanOrEqual(result.viewport);
        });
      }
    });
  }
}

/** The transaction sheet on phones: opened, and showing a failure with its reason. */
function checkSheets(widths: number[]) {
  for (const width of widths) {
    test.describe(`${width}px sheets`, () => {
      test.use({ viewport: { width, height: 800 } });

      test('the create sheet does not scroll sideways', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'mobile', 'runs in the mobile project');
        await page.goto('/groups/new');
        await page.getByRole('main').locator('form button[type="submit"]').click();
        await expect(page.getByRole('dialog')).toBeVisible();

        const result = await findOverflow(page);
        expect(result.offenders).toEqual([]);
        expect(result.scrollWidth).toBeLessThanOrEqual(result.viewport);
      });

      test('a failed join does not scroll sideways', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'mobile', 'runs in the mobile project');
        await page.goto(`/groups/${OPEN}/join`);
        await page.getByRole('button', { name: /confirm & join/i }).click();
        const sheet = page.getByRole('dialog');
        await sheet.getByRole('button', { name: /join circle/i }).click();
        await expect(sheet.getByRole('alert')).toBeVisible();

        const result = await findOverflow(page);
        expect(result.offenders).toEqual([]);
        expect(result.scrollWidth).toBeLessThanOrEqual(result.viewport);
      });
    });
  }
}

test.beforeEach(async ({ page, context, baseURL }) => {
  await blockExternalRequests(page, baseURL);
  // /profile and /groups/new need sign-in (proxy.ts).
  await withSessionCookie(context, baseURL);
});

checkWidths('mobile', PHONE_WIDTHS);
checkWidths('desktop', WIDE_WIDTHS);
checkSheets(PHONE_WIDTHS);
