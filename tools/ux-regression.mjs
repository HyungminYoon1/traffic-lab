// Playwright checks. Supply a fresh page at the app root for each case.
// W09 uses a context where localStorage writes throw QuotaExceededError.
import assert from "node:assert/strict";

export const checks = {
  async W09(page) {
    await page.locator('#policyGap').selectOption('2.2');
    await page.locator('#applyPolicy').click();
    await page.locator('#advance').click();
    await page.locator('#saveCurrent').click();
    await page.locator('#status').filter({hasText:/저장|Storage/}).waitFor();
    const message = await page.locator('#status').innerText();
    assert.match(message,/저장 공간/);
    assert.doesNotMatch(message,/setItem|Storage/);
    assert.match(await page.locator('#savedCount').innerText(),/0 \/ 10/);
    assert.ok(await page.locator('#exportCurrent').isEnabled());
  }
};
