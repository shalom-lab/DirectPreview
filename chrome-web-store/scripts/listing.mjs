import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { PNG } from "pngjs"

import { parts } from "../../scripts/version.mjs"

export const { version } = JSON.parse(fs.readFileSync("package.json"))
parts(version, true)
export const folder = "chrome-web-store/" + version
export const locales = [
  "zh-CN",
  "de",
  "en",
  "es",
  "fr",
  "it",
  "ja",
  "ko",
  "pt-BR",
  "ru"
]

export function readListing(root = folder) {
  const copy = {},
    images = {},
    files = new Map()
  for (const lang of locales) {
    const name = (lang === "en" ? "en-US" : lang) + ".txt"
    const text = fs
      .readFileSync("chrome-web-store/copy-paste/" + name, "utf8")
      .replace(/\r\n/g, "\n")
      .trim()
    assert.ok(
      text.includes("PDF") &&
        text.includes("Excel") &&
        text.includes("Word") &&
        text.length <= 16000 &&
        !text.includes("�"),
      name
    )
    files.set("descriptions/" + name, Buffer.from(text))
    copy[lang] = text
  }
  for (const lang of ["zh_CN", "en"]) {
    images[lang] = [1, 2, 3].map((i) => {
      const name = lang + "/0" + i + ".png"
      const file = path.resolve(root, name)
      const bytes = fs.readFileSync(file)
      const png = PNG.sync.read(bytes)
      assert.deepEqual([png.width, png.height, png.colorType], [1280, 800, 2])
      files.set(name, bytes)
      return file
    })
  }
  const hash = createHash("sha256").update(version)
  for (const [name, bytes] of files)
    hash.update(name).update(createHash("sha256").update(bytes).digest())
  return { files, copy, images, digest: hash.digest("hex") }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { digest } = readListing(process.argv[2] || folder)
  console.log("Validated 10 descriptions and 6 screenshots", digest)
}
