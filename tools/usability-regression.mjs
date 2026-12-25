// Run each check on a freshly loaded app in an isolated Playwright context.
import assert from "node:assert/strict";

export const checks = {
  async H15(page) {
    await page.fill("#seed","4");
    await page.press("#seed", "Enter");
    for (const speed of ["60", "120"]) {
      await page.selectOption("#policySpeed", speed);
      await page.click("#applyPolicy");
      await page.click("#saveCurrent");
      await page.click("#reset");
    }
    await page.reload();
    const options = page.locator("#savedPolicies option");
    const labels = await options.allTextContents();
    assert.match(labels[0], /60\s*km\/h/);
    assert.match(labels[1], /120\s*km\/h/);
    await page.selectOption("#savedPolicies", "1");
    await page.click("#deletePolicy");
    assert.match(await page.innerText("dialog[open]"), /120\s*km\/h/);
    await page.keyboard.press("Escape");
    assert.equal(await options.count(), 2);
  },
};
