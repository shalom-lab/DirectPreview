// Optional publishing entry point for a machine with a signed-in dashboard.
// Normal tag pushes still work without a browser or any local setup.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"

import { compare } from "../../scripts/version.mjs"
import { syncLocal } from "./dashboard.mjs"
import { readListing, version } from "./listing.mjs"

assert.ok(
  compare(version, "1.6.0") > 0,
  "1.6.0 is already submitted. Nothing to do."
)
assert.ok(!process.env.CI)
const tag = "v" + version
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim()
const run = (...args) =>
  execFileSync(process.execPath, args, { stdio: "inherit" })
const npm = (script) => run(process.env.npm_execpath, "run", script)
const sha = git("rev-parse", "HEAD")
function preflight() {
  assert.match(
    git("remote", "get-url", "--push", "origin"),
    /^(git@github\.com:|https:\/\/github\.com\/)shalom-lab\/DirectPreview(\.git)?$/i
  )
  assert.equal(
    git("status", "--porcelain"),
    "",
    "Commit the release version and all changes first"
  )
  assert.equal(git("rev-parse", "HEAD"), sha)
  assert.equal(
    git("ls-remote", "origin", "refs/heads/master"),
    sha + "\trefs/heads/master",
    "Push the tested master branch first"
  )
  assert.equal(git("tag", "--list", tag), "", "Tag already exists")
  assert.equal(
    git("ls-remote", "origin", "refs/tags/" + tag),
    "",
    "Tag already published"
  )
}
preflight()
npm("build")
npm("package")
run("scripts/verify-release.mjs")
npm("test")
const out = "build/store/" + version
run("chrome-web-store/scripts/capture.mjs", "build/chrome-mv3-prod", out)
const listing = readListing(out)
preflight()
await syncLocal(listing)
preflight()
git("tag", "-a", tag, sha, "-m", "DirectPreview " + tag)
git("-c", "push.followTags=false", "push", "origin", "refs/tags/" + tag)
console.log("Dashboard draft verified and tag pushed.", tag, listing.digest)
