// Render real extension screens using only synthetic fixtures in an isolated profile.
// Run from the repository root after building or extracting the release ZIP.
import assert from "node:assert/strict"
import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import JSZip from "jszip"
import { chromium } from "playwright-core"
import { PNG } from "pngjs"
import XLSX from "xlsx"

const dir = path.resolve(process.argv[2] || "build/chrome-mv3-prod")
const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json")))
const output = process.argv[3] || path.join("build", "store", manifest.version)
const ctx = await chromium.launchPersistentContext("", {
  headless: true,
  channel: "chromium",
  executablePath: process.env.CHROMIUM_PATH,
  viewport: { width: 1160, height: 635 },
  deviceScaleFactor: 1,
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir]
})
const logo =
  "data:image/png;base64," +
  fs
    .readFileSync(
      dir +
        "/" +
        JSON.parse(fs.readFileSync(dir + "/manifest.json")).icons["128"]
    )
    .toString("base64")
const server = http.createServer()
try {
  const worker =
    ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"))
  const url =
    "chrome-extension://" + new URL(worker.url()).host + "/tabs/preview.html"
  const page = await ctx.newPage(),
    layout = await ctx.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  await layout.setViewportSize({ width: 1280, height: 800 })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  for (const locale of ["en", "zh_CN"]) {
    const zh = locale === "zh_CN",
      s = (en, cn) => (zh ? cn : en)
    const out = path.join(output, locale)
    fs.mkdirSync(out, { recursive: true })
    const categories = [
      s("Planning", "策划"),
      s("Reports", "报告"),
      s("Events", "活动")
    ]
    await worker.evaluate(
      (settings) =>
        chrome.storage.local.set({ directpreview_settings: settings }),
      { locale, categories }
    )
    const report = s("Trail report", "步道调研报告") + ".pdf"
    const roster = s("Hiking calendar", "徒步日程") + ".xlsx"
    const word = s("Weekend guide", "周末出行指南") + ".docx"
    const staff = s("Field notes", "观察笔记") + ".docx"
    const places = s(
      [
        "Willow Creek",
        "Lake Trail",
        "Pine Ridge",
        "Stone Bridge",
        "Fern Hollow",
        "Eagle Pass",
        "Cedar Loop",
        "Windy Hill",
        "River Bend",
        "Aspen Grove"
      ],
      [
        "溪柳谷",
        "湖畔步道",
        "松岭",
        "石桥",
        "蕨谷",
        "鹰嘴岭",
        "杉林环线",
        "风车山",
        "碧水湾",
        "白杨林"
      ]
    )
    const workbook = XLSX.utils.book_new()
    const rows = Array.from({ length: 240 }, (_, i) => [
      places[i % 10],
      "2026-" +
        String(12 - Math.floor(i / 20)).padStart(2, "0") +
        "-" +
        String(21 - (i % 20)).padStart(2, "0"),
      s(["North", "South", "East"], ["北区", "南区", "东区"])[i % 3],
      (3.5 + ((i * 3.7) % 12)).toFixed(1) + " km",
      s(
        ["Easy", "Moderate", "Easy", "Moderate", "Advanced"],
        ["轻松", "适中", "轻松", "适中", "进阶"]
      )[i % 5],
      String((i % 11) + 4)
    ])
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet(rows),
      s("Day hikes", "单日徒步")
    )
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["Overnight", 12]]),
      s("Overnight", "露营")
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
    const line = (text, sz, color, bold = false) =>
      '<w:p><w:pPr><w:spacing w:after="270"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Segoe UI" w:eastAsia="Microsoft YaHei"/>' +
      (bold ? "<w:b/>" : "") +
      '<w:sz w:val="' +
      sz +
      '"/><w:color w:val="' +
      color +
      '"/></w:rPr><w:t>' +
      text +
      "</w:t></w:r></w:p>"
    doc.file(
      "word/document.xml",
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        line(
          s("FIELD GUIDE    /    WEEKEND  03", "山野手册    /    周末计划  03"),
          21,
          "146E65",
          true
        ) +
        line(
          s("A weekend at Willow Creek", "溪柳谷的周末"),
          47,
          "152F47",
          true
        ) +
        line(
          s(
            "A quiet loop through the pines, with a stop by the lake for lunch. Bring a notebook for the afternoon walk.",
            "沿松林环线出发，中午在湖边野餐。记得带上笔记本，记录午后步道上的新发现。"
          ),
          26,
          "455872"
        ) +
        line(
          s("Saturday  ·  The lakeside trail", "周六  ·  湖畔步道"),
          31,
          "146E65",
          true
        ) +
        line(
          s(
            "09:00    Meet at the visitor center by the wooden bridge.",
            "09:00    木桥旁的游客中心集合，领取路线图。"
          ),
          25,
          "253B50"
        ) +
        line(
          s(
            "10:30    Turn east at the fork and follow the creek to the lake.",
            "10:30    在岔路口转向东侧，沿溪流走到湖畔。"
          ),
          25,
          "253B50"
        ) +
        line(
          s(
            "12:00    Picnic on the north shore, then return via Pine Ridge.",
            "12:00    北岸野餐，沿松岭返回营地。"
          ),
          25,
          "253B50"
        ) +
        line(
          s("Sunday  ·  Birdwatching", "周日  ·  林间观鸟"),
          31,
          "146E65",
          true
        ) +
        '<w:sectPr><w:pgSz w:w="10800" w:h="14800"/><w:pgMar w:top="720" w:right="850" w:bottom="720" w:left="850"/></w:sectPr></w:body></w:document>'
    )
    const bytes = await doc.generateAsync({ type: "nodebuffer" })
    await layout.setContent(`<style>@page{size:640px 760px;margin:0}*{box-sizing:border-box}body{margin:0;font:18px "Segoe UI","Microsoft YaHei";color:#133e45;-webkit-print-color-adjust:exact}.cover{background:#fcfcf7;position:relative;height:760px;padding:38px 40px}b{font-size:15px;color:#11716e;letter-spacing:2px}h1{font:700 44px/1.1 "Segoe UI","Microsoft YaHei";letter-spacing:-1px;margin:12px 0}p{margin:18px 0}svg{margin:8px 0 28px;display:block;width:100%}em{display:inline-block;width:32%;font-style:normal;color:#176761}strong{font-size:29px;display:block}</style>
    <div class=cover><b>FIELD NOTES &nbsp; / &nbsp; 04</b><h1>${s("Willow Creek trails", "溪柳谷步道调研")}</h1>
    <svg viewBox="0 0 560 207"><rect width="560" height="207" rx="6" fill="#c5e8eb"/><circle cx="398" cy="64" r="40" fill="#ffcd7a"/><path d="M0 122 68 83 113 96 184 47 234 88 262 69 348 121 445 87 560 137V207H0" fill="#7fb6b4"/><path d="M0 128 105 88 214 141 322 115 377 128 476 74 560 106V207H0" fill="#388486"/><path d="M0 125Q135 175 337 142L560 144V207H0" fill="#95d5d3"/><path d="M0 94 Q94 111 190 164L368 207H0M560 88L360 168 252 207H560" fill="#16565a"/><g fill="#0e434b">${Array.from(
      { length: 25 },
      (_, i) => {
        const x = i < 13 ? i * 12 : 560 - (i - 12) * 11
        const y = (i < 13 ? 125 : 108) + (i % 13) * 4
        return (
          '<path d="M' +
          x +
          " " +
          y +
          "l9 -" +
          (31 + (i % 3) * 12) +
          " 9 " +
          (31 + (i % 3) * 12) +
          'z"/>'
        )
      }
    ).join(
      ""
    )}</g><path d="M198 150h94m-37 9h80m-79 14h42" stroke="white" stroke-width="2"/></svg>
    <em><strong>12</strong>${s("Trails", "步道")}</em><em><strong>86 km</strong>${s("Total length", "总里程")}</em><em><strong>4</strong>${s("Trailheads", "出发点")}</em>
    <h2>${s("Route highlights", "路线亮点")}</h2><p>${s("Follow the river to the lake, then head west for a panoramic view of the valley.", "沿河谷行至湖畔，向西登上观景台，一览山谷全貌。")}</p></div>`)
    const pdf = await layout.pdf({
      preferCSSPageSize: true,
      printBackground: true
    })
    const file = (name, buffer) => ({
      name,
      buffer,
      mimeType: "application/octet-stream"
    })
    await page.setViewportSize({ width: 1160, height: 635 })
    await page.goto(url)
    const $ = (q) => page.locator(q)
    const load = (...files) => $("input[type=file]").setInputFiles(files)
    const tag = async (idx) => {
      await $(".tag-control select").selectOption("c:" + categories[idx])
      await $(".entry.current small span").waitFor()
    }
    const book = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" })
    await load(
      file(staff, bytes),
      file(s("Route map", "路线图") + ".pdf", pdf),
      file(s("Packing list", "物品清单") + ".xlsx", book),
      file(word, bytes)
    )
    await $(".docx").first().waitFor()
    await tag(0)
    await $(".reader-head .tag-control + button").click()
    await $(".reader-head .starred").waitFor()
    await load(file(roster, book))
    await $(".sheet-tools").waitFor()
    await tag(2)
    await load(file(report, pdf))
    await $("canvas.opacity-100").first().waitFor()
    await tag(1)
    const snap = async (loc = page) =>
      "data:image/png;base64," +
      (await loc.screenshot({ animations: "disabled" })).toString("base64")
    await page.mouse.move(1, 1)
    await $(".reader-head .tag-control + button").click()
    await $(".reader-head .starred").waitFor()
    await $(".reader-head button").first().click()
    await page.setViewportSize({ width: 790, height: 660 })
    await $(".library").waitFor({ state: "hidden" })
    await $("canvas.opacity-100").first().waitFor()
    await page.mouse.move(1, 1)
    const cover = await snap()
    await page.setViewportSize({ width: 1160, height: 615 })
    await $(".reader-head button").first().click()
    server.removeAllListeners("request")
    server.on("request", (req, res) => {
      if (req.url === "/report.pdf") {
        res.writeHead(200, { "Content-Type": "application/pdf" })
        res.end(pdf)
        return
      }
      res.writeHead(200, { "Content-Type": "text/html;charset=utf-8" })
      res.end(
        `<style>body{margin:0;background:white;font-family:"Segoe UI","Microsoft YaHei";color:#1b3153}article{width:326px;padding:25px 23px;box-sizing:border-box}b{display:block;font-size:17px;margin-bottom:14px}div{display:flex;align-items:center;border-top:1px solid #e5ebf4;padding:16px 0 3px}a{font-weight:500;color:#163767;font-size:17px;text-decoration:none;margin:0 auto 0 12px}i{font:bold 11px Arial;background:#ffeaea;color:#c33437;padding:11px 6px;border-radius:5px}</style><article><b>${s("Attachments", "附件")}</b><div><i>PDF</i><a href="/report.pdf">${report}</a></div></article>`
      )
    })
    const web = await ctx.newPage()
    await web.goto("http://127.0.0.1:" + server.address().port)
    await web.locator(".dp-preview-btn").hover()
    const eye = await snap(web.locator("article"))
    await web.close()
    const frame = async (index, title, sub, color, bg, content) => {
      await layout.setContent(
        `<!doctype html><html><style>*{box-sizing:border-box}body{width:1280px;height:800px;overflow:hidden;position:relative;margin:0;background:${bg};color:#12243e;font:20px "Segoe UI","Microsoft YaHei",sans-serif}header{position:absolute;top:48px;left:58px;display:flex;align-items:center;font-weight:650;gap:12px;font-size:25px;letter-spacing:-.6px}header img{width:40px}h1{font-size:48px;letter-spacing:${zh ? 0 : -1.6}px;line-height:1.18;margin:0 0 14px}p{color:#435571;font-size:23px;line-height:1.52;margin:0}main{position:absolute;left:58px;top:43px}.screen{position:absolute;border-radius:14px;box-shadow:0 22px 64px #112b531a,0 2px 5px #112b530d;outline:1px solid #0c2e5117}strong{color:${color}}.arc{position:absolute;border:1px solid ${color}22;border-radius:50%;width:810px;height:810px;right:-200px;bottom:-320px;box-shadow:0 0 0 56px ${color}09,0 0 0 112px ${color}08,0 0 0 168px ${color}06}.other header{left:auto;right:58px;top:56px}.other h1{font-size:43px;margin-bottom:7px}.other p{font-size:21px}.other main{top:34px}</style><body class="${index === 1 ? "" : "other"}"><div class=arc></div><header><img src="${logo}">DirectPreview</header><main style="${index === 1 ? "top:170px;width:375px;" : ""}"><h1>${title}</h1><p>${sub}</p></main>${content}</body></html>`
      )
      await layout.evaluate(() =>
        Promise.all(Array.from(document.images, (img) => img.decode()))
      )
      const png = PNG.sync.read(await layout.screenshot())
      assert.equal(png.width, 1280)
      assert.equal(png.height, 800)
      fs.writeFileSync(
        out + "/0" + index + ".png",
        PNG.sync.write(png, { colorType: 2 })
      )
    }
    await frame(
      1,
      s(
        "Preview before<br>you <strong>download</strong>",
        "先预览，<br>再决定<strong>要不要存</strong>"
      ),
      s(
        "Click the eye beside a link to<br>open a PDF, Word file or Excel<br>sheet in Chrome.",
        "点击链接旁的眼睛图标，<br>在 Chrome 里直接查看<br>PDF、Word 和 Excel。"
      ),
      "#1457db",
      "#eaf1ff",
      `<img class=screen style="top:70px;left:449px;width:790px" src="${cover}"><img class=screen style="top:494px;left:58px;width:336px" src="${eye}"><svg style="position:absolute;left:362px;top:598px;filter:drop-shadow(1px 3px 3px #29426d44)" width="44" height="50" viewBox="0 0 44 50"><path fill="#15253b" stroke="white" stroke-width="3" d="M3 3L36 26L22 28L30 44L21 48L14 31L3 41Z"/></svg>`
    )
    await $(".entry-open").getByText(roster, { exact: true }).click()
    await $(".sheet-tools input").fill(s("North", "北区"))
    await $("td.matched").first().waitFor()
    await $("thead button").nth(1).click()
    await page.mouse.move(1, 1)
    const sheet = await snap()
    await frame(
      2,
      s(
        "Find the <strong>right rows</strong>",
        "从大表里<strong>找到所需的行</strong>"
      ),
      s(
        "Search across columns, filter by value and sort your results.",
        "全表搜索、按列筛选，再按需要排序。"
      ),
      "#087255",
      "#e1f6ef",
      `<img class=screen style="top:156px;left:60px" src="${sheet}">`
    )
    await $(".entry-open").getByText(word, { exact: true }).click()
    await $(".doc-search input").fill(s("trail", "步道"))
    await $("mark.dp-search-hit").first().waitFor()
    await $(".library-tabs button").last().click()
    await page.mouse.move(1, 1)
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    )
    const docs = await snap()
    await frame(
      3,
      s(
        "Keep <strong>favorites</strong> close",
        "常看的文件，<strong>收藏起来</strong>"
      ),
      s(
        "Reopen files from local history and search inside your documents.",
        "从本机历史重新打开文件，在文档里搜索关键词。"
      ),
      "#6544b6",
      "#f1edff",
      `<img class=screen style="top:156px;left:60px" src="${docs}">`
    )
    console.log(out, fs.readdirSync(out))
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open("DirectPreviewDB")
          r.onsuccess = () => {
            const tx = r.result.transaction("files", "readwrite")
            tx.objectStore("files").clear()
            tx.oncomplete = () => {
              r.result.close()
              resolve()
            }
            tx.onerror = reject
          }
        })
    )
  }
  assert.deepEqual(errors, [])
} finally {
  server.close()
  await ctx.close()
}
