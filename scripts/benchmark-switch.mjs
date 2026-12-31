import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { chromium } from "playwright-core"
import XLSX from "xlsx"

const dir = path.resolve(process.argv[2] || "build/chrome-mv3-prod")
const count = Number(process.argv[3] || 10000)
const rounds = Number(process.argv[4] || 5)
assert.ok(Number.isInteger(count) && count > 0 && count <= 1000000)
assert.ok(Number.isInteger(rounds) && rounds > 0 && rounds % 2)
function workbook(name, n) {
  const book = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet(
    Array.from({ length: n }, (_, i) => [
      name + "-" + (i + 1),
      "上海",
      3000 + i,
      "2026-12-31",
      "已结算",
      "技术服务",
      "张三",
      "备注"
    ])
  )
  XLSX.utils.book_append_sheet(book, sheet, "明细")
  return {
    name: name + ".xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" })
  }
}
const files = [workbook("orders", count), workbook("summary", 12)]
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  executablePath: process.env.CHROMIUM_PATH,
  viewport: { width: 1280, height: 800 },
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir]
})
try {
  const worker =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent("serviceworker", { timeout: 30000 }))
  await worker.evaluate(() =>
    chrome.storage.local.set({ directpreview_settings: { locale: "zh_CN" } })
  )
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto(
    "chrome-extension://" + new URL(worker.url()).host + "/tabs/preview.html"
  )
  await page.locator("input[type=file]").setInputFiles(files)
  await page.getByText("summary-1", { exact: true }).first().waitFor()
  // Start at the trusted input event in the page, exclude automation actionability checks.
  // Require the expected cell to be on screen and wait one more frame for painting.
  async function measure(target, expected) {
    await page.evaluate((expected) => {
      window.sample = null
      document.addEventListener(
        "click",
        (event) => {
          if (!event.isTrusted) throw Error("Expected a real click")
          const start = event.timeStamp
          function visible() {
            const td = document.querySelector("tbody td")
            if (td?.textContent !== expected) return false
            const r = td.getBoundingClientRect()
            return (
              r.width > 0 &&
              r.height > 0 &&
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              r.left >= 0 &&
              r.right <= innerWidth &&
              td.contains(document.elementFromPoint(r.left + 5, r.top + 5))
            )
          }
          function check() {
            if (visible())
              requestAnimationFrame(() => {
                if (visible())
                  window.sample =
                    Math.round((performance.now() - start) * 10) / 10
                else requestAnimationFrame(check)
              })
            else requestAnimationFrame(check)
          }
          requestAnimationFrame(check)
        },
        { capture: true, once: true }
      )
    }, expected)
    await target.click()
    await page.waitForFunction(() => window.sample !== null)
    return page.evaluate(() => window.sample)
  }
  const open = (name) =>
    measure(
      page.locator("aside").getByText(name + ".xlsx", { exact: true }),
      name + "-1"
    )
  const first = await open("orders")
  const back = [],
    clear = []
  console.log({ first })
  for (let i = 0; i < rounds; i++) {
    await open("summary")
    back.push(await open("orders"))
    const query = page.getByPlaceholder(/全局搜索/)
    await query.fill("orders-" + count)
    await page.waitForFunction(
      (n) => document.querySelector("tbody td")?.textContent === "orders-" + n,
      count
    )
    const button = page.getByRole("button", { name: "清除筛选", exact: true })
    clear.push(await measure(button, "orders-1"))
    assert.equal(await query.inputValue(), "")
    console.log({ back: back.at(-1), clear: clear.at(-1) })
  }
  assert.deepEqual(errors, [])
  const median = (times) =>
    [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)]
  const result = {
    count,
    rounds,
    first,
    back,
    clear,
    medianBack: median(back),
    medianClear: median(clear)
  }
  fs.writeFileSync(
    path.join("build", path.basename(dir) + "-switch-" + count + ".json"),
    JSON.stringify(result, null, 2)
  )
  console.log(result)
} finally {
  await ctx.close()
}
