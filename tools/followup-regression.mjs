// Run each check from the app root in a fresh Playwright browser context.
import assert from "node:assert/strict";

export const checks = {
  async N16(page) {
    await page.locator("#applyPolicy").click();
    await page.locator("#advance").click();
    await page.locator("#saveCurrent").click();
    await page.locator("#seed").fill("99");
    await page.locator("#prepare").click();
    await page.locator("#applyPolicy").click();
    await page.locator("#saveCurrent").click();
    await page.waitForFunction(() => document.querySelectorAll("#savedPolicies option").length === 2);
    await page.locator("#replayPolicy").click();
    assert.equal(await page.locator("#seed").inputValue(), "99");
  },
};
