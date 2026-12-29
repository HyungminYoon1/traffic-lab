// Run each check on a freshly loaded app in an isolated Playwright context.
import assert from "node:assert/strict";

export const checks = {
  async K07(page) {
    await page.fill("#seed","4");
    await page.press("#seed","Enter");
    await page.selectOption("#policySpeed","60");
    await page.click("#applyPolicy");
    await page.click("#saveCurrent");
    await page.waitForFunction(() => document.querySelector("#savedPolicies").value !== "");
    await page.click("#reset");
    await page.selectOption("#policySpeed","120");
    await page.click("#applyPolicy");
    await page.click("#advance");
    const prompts = [];
    page.removeAllListeners("dialog");
    page.on("dialog", d => { prompts.push(d.message()); return d.dismiss(); });
    await page.click("#replayPolicy");
    assert.equal(prompts.length,1);
    assert.equal(await page.innerText("#time"),"10.0");
    assert.match(await page.innerText("#activePolicy"),/120 km/);
    await page.click("#saveCurrent");
    await page.waitForFunction(() => document.querySelectorAll("#savedPolicies option").length === 2);
    await page.click("#replayPolicy");
    assert.equal(prompts.length,1);
    assert.equal(await page.innerText("#time"),"0.0");
  },
  async J09(page) {
    const prompts = [];
    page.removeAllListeners("dialog");
    page.on("dialog", d => { prompts.push(d.message()); return d.dismiss(); });
    await page.fill("#seed", "4");
    await page.locator("#seed").press("Enter");
    await page.selectOption("#policySpeed","60");
    await page.selectOption("#policyGap","2.2");
    await page.click("#applyPolicy");
    await page.click("#advance");
    await page.click("#freeMode");
    assert.equal(prompts.length, 1);
    assert.equal(await page.innerText("#time"), "10.0");
    assert.ok(await page.isEnabled("#saveCurrent"));
    assert.ok(await page.isEnabled("#exportCurrent"));
    await page.click("#saveCurrent");
    await page.waitForFunction(() => document.querySelector("#savedPolicies").value !== "");
    await page.click("#freeMode");
    assert.equal(prompts.length, 1);
    assert.equal(await page.getAttribute("#freeMode","aria-pressed"),"true");
  },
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
