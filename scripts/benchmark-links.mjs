import assert from "node:assert/strict"
import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import { chromium } from "playwright-core"

const dir = path.resolve(process.argv[2] || "build/chrome-mv3-prod")
const count = 2000
const html = Array.from(
  { length: count },
  (_, i) =>
    '<div><a href="/docs/file-' + i + '.pdf">Document ' + i + ".pdf</a></div>"
).join("")
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html" })
  res.end("<!doctype html><body>" + html + "</body>")
})
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir]
})
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const results = []
  for (let i = 0; i < 3; i++) {
    const page = await ctx.newPage()
    await page.addInitScript((expected) => {
      document.addEventListener("DOMContentLoaded", () => {
        const start = performance.now()
        const observer = new MutationObserver(() => {
          if (document.querySelectorAll(".dp-preview-btn").length !== expected)
            return
          observer.disconnect()
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              window.duration = performance.now() - start
            })
          )
        })
        observer.observe(document.body, { subtree: true, childList: true })
      })
    }, count)
    await page.goto("http://127.0.0.1:" + server.address().port, {
      timeout: 90000
    })
    await page.waitForFunction(() => window.duration, null, { timeout: 90000 })
    assert.equal(await page.locator(".dp-preview-btn").count(), count)
    const ms = await page.evaluate(() => Math.round(window.duration))
    results.push(ms)
    console.log(count, "links", ms, "ms")
    await page.close()
  }
  fs.writeFileSync(
    path.join("build", path.basename(dir) + "-links.json"),
    JSON.stringify({ count, results })
  )
  console.log("Median", results.sort((a, b) => a - b)[1])
} finally {
  server.close()
  await ctx.close()
}
