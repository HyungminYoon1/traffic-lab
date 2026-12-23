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
  async F09(page) {
    await page.locator("#seed").fill("99");
    await page.locator("#prepare").click();
    await page.locator("#applyPolicy").click();
    await page.locator("#saveCurrent").click();
    await page.waitForFunction(() => document.querySelector("#savedCount").innerText.startsWith("1 /"));
    const remove = page.locator("#deletePolicy"), dialog = page.getByRole("dialog");
    await remove.click();
    assert.ok(await dialog.isVisible(), "wait for confirmation");
    assert.match(await dialog.innerText(), /시드 99/);
    await dialog.getByText("취소").click();
    assert.match(await page.locator("#savedCount").innerText(),/^1 /);
    await remove.click();
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.locator("#applyPolicy").click();
    await other.locator("#saveCurrent").click();
    await page.waitForFunction(() => document.querySelector("#savedCount").innerText.startsWith("2 /"));
    await dialog.getByText("선택 삭제").click();
    await page.evaluate(() => navigator.locks?.request("traffic-lab-policies-v1",()=>{}));
    assert.match(await page.locator("#savedCount").innerText(),/^2 /);
    await remove.click();
    await dialog.getByText("선택 삭제").click();
    await page.waitForFunction(() => document.querySelector("#savedCount").innerText.startsWith("1 /"));
    await page.reload();
    assert.doesNotMatch(await page.locator("#savedPolicies").textContent(), /시드 99 /);
    await remove.click();
    await dialog.getByText("선택 삭제").click();
    await page.waitForFunction(() => document.querySelector("#deletePolicy").disabled);
  },
};
