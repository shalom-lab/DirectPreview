import assert from "node:assert/strict"
import fs from "node:fs"
import { test } from "node:test"
import { chromium } from "playwright-core"

import { syncDraft, url } from "./dashboard.mjs"
import { locales, readListing } from "./listing.mjs"

test("offline listing round trip, locked drafts and upload order guard", async () => {
  const listing = readListing(process.argv[2] || "chrome-web-store/1.6.0")
  const browser = await chromium.launch({
    channel: "chromium",
    executablePath: process.env.CHROMIUM_PATH
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  page.on("pageerror", (err) => console.error(err.message))
  const requests = []
  const data = new Map()
  const root = "http://127.0.0.1:38765"
  const local = url.replace("https://chrome.google.com", root)
  const html = `<!doctype html><meta charset=utf-8>
 <div id="lock"></div>
 <button role="combobox" aria-label="语言" onclick="choices.hidden=false">中文 – zh-CN （默认）</button>
 <div hidden id="choices">${locales.map((code) => '<button role="option" onclick="pick(this)">语言 – ' + code + "</button>").join("")}</div>
 <textarea aria-label="说明*" oninput="save.disabled=false"></textarea>
 <button id="save" disabled onclick="localStorage['desc_'+localeCode]=box.value;this.disabled=true;msg.innerText='已成功保存内容。'">保存草稿</button>
 <span id="msg"></span>
 <button onclick="localStorage.submitted='true'">提请审核</button>
 <section id="zh_CN"></section><section id="en"></section>
 <dialog aria-label="移除图片"><button onclick="removeImage()">移除</button></dialog>
 <script>
 const box=document.querySelector("textarea"), dialog=document.querySelector("dialog")
 let localeCode="zh-CN", selected
 box.value=localStorage["desc_"+localeCode]||"old"
 if(localStorage.locked)document.querySelector('#lock').innerText="待审核"
 function pick(el){
   localeCode=el.innerText.split(" – ")[1]
   document.querySelector("[role=combobox]").innerText=el.innerText
   choices.hidden=true
   box.value=localStorage["desc_"+localeCode]||"old"
 }
 function removeImage(){
  const [key,i]=selected
  const arr=JSON.parse(localStorage[key])
  arr.splice(i,1)
  localStorage[key]=JSON.stringify(arr)
  render(key)
  dialog.close()
 }
 function render(key){
   const section=document.getElementById(key)
   section.innerHTML=""
   const drop=document.createElement("button")
   drop.innerText=(key==="en"?"全球通用":"以当地语言显示")+"的屏幕截图 * 将图片拖放到此处"
   const input=document.createElement("input")
   input.type="file"
   drop.onclick=()=>input.click()
   section.append(drop)
   localStorage[key] ||= JSON.stringify([1,2,3].map(n=>"/old/"+key+"/"+n))
   const ids=JSON.parse(localStorage[key])
   input.onchange=()=>{
      const path="/new/"+key+"/"+input.files[0].name
      if(localStorage.prepend)ids.unshift(path)
      else ids.push(path)
      localStorage[key]=JSON.stringify(ids)
      render(key)
   }
   ids.forEach((id,i)=>{
    const img=new Image(90,56)
    img.alt="屏幕截图 "+(i+1)
    img.src=id
    const remove=document.createElement("button")
    remove.innerText="移除图片 屏幕截图 "+(i+1)
    remove.onclick=()=>{selected=[key,i];dialog.showModal()}
    section.append(img,remove)
   })
 }
 render("zh_CN")
 render("en")
 </script>`
  for (const [key, paths] of Object.entries(listing.images))
    for (const [index, file] of paths.entries()) {
      const bytes = fs.readFileSync(file)
      data.set(root + "/new/" + key + "/0" + (index + 1) + ".png", bytes)
      data.set(root + "/old/" + key + "/" + (index + 1), bytes)
    }
  try {
    // No outbound traffic. The real dashboard is never opened in a test.
    await page.route("**/*", (route) => {
      const path = route.request().url()
      if (path === local)
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: html
        })
      if (data.has(path))
        return route.fulfill({ contentType: "image/png", body: data.get(path) })
      requests.push(path)
      return route.abort()
    })
    await page.goto(local)
    await page.evaluate(() => {
      localStorage.locked = "true"
    })
    await assert.rejects(
      syncDraft(page, listing, local),
      /Resolve the current review/
    )
    await page.evaluate(() => localStorage.clear())
    await syncDraft(page, listing, local)
    const saved = await page.evaluate(() => ({ ...localStorage }))
    assert.equal(saved.submitted, undefined)
    for (const localeCode of locales)
      assert.equal(saved["desc_" + localeCode], listing.copy[localeCode])
    for (const key of ["en", "zh_CN"])
      assert.deepEqual(
        JSON.parse(saved[key]),
        ["01", "02", "03"].map((n) => "/new/" + key + "/" + n + ".png")
      )
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.prepend = "true"
    })
    await assert.rejects(syncDraft(page, listing, local), /not appended/)
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.zh_CN).length),
      4
    )
    assert.deepEqual(requests, [])
  } finally {
    await browser.close()
  }
})
