import assert from "node:assert/strict"
import { test } from "node:test"

import { connect } from "./store-status.mjs"
import { submit } from "./submit-store.mjs"
import { compare, parts } from "./version.mjs"

function revision(state, crxVersion) {
  return { state, distributionChannels: [{ crxVersion }] }
}
const version = "1.6.1"
const zip = Buffer.from("fixture")
const wait = async () => {}
function fake(initial = {}, uploadState = "SUCCEEDED") {
  const data = {
    publishedItemRevisionStatus: revision("PUBLISHED", "1.6.0"),
    ...initial
  }
  const writes = []
  const api = {
    status: async () => data,
    upload: async (bytes) => {
      writes.push("upload")
      assert.equal(bytes, zip)
      data.lastAsyncUploadState = uploadState
      return { uploadState, crxVersion: version }
    },
    publish: async () => {
      writes.push("publish")
      return (data.submittedItemRevisionStatus = revision(
        "PENDING_REVIEW",
        version
      ))
    }
  }
  return { api, writes, data }
}
test("protected releases need no credentials or network", async () => {
  for (const v of ["1.5.3", "1.6.0"])
    assert.equal(await submit(v, zip, null), "protected")
})
test("tag validation and numeric ordering", () => {
  for (const v of [
    "1.6.1-rc",
    "1.6.1+test",
    "0.0.0",
    "01.2.1",
    "65536.1.1",
    "1.2",
    "1.2.3.4"
  ])
    assert.throws(() => parts(v, true))
  assert.ok(compare("1.10.0", "1.6.9") > 0)
  assert.equal(compare("1.6.0.0", "1.6"), 0)
})
test("missing credentials and wrong targets stop before OAuth", async () => {
  await assert.rejects(connect({}), /CHROME_REFRESH_TOKEN/)
  await assert.rejects(
    connect({
      CHROME_EXTENSION_ID: "other",
      CHROME_CLIENT_ID: "a",
      CHROME_CLIENT_SECRET: "b",
      CHROME_REFRESH_TOKEN: "c"
    }),
    /Wrong/
  )
})
test("no writes for identical, newer, pending, staged and ambiguous releases", async () => {
  for (const opts of [
    { publishedItemRevisionStatus: revision("PUBLISHED", "1.10.0") },
    { publishedItemRevisionStatus: revision("PUBLISHED", version) },
    { submittedItemRevisionStatus: revision("PENDING_REVIEW", version) },
    { submittedItemRevisionStatus: revision("STAGED", "1.6.0") },
    { submittedItemRevisionStatus: revision("PENDING_REVIEW", "1.6.0") },
    { warned: true },
    { takenDown: true },
    { lastAsyncUploadState: "IN_PROGRESS" },
    { publishedItemRevisionStatus: null }
  ]) {
    const { api, writes } = fake(opts)
    await submit(version, zip, api, wait).catch((err) =>
      assert.match(
        err.message,
        /existing submission|warnings|Another upload|live version/
      )
    )
    assert.deepEqual(writes, [])
  }
})
test("success and rerun cause exactly one submission", async () => {
  const { api, writes } = fake()
  assert.equal(await submit(version, zip, api, wait), "PENDING_REVIEW")
  await submit(version, zip, api, wait)
  assert.deepEqual(writes, ["upload", "publish"])
})
test("async upload must finish before publish", async () => {
  const { api, writes, data } = fake({}, "IN_PROGRESS")
  await submit(version, zip, api, async () => {
    data.lastAsyncUploadState = "SUCCEEDED"
  })
  assert.deepEqual(writes, ["upload", "publish"])
})
test("no publish after timeout, upload failure or version mismatch", async () => {
  for (const state of ["FAILED", "IN_PROGRESS", "UNKNOWN", "SUCCEEDED"]) {
    const { api, writes } = fake({}, state)
    await assert.rejects(submit("1.6.2", zip, api, wait))
    assert.deepEqual(writes, ["upload"])
  }
})
test("pending revision between upload and publish prevents a second submission", async () => {
  const { api, data, writes } = fake({}, "IN_PROGRESS")
  await submit(version, zip, api, async () => {
    data.lastAsyncUploadState = "SUCCEEDED"
    data.submittedItemRevisionStatus = revision("PENDING_REVIEW", version)
  })
  assert.deepEqual(writes, ["upload"])
})
