import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import { setTimeout as delay } from "node:timers/promises"
import { pathToFileURL } from "node:url"

import { connect, describe } from "./store-status.mjs"
import { compare, parts } from "./version.mjs"

function eligible(version, status) {
  const {
    publishedItemRevisionStatus: live,
    submittedItemRevisionStatus: draft
  } = status
  assert.ok(
    !status.takenDown && !status.warned,
    "Resolve dashboard warnings before publishing"
  )
  assert.ok(
    ["PUBLISHED", "PUBLISHED_TO_TESTERS"].includes(live?.state) &&
      live.distributionChannels?.length,
    "Cannot establish the live version"
  )
  for (const revision of [live, draft]) {
    if (!revision) continue
    for (const channel of revision.distributionChannels || []) {
      if (compare(channel.crxVersion, version) >= 0) return false
    }
  }
  if (draft)
    throw Error(
      "Resolve the existing submission before publishing: " + draft.state
    )
  assert.ok(
    [undefined, "NOT_FOUND", "SUCCEEDED", "FAILED"].includes(
      status.lastAsyncUploadState
    ),
    "Another upload is active or its status is unknown"
  )
  return true
}

export async function submit(version, zip, api, wait = delay) {
  parts(version, true)
  if (compare(version, "1.6.0") <= 0) return "protected"
  if (!eligible(version, await api.status()))
    return "already submitted or superseded"
  // No automatic retries on either write, including ambiguous transport failures.
  const upload = await api.upload(zip)
  let state = upload.uploadState
  if (state === "SUCCEEDED") assert.equal(upload.crxVersion, version)
  for (let i = 0; state === "IN_PROGRESS" && i < 24; i++) {
    await wait(5000)
    state = (await api.status()).lastAsyncUploadState
  }
  assert.equal(state, "SUCCEEDED", "Upload did not finish successfully")
  const status = await api.status()
  if (!eligible(version, status)) return "already submitted or superseded"
  const result = await api.publish()
  assert.ok(
    ["PENDING_REVIEW", "PUBLISHED", "PUBLISHED_TO_TESTERS", "STAGED"].includes(
      result.state
    ),
    "Check Chrome Web Store publish response: " + result.state
  )
  for (let i = 0; i < 6; i++) {
    const live = await api.status()
    const found = [
      live.submittedItemRevisionStatus,
      live.publishedItemRevisionStatus
    ].find((rev) =>
      rev?.distributionChannels?.some((c) => c.crxVersion === version)
    )
    if (found) {
      assert.ok(
        [
          "PENDING_REVIEW",
          "STAGED",
          "PUBLISHED",
          "PUBLISHED_TO_TESTERS"
        ].includes(found.state)
      )
      describe(live)
      return found.state
    }
    await wait(5000)
  }
  throw Error(
    "Publish accepted, cannot confirm version yet. Check the read-only status workflow."
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const version = process.env.VERSION
  parts(version, true)
  assert.equal(process.env.GITHUB_REF, "refs/tags/v" + version)
  assert.equal(process.env.GITHUB_EVENT_NAME, "push")
  assert.ok(compare(version, "1.6.0") > 0, "Already submitted via dashboard")
  const zip = fs.readFileSync("build/release/DirectPreview-" + version + ".zip")
  assert.equal(
    createHash("sha256").update(zip).digest("hex"),
    process.env.ZIP_SHA256
  )
  console.log("Review submission", await submit(version, zip, await connect()))
}
