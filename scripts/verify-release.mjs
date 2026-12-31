import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import JSZip from "jszip"
import { PNG } from "pngjs"

const { version } = JSON.parse(fs.readFileSync("package.json"))
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
assert.ok(
  version !== "0.0.0" &&
    version.split(".").every((part) => Number(part) <= 65535)
)
if (process.env.GITHUB_REF_TYPE === "tag")
  assert.equal(process.env.GITHUB_REF_NAME, "v" + version)
const name = "DirectPreview-" + version + ".zip"
const source = version === "1.6.0" ? "releases/1.6.0/" : "build/"
const bytes = fs.readFileSync(source + name)
const digest = createHash("sha256").update(bytes).digest("hex")
if (version === "1.6.0")
  assert.equal(
    digest,
    "8d814edbc06d5630c1bfaa56ea1ec8e585a641dea3d8e49f2b6ebe10a5f3c5a2"
  )
const zip = await JSZip.loadAsync(bytes, { checkCRC32: true })
const json = async (file) => JSON.parse(await zip.file(file).async("string"))
const m = await json("manifest.json")
assert.equal(m.manifest_version, 3)
assert.equal(m.version, version)
assert.equal(m.name, "__MSG_extName__")
assert.equal(m.description, "__MSG_extDescription__")
assert.ok(zip.file(m.background.service_worker))
for (const size of [16, 32, 48, 64, 128]) {
  const icon = PNG.sync.read(await zip.file(m.icons[size]).async("nodebuffer"))
  assert.deepEqual([icon.width, icon.height, icon.colorType], [size, size, 6])
}
for (const lang of fs.readdirSync("locales")) {
  const messages = await json("_locales/" + lang + "/messages.json")
  assert.equal(messages.extName.message, "DirectPreview")
  assert.ok(
    messages.extDescription.message.trim() &&
      messages.extDescription.message.length <= 132
  )
  assert.deepEqual(
    messages,
    JSON.parse(fs.readFileSync("locales/" + lang + "/messages.json"))
  )
}
const dir = fs.mkdtempSync("build/verified-")
for (const file of Object.values(zip.files)) {
  if (file.dir) continue
  const dest = path.resolve(dir, file.name)
  assert.ok(dest.startsWith(path.resolve(dir) + path.sep))
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, await file.async("nodebuffer"))
}
fs.mkdirSync("build/release", { recursive: true })
fs.writeFileSync("build/release/" + name, bytes)
fs.writeFileSync("build/release/SHA256SUMS", digest + "  " + name + "\n")
console.log("Verified", name, digest, dir)
if (process.env.GITHUB_OUTPUT)
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    "dir=" + dir + "\nversion=" + version + "\nsha256=" + digest + "\n"
  )
