import assert from "node:assert/strict"
import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import JSZip from "jszip"
import { chromium } from "playwright-core"
import XLSX from "xlsx"

const dir = path.resolve(process.argv[2] || "build/chrome-mv3-prod")
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir]
})
// Minimal single-piece UTF-16 Word fixture in an OLE container.
function legacyWord() {
  const body = "Legacy Word 旧版文档\r"
  const stream = Buffer.alloc(4096)
  stream.writeUInt16LE(0xa5ec, 0)
  stream.writeUInt32LE(1024, 0x18)
  stream.writeUInt32LE(body.length, 0x4c)
  stream.write(body, 1024, "utf16le")
  const table = Buffer.alloc(4096)
  table[0] = 2
  table.writeUInt32LE(16, 1)
  table.writeUInt32LE(body.length, 9)
  table.writeUInt32LE(1024, 15)
  const cfb = XLSX.CFB.utils.cfb_new()
  XLSX.CFB.utils.cfb_add(cfb, "WordDocument", stream)
  XLSX.CFB.utils.cfb_add(cfb, "0Table", table)
  return XLSX.CFB.write(cfb, { type: "buffer" })
}
const errors = []
const page = await ctx.newPage()
page.setDefaultTimeout(30000)
page.on("pageerror", (err) => {
  errors.push(err.message)
  console.error(err)
})
page.on("console", (msg) => {
  if (msg.type() === "error") console.error(msg.text().slice(0, 500))
})
const $ = (selector) => page.locator(selector)
const click = (selector) => $(selector).click()
const title = (selector, text) => click(selector + ' [title="' + text + '"]')
const snap = (name) => page.screenshot({ path: "build/" + name + ".png" })
const file = (name, buffer) => ({
  name,
  buffer,
  mimeType: "application/octet-stream"
})
const load = (...files) => $("input[type=file]").setInputFiles(files)
let server
try {
  const worker =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent("serviceworker", { timeout: 15000 }))
  const locales = fs.readdirSync(path.join(dir, "_locales"))
  assert.equal(locales.length, 10)
  for (const locale of locales) {
    const messages = JSON.parse(
      fs.readFileSync(
        path.join(dir, "_locales", locale, "messages.json"),
        "utf8"
      )
    )
    for (const key of ["extName", "extShortName"])
      assert.equal(messages[key].message, "DirectPreview")
  }
  assert.equal(
    await worker.evaluate(() => chrome.runtime.getManifest().name),
    "DirectPreview"
  )
  console.log("PASS name, short name in all 10 locales and running extension")
  const url =
    "chrome-extension://" + new URL(worker.url()).host + "/tabs/preview.html"
  await worker.evaluate(() =>
    chrome.storage.local.set({ directpreview_settings: { locale: "zh_CN" } })
  )
  await page.goto(url)
  await page.getByText("最近文件").waitFor()
  await snap("welcome")
  const book = XLSX.utils.book_new()
  const data = Array.from({ length: 1200 }, (_, r) => [
    "项目 " + (r + 1),
    r + 1,
    "华东",
    "上海",
    "2026-12-31",
    "已完成",
    "文档服务",
    "备注"
  ])
  data[0][30] = "最后一列"
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data), "项目明细")
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([["汇总", 42]]),
    "汇总表"
  )
  const excel = file(
    "年度项目明细.xlsx",
    XLSX.write(book, { type: "buffer", bookType: "xlsx" })
  )
  await load(excel)
  await $("tbody td").first().waitFor()
  assert.ok((await $("tbody tr").count()) < 60)
  await snap("sheet")
  await $(".sheet-tools input").fill("最后一列")
  await $(".sheet-scroll td.matched").waitFor()
  assert.ok(
    await $(".sheet-scroll td.matched").evaluate(
      (el) => el.getBoundingClientRect().right <= innerWidth
    )
  )
  await title(".sheet-tools", "清除筛选")
  await $(".sheet-scroll").evaluate((el) => (el.scrollLeft = 0))
  await page.getByText("项目 1", { exact: true }).waitFor()
  await $(".sheet-scroll").evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await page.getByText("项目 1200", { exact: true }).waitFor()
  await $(".sheet-scroll").evaluate((el) => {
    el.scrollTop = 0
    el.scrollLeft = el.scrollWidth
  })
  await page.getByText("最后一列").waitFor()
  await $(".sheet-scroll").evaluate((el) => {
    el.scrollLeft = 0
  })
  // Wait for column A to be remounted after a horizontal virtual scroll.
  await $('thead th[aria-colindex="2"] input').fill("项目 1200")
  await page.waitForFunction(
    () => document.querySelector("tbody td")?.textContent === "项目 1200"
  )
  await title(".sheet-tools", "清除筛选")
  await $('thead th[aria-colindex="3"] button').click()
  await $('thead th[aria-colindex="3"] button').click()
  await page.waitForFunction(
    () => document.querySelector("tbody td")?.textContent === "项目 1200"
  )
  await $("tbody td").first().click()
  assert.match(await $(".sheet-value").innerText(), /A1200/)
  await page.keyboard.press("Escape")
  await $(".sheet-value").waitFor({ state: "detached" })
  await $(".sheet-tools input").fill("华东")
  await $(".sheet-scroll td.matched").first().waitFor()
  await $(".sheet-scroll").evaluate((el) => (el.scrollTop = 3000))
  await page.getByText("项目 1100", { exact: true }).waitFor()
  await $(".sheet-tabs button").last().click()
  await page.getByText("汇总", { exact: true }).waitFor()
  await $(".sheet-tabs button").first().click()
  await page.getByText("项目 1100", { exact: true }).waitFor()
  assert.equal(await $(".sheet-tools input").inputValue(), "华东")
  assert.equal(
    await $("thead th[aria-sort=descending] button").innerText(),
    "B"
  )
  assert.equal(await $(".sheet-scroll").evaluate((el) => el.scrollTop), 3000)
  await $(".sheet-tabs button").last().click()
  console.log(
    "PASS offscreen hit, close cell details, retained sort, query and scroll position"
  )
  await page.getByText("汇总", { exact: true }).waitFor()
  await title("main", "收藏")
  await $(".reader-head .starred").waitFor()
  await title("main", "重命名")
  await $(".name-group input").fill("预算 2026")
  await page.keyboard.press("Enter")
  await page.getByText("预算 2026.xlsx", { exact: true }).first().waitFor()
  await $(".tag-control select").selectOption("+")
  await $(".tag-control input").fill("工作")
  await page.keyboard.press("Enter")
  await $(".entry small span").waitFor()
  await page.reload()
  await $(".reader-head .starred").waitFor()
  await $("tbody td").first().waitFor()
  await title(".library", "设置")
  await $("#locale-select").selectOption("en")
  await $("#locale-select").selectOption("zh_CN")
  await page.getByText("护眼绿", { exact: true }).click()
  await snap("settings")
  await page.getByText("默认", { exact: true }).click()
  await page.keyboard.press("Escape")
  await $("dialog").waitFor({ state: "detached" })
  await $("tbody td").first().waitFor()
  console.log(
    "PASS grid, sort, filters, sheet switch, favorite, rename, category, reload, settings"
  )
  const doc = new JSZip()
  doc.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  )
  doc.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  )
  doc.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello DirectPreview Hello</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>'
  )
  const word = file(
    "预览示例.doc",
    await doc.generateAsync({ type: "nodebuffer" })
  )
  const ordinaryZip = new JSZip()
  ordinaryZip.file("note.txt", "word/document.xml xl/workbook.xml")
  await load(
    word,
    file("invalid.pdf", Buffer.from("bad")),
    file(
      "ordinary.xlsx",
      await ordinaryZip.generateAsync({ type: "nodebuffer" })
    )
  )
  await $(".docx-container").getByText("Hello DirectPreview Hello").waitFor()
  assert.match(await $(".toast").innerText(), /成功导入 1 个，失败 2 个/)
  await $(".toast button").click()
  await page.keyboard.press("Control+f")
  await page.keyboard.type("Hello")
  await page.waitForFunction(
    () => document.querySelectorAll("mark.dp-search-hit").length === 2
  )
  await page.keyboard.press("Enter")
  await $('.dp-search-hit-active[data-search-index="1"]').waitFor()
  console.log("PASS partial import, Word format correction, search and next")
  const print = await ctx.newPage()
  await print.setContent(
    Array.from(
      { length: 12 },
      (_, i) =>
        '<div style="break-after:page;padding:70px"><h1>DirectPreview ' +
        (i + 1) +
        "</h1><p>Quarterly financial summary</p></div>"
    ).join("")
  )
  const pdf = await print.pdf()
  await print.close()
  await load(file("季度报告.pdf", pdf), file("季度报告.pdf", pdf))
  await $(".pdf-tools").waitFor()
  await $("canvas.opacity-100").first().waitFor()
  assert.ok((await $("canvas.opacity-100").count()) < 6)
  await $(".page-index").fill("8")
  await page.keyboard.press("Enter")
  await page.waitForFunction(
    () => document.querySelector(".page-index").value === "8"
  )
  await page.getByText("分页", { exact: true }).click()
  await page.getByText("下一页", { exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector(".page-index").value === "9"
  )
  await $('[data-page="9"] canvas.opacity-100').waitFor()
  assert.equal(await $(".reading-area").evaluate((el) => el.scrollTop), 0)
  await $(".doc-search input").fill("Quarterly")
  await $(".dp-pdf-hit-active").first().waitFor()
  await snap("pdf")
  await page.setViewportSize({ width: 390, height: 760 })
  await $(".library").waitFor({ state: "hidden" })
  await snap("narrow")
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  )
  await page.setViewportSize({ width: 1280, height: 800 })
  await $(".library").waitFor()
  await $(".library-tabs button").last().click()
  assert.equal(await $(".entry").count(), 1)
  await $(".library-tabs button").first().click()
  await title(".library", "筛选与排序")
  await $(".filter-options select").first().selectOption("pdf")
  assert.equal(await $(".entry").count(), 2)
  await $(".filter-options select").first().selectOption("")
  await click(".selection input")
  const event = page.waitForEvent("download")
  await title(".selection", "批量下载")
  const zip = await JSZip.loadAsync(fs.readFileSync(await (await event).path()))
  for (const [name, bytes] of Object.entries({
    "季度报告.pdf": pdf,
    "季度报告 (2).pdf": pdf,
    "预览示例.docx": word.buffer,
    "预算 2026.xlsx": excel.buffer
  })) {
    assert.ok(zip.file(name), name)
    assert.ok((await zip.file(name).async("nodebuffer")).equals(bytes))
  }
  assert.equal(Object.keys(zip.files).length, 4)
  await title(".selection", "删除")
  await page.keyboard.press("Escape")
  assert.equal(await $(".entry").count(), 4)
  await title(".selection", "删除")
  await click(".confirm button:last-child")
  await $(".no-files").waitFor()
  console.log(
    "PASS PDF scroll, jump, paging, search, small screen, favorites, ZIP, delete confirmation"
  )
  await load(file("历史文档.doc", legacyWord()))
  await page.getByText("Legacy Word 旧版文档").waitFor()
  console.log("PASS legacy DOC")
  let respondSlowly
  server = http.createServer((req, res) => {
    if (req.url === "/slow.pdf") {
      respondSlowly = () => res.end(pdf)
      res.writeHead(200, { "Content-Type": "application/pdf" })
      res.flushHeaders()
      return
    }
    if (req.url.startsWith("/large.pdf")) {
      res.writeHead(200, {
        "Content-Length": 101 * 1024 * 1024,
        "Content-Type": "application/pdf"
      })
      res.flushHeaders()
      return
    }
    if (req.url.startsWith("/data.pdf")) {
      res.writeHead(200, { "Content-Type": "application/pdf" })
      res.end(pdf)
    } else {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      res.end(
        '<a id="file" href="/data.pdf">测试报告.pdf</a><a href="#">skip</a><a href="/news">文章</a>'
      )
    }
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const web = await ctx.newPage()
  web.setDefaultTimeout(30000)
  await web.goto("http://127.0.0.1:" + server.address().port)
  await web.locator(".dp-preview-btn").waitFor()
  await web.locator("#file").evaluate((el) => (el.href = "/news"))
  await web.locator(".dp-preview-btn").waitFor({ state: "detached" })
  await web.locator("#file").evaluate((el) => {
    el.href = "/download.php"
    el.download = "显式附件.pdf"
    el.textContent = "下载"
  })
  await web.locator(".dp-preview-btn").waitFor()
  await web.locator("#file").evaluate((el) => {
    el.removeAttribute("download")
    el.textContent = "测试报告.pdf"
    el.href = "/news"
  })
  await web.locator(".dp-preview-btn").waitFor({ state: "detached" })
  await web
    .locator("#file")
    .evaluate((el) => (el.href = "/data.pdf?token=" + "a".repeat(2048)))
  const popup = ctx.waitForEvent("page", { timeout: 30000 })
  await web.locator(".dp-preview-btn").click()
  const remote = await popup
  await remote.locator("canvas.opacity-100").first().waitFor({ timeout: 15000 })
  assert.ok(!remote.url().includes("token"))
  assert.equal(
    await remote.locator(".name-group h1").innerText(),
    "测试报告.pdf"
  )
  await remote.reload()
  await remote.locator("canvas.opacity-100").first().waitFor()
  await page.waitForFunction(
    () => document.querySelectorAll(".entry").length === 2
  )
  await web.locator("#file").evaluate((el) => (el.href = "/large.pdf"))
  const failure = ctx.waitForEvent("page", { timeout: 30000 })
  await web.locator(".dp-preview-btn").click()
  const large = await failure
  await large.locator(".toast").waitFor({ timeout: 30000 })
  assert.match(await large.locator(".toast").innerText(), /100MB/)
  await large.close()
  assert.equal(await $(".entry").count(), 2)
  console.log(
    "PASS remote reload without duplicates and oversized response rejection"
  )
  const slow = await ctx.newPage()
  const response = slow.waitForResponse((res) =>
    res.url().endsWith("/slow.pdf")
  )
  await slow.goto(
    url +
      "?url=" +
      encodeURIComponent(
        "http://127.0.0.1:" + server.address().port + "/slow.pdf"
      ) +
      "&name=slow.pdf&type=pdf"
  )
  await response
  await slow.locator(".entry-open").getByText("历史文档.doc").click()
  respondSlowly()
  await slow.locator(".entry-open").getByText("slow.pdf").waitFor()
  await slow.locator(".pending").waitFor({ state: "detached" })
  await slow.getByText("Legacy Word 旧版文档").waitFor()
  await slow.close()
  console.log("PASS slow request cannot replace a newer manual selection")
  await title(".library", "设置")
  await page.getByText("数据", { exact: true }).click()
  await page.getByRole("button", { name: /清空全部历史/ }).click()
  await page.getByRole("button", { name: "取消" }).click()
  assert.equal(await $(".entry").count(), 3)
  await page.getByRole("button", { name: /清空全部历史/ }).click()
  await page.getByRole("button", { name: "确认删除" }).click()
  await $(".no-files").waitFor()
  await remote.locator(".welcome").waitFor()
  console.log("PASS clear history cancel, confirm and sync across tabs")
  await worker.evaluate(() =>
    chrome.storage.local.set({
      directpreview_settings: {
        locale: "zh_CN",
        eyeExcludeSites: ["127.0.0.1"]
      }
    })
  )
  await web.locator(".dp-preview-btn").waitFor({ state: "detached" })
  await page.keyboard.press("Escape")
  await $("dialog").waitFor({ state: "detached" })
  const sameName = "100%20.xlsx"
  await load(file(sameName, excel.buffer))
  await page.getByText("项目 1", { exact: true }).waitFor()
  const next = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    next,
    XLSX.utils.aoa_to_sheet([["完全不同的内容"]]),
    "新文件"
  )
  await load(
    file(sameName, XLSX.write(next, { type: "buffer", bookType: "xlsx" }))
  )
  await page.getByText("完全不同的内容").waitFor()
  const duplicates = page
    .locator(".entry-open")
    .getByText(sameName, { exact: true })
  assert.equal(await duplicates.count(), 2)
  await duplicates.last().click()
  await page.getByText("项目 1", { exact: true }).waitFor()
  await duplicates.first().click()
  await page.getByText("完全不同的内容").waitFor()
  console.log(
    "PASS literal filename and independent cache entries for duplicate names"
  )
  assert.deepEqual(errors, [])
  console.log(
    "PASS dynamic links, preview over HTTP, site exclusions, no uncaught errors"
  )
} catch (e) {
  console.log((await $("body").innerText()).slice(0, 550))
  await snap("failure")
  throw e
} finally {
  server?.close()
  await ctx.close()
}
