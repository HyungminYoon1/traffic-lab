// Run each check with a fresh Playwright page at the app root.
import assert from "node:assert/strict";

export const checks = {
  async R02(page) {
    const other = await page.context().newPage();
    await other.goto(page.url());
    await page.bringToFront();
    for (const seed of ["41", "42"]) {
      await page.locator("#seed").fill(seed);
      await page.locator("#seed").press("Enter");
      await page.locator("#applyPolicy").click();
      await page.locator("#saveCurrent").click();
      await page.waitForFunction(n => document.querySelector("#savedCount").innerText.startsWith(n), String(+seed - 40));
    }
    await other.bringToFront();
    await other.waitForTimeout(220);
    assert.match(await other.locator("#savedCount").innerText(), /2 \/ 10/);
    await other.locator("#clearPolicies").click();
    const modal = other.locator("dialog[open]");
    assert.match(await modal.innerText(), /2개/);
    await page.locator("#deletePolicy").click();
    await page.waitForFunction(() => document.querySelector("#savedCount").innerText.startsWith("1"));
    await modal.getByRole("button", { name: "전체 삭제" }).click();
    await other.reload();
    assert.match(await other.locator("#savedCount").innerText(), /1 \/ 10/);
    await other.locator("#clearPolicies").click();
    await other.keyboard.press("Escape");
    await other.reload();
    assert.match(await other.locator("#savedCount").innerText(), /1 \/ 10/);
    await other.locator("#clearPolicies").click();
    await modal.getByRole("button", { name: "전체 삭제" }).click();
    await page.waitForFunction(() => document.querySelector("#savedCount").innerText.startsWith("0"));
    await other.close();
  },
  async R07(page) {
    await page.locator('#road').first().focus();
    await page.evaluate(() => {
      window.consumed = [];
      window.addEventListener("keydown", event => {
        if (event.key === "ArrowLeft" || event.code === "KeyR") window.consumed.push(event.defaultPrevented);
      });
    });
    await page.keyboard.press("Alt+ArrowLeft");
    await page.keyboard.press("Control+ArrowLeft");
    await page.keyboard.press("Meta+ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    assert.deepEqual(await page.evaluate(() => window.consumed), [false, false, false, true]);
  },
  async R11(page) {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() { throw new DOMException("Storage disabled", "SecurityError"); }
      });
    });
    await page.reload();
    const note = page.locator("#status");
    assert.ok(await note.isVisible());
    const message = await note.innerText();
    assert.match(message, /이 탭|이번 탭|저장.*(차단|불가|없습니다|못)/);
    assert.doesNotMatch(message, /전체 삭제/);
  },
  async R16(page) {
    const links = page.locator('a[href="https://hyungminyoon1.github.io/web-lab/"]');
    assert.ok(await links.count() > 0);
    for (const link of await links.all()) {
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.match(await link.getAttribute("rel"), /noopener/);
      assert.match(await link.getAttribute("aria-label"), /새 탭/);
    }
    const popup = page.waitForEvent("popup");
    await links.first().click();
    const gallery = await popup;
    await gallery.waitForURL("https://hyungminyoon1.github.io/web-lab/");
    assert.ok(await gallery.locator("#catalog-search").isVisible());
    assert.equal(await gallery.evaluate(() => window.opener), null);
    await gallery.close();
  },
};
