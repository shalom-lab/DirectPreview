// This module can only edit a dashboard draft. Submission belongs to the tag job.
import assert from "node:assert/strict"
import os from "node:os"
import path from "node:path"
import { chromium } from "playwright-core"

import { extension, publisher } from "../../scripts/store-status.mjs"
import { locales } from "./listing.mjs"

const item =
  "/webstore/devconsole/" + publisher + "/" + extension + "/edit/listing"
export const url = "https://chrome.google.com" + item + "?hl=zh-CN"
const button = (scope, name) => scope.getByRole("button", { name })
const language = (page) => page.getByRole("combobox", { name: /语言/ })
const description = (page) => page.getByRole("textbox", { name: /^说明/ })
async function guard(page, target) {
  const here = new URL(page.url())
  assert.equal(here.origin, new URL(target).origin)
  assert.equal(here.pathname, item)
  assert.equal(
    await page.getByText(/^(待审核|正在审核|审核中|等待审核|待发布)$/).count(),
    0,
    "Resolve the current review first"
  )
  assert.ok(await description(page).isEditable(), "Listing is locked")
}

async function select(page, lang) {
  const field = language(page)
  const pattern = new RegExp("(?:^|\\s)" + lang + "(?=\\s|（|\\(|$)")
  if (pattern.test(await field.innerText())) return
  await field.click()
  await page.getByRole("option", { name: pattern }).click()
  await page.waitForFunction(
    ({ lang }) => {
      const selector =
        document.querySelector('[role="combobox"][aria-label*="语言"]') ||
        document.querySelector('[role="combobox"]')
      return selector?.textContent.includes(lang)
    },
    { lang }
  )
  await page.getByRole("progressbar").first().waitFor({ state: "hidden" })
  await description(page).waitFor()
}

async function saved(page) {
  const save = button(page, /^保存草稿$/)
  if (await save.isEnabled()) {
    await save.click()
    await page
      .getByText(/已成功保存内容/)
      .first()
      .waitFor()
    await save
      .and(page.locator(':disabled,[aria-disabled="true"]'))
      .waitFor({ state: "attached" })
  }
}

const removeButtons = (area) => button(area, /移除图片.*屏幕截图/)
async function areaFor(page, key) {
  const drop = button(
    page,
    key === "en" ? /全球通用的屏幕截图/ : /以当地语言显示的屏幕截图/
  )
  await drop.waitFor()
  let area = drop
  for (let i = 0; i < 9; i++) {
    area = area.locator("..")
    if (await removeButtons(area).count()) {
      assert.equal(
        await button(
          area,
          /全球通用的屏幕截图|以当地语言显示的屏幕截图/
        ).count(),
        1,
        "Cannot isolate screenshot group"
      )
      return { drop, area }
    }
  }
  throw Error("Screenshot group is empty or has changed")
}

async function imageIDs(area, count) {
  const imgs = area.getByRole("img", { name: /屏幕截图/ })
  await imgs.nth(count - 1).waitFor()
  assert.equal(await imgs.count(), count)
  const ids = await imgs.evaluateAll(async (elements) =>
    Promise.all(
      elements.map(async (img) => {
        await img.decode()
        return img.currentSrc.split("?")[0]
      })
    )
  )
  assert.ok(
    ids.every(Boolean) && new Set(ids).size === count,
    "Unrecognized screenshot order"
  )
  return ids
}

async function replace(page, key, files, target) {
  const { drop, area } = await areaFor(page, key)
  const buttons = removeButtons(area)
  assert.equal(await buttons.count(), 3)
  for (const file of files) {
    await guard(page, target)
    const before = await imageIDs(area, 3)
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      drop.click()
    ])
    await chooser.setFiles(file)
    await buttons.nth(3).waitFor()
    await page.getByRole("progressbar").first().waitFor({ state: "hidden" })
    const after = await imageIDs(area, 4)
    assert.deepEqual(
      after.slice(0, 3),
      before,
      "New screenshot was not appended"
    )
    // Keep the previous image until its replacement has loaded in the same group.
    await buttons.first().click()
    const dialog = page.getByRole("dialog", { name: /移除图片/ })
    await button(dialog, /^移除$/).click()
    await dialog.waitFor({ state: "hidden" })
    await buttons.nth(3).waitFor({ state: "detached" })
    assert.deepEqual(await imageIDs(area, 3), after.slice(1))
  }
  await saved(page)
  return imageIDs(area, 3)
}

export async function syncDraft(page, { copy, images }, target = url) {
  assert.ok(target === url || new URL(target).hostname === "127.0.0.1")
  await page.goto(target)
  await language(page).waitFor({ timeout: 180000 })
  await guard(page, target)
  await select(page, "zh-CN")
  // Inspect both sets before editing any field.
  for (const key of ["zh_CN", "en"])
    await imageIDs((await areaFor(page, key)).area, 3)
  for (const lang of [...locales.slice(1), "zh-CN"]) {
    await select(page, lang)
    await guard(page, target)
    const box = description(page)
    if ((await box.inputValue()).trim() === copy[lang]) continue
    await box.fill(copy[lang])
    await button(page, /^保存草稿$/)
      .and(page.locator(':enabled:not([aria-disabled="true"])'))
      .waitFor()
    await saved(page)
  }
  const expected = {}
  for (const key of ["zh_CN", "en"])
    expected[key] = await replace(page, key, images[key], target)
  await page.reload()
  await language(page).waitFor()
  await select(page, "zh-CN")
  for (const key of ["zh_CN", "en"]) {
    const { area } = await areaFor(page, key)
    assert.deepEqual(
      await imageIDs(area, 3),
      expected[key],
      "Screenshot order changed on reload"
    )
  }
  for (const lang of locales) {
    await select(page, lang)
    assert.equal(
      (await description(page).inputValue()).trim(),
      copy[lang],
      "Draft mismatch in " + lang
    )
  }
}

export async function syncLocal(listing) {
  assert.ok(!process.env.CI, "Keep dashboard login on the publishing computer")
  const dir = path.join(os.homedir(), ".directpreview", "store-chrome")
  const context = await chromium.launchPersistentContext(dir, {
    channel: "chrome",
    headless: false,
    locale: "zh-CN"
  })
  try {
    console.log(
      "Use the dedicated Chrome window to sign in to the publisher account if prompted."
    )
    const page = context.pages()[0] || (await context.newPage())
    page.setDefaultTimeout(20000)
    await syncDraft(page, listing)
  } finally {
    await context.close()
  }
}
