// Origin guard and recovery for the NVDA walk harness.

import type { Page } from "@playwright/test";

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function usableOrigin(url: string): string | undefined {
  try {
    const origin = new URL(url).origin;
    return origin === "null" ? undefined : origin;
  } catch {
    return undefined;
  }
}

export interface LeftAppRecovery {
  leftUrl: string;
  returned: boolean;
  error?: string;
}

/** Detect a walk that accidentally activated an external link, then try to
 * return to the walk URL before the next step. The transcript marker is added
 * by the caller; this helper only performs the navigation recovery. */
export async function recoverIfLeftApp(
  page: Page,
  walkUrl: string | undefined,
): Promise<LeftAppRecovery | undefined> {
  if (walkUrl === undefined) return undefined;
  const expectedOrigin = usableOrigin(walkUrl);
  const currentOrigin = usableOrigin(page.url());
  // An opaque or unparseable current origin (`about:blank`, a browser error
  // page) is still outside the walk's origin. Only the local iframe walk has
  // no homeUrl, and this guard is deliberately disabled there.
  if (expectedOrigin === undefined || currentOrigin === expectedOrigin) {
    return undefined;
  }

  const leftUrl = page.url();
  const errors: string[] = [];
  try {
    await page.goBack({ timeout: 10_000, waitUntil: "domcontentloaded" });
  } catch (cause) {
    errors.push(`goBack: ${errorMessage(cause)}`);
  }
  if (usableOrigin(page.url()) !== expectedOrigin) {
    try {
      await page.goto(walkUrl, {
        timeout: 30_000,
        waitUntil: "domcontentloaded",
      });
    } catch (cause) {
      errors.push(`goto walk URL: ${errorMessage(cause)}`);
    }
  }

  const returned = usableOrigin(page.url()) === expectedOrigin;
  if (returned) {
    try {
      await page
        .locator("main")
        .first()
        .waitFor({ state: "visible", timeout: 10_000 });
    } catch (cause) {
      errors.push(`main after return: ${errorMessage(cause)}`);
    }
  }
  return {
    leftUrl,
    returned,
    ...(errors.length === 0 ? {} : { error: errors.join("; ") }),
  };
}
