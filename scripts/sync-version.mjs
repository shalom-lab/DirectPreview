import fs from "node:fs"

import { parts } from "./version.mjs"

const version = process.argv[2]?.trim()

if (!version) {
  console.error("Usage: node scripts/sync-version.mjs <version>")
  process.exit(1)
}

parts(version, true)

const packagePath = new URL("../package.json", import.meta.url)
const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8"))

pkg.version = version

fs.writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`)
const lockPath = new URL("../package-lock.json", import.meta.url)
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"))
lock.version = lock.packages[""].version = version
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n")
console.log(`package.json version → ${version}`)
