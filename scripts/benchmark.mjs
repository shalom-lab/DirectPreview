import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { chromium } from "playwright-core"
import XLSX from "xlsx"

const dir = path.resolve(process.argv[2] || "build/chrome-mv3-prod")
const workbook = XLSX.utils.book_new()
const rows = Array.from({ length: 10000 }, (_, i) => [
  `order-${i + 1}`,
  "上海",
  3000 + i,
  "2026-12-31",
  "已结算",
  "技术服务",
  "张三",
  "备注"
])
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "订单")
const file = {
  name: "订单明细.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" })
}
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  executablePath: process.env.CHROMIUM_PATH,
  viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`]
})
try {
  const worker =
    ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"))
  const url =
    "chrome-extension://" + new URL(worker.url()).host + "/tabs/preview.html"
  await worker.evaluate(() =>
    chrome.storage.local.set({ directpreview_settings: { locale: "zh_CN" } })
  )
  const results = []
  for (let i = 0; i < 3; i++) {
    const page = await ctx.newPage()
    page.on("pageerror", (e) => console.error(e))
    await page.goto(url)
    await page.waitForSelector("input[type=file]", { state: "attached" })
    const size = (
      await page
        .locator("script[src]")
        .evaluateAll((nodes) => nodes.map((n) => new URL(n.src).pathname))
    ).reduce((sum, p) => sum + fs.statSync(path.join(dir, p)).size, 0)
    async function measure(action, check) {
      const start = await page.evaluate(() => performance.now())
      await action()
      await page.waitForFunction(check, null, { timeout: 90000 })
      return Math.round(
        (await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve(performance.now()))
              )
            )
        )) - start
      )
    }
    const openMs = await measure(
      () => page.locator("input[type=file]").setInputFiles(file),
      () => document.querySelector("tbody td")?.textContent === "order-1"
    )
    const rendered = await page.locator("tbody tr").count()
    const filterMs = await measure(
      () => page.getByPlaceholder(/全局搜索/).fill("order-10000"),
      () => document.querySelector("tbody td")?.textContent === "order-10000"
    )
    assert.equal(await page.locator("tbody tr").count(), 1)
    const clearMs = await measure(
      () => page.getByPlaceholder(/全局搜索/).fill(""),
      () => document.querySelector("tbody td")?.textContent === "order-1"
    )
    results.push({ openMs, filterMs, clearMs, rendered, size })
    console.log(results.at(-1))
    await page.close()
  }
  const median = (key) => results.map((r) => r[key]).sort((a, b) => a - b)[1]
  console.log(
    "Median",
    Object.fromEntries(Object.keys(results[0]).map((key) => [key, median(key)]))
  )
  fs.writeFileSync(
    path.join("build", path.basename(dir) + "-benchmark.json"),
    JSON.stringify(results, null, 2)
  )
} finally {
  await ctx.close()
}
