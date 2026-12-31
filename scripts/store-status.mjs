import { pathToFileURL } from "node:url"

export const extension = "fjhaakoojdiiooeabaomocjdkjoecipn"
export const publisher = "794f89d3-f83a-4d71-a512-75d1a0c3c8dc"
const item = "publishers/" + publisher + "/items/" + extension
const origin = "https://chromewebstore.googleapis.com/"

async function request(operation, url, options) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(90000)
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const reason =
      data?.error?.details?.[0]?.reason || data?.error?.status || data?.error
    const hint =
      typeof reason === "string" && /^[A-Za-z_]+$/.test(reason)
        ? " " + reason
        : ""
    throw Error(operation + " failed (HTTP " + response.status + hint + ")")
  }
  return data
}

export async function connect(env = process.env) {
  const fields = [
    "CHROME_EXTENSION_ID",
    "CHROME_CLIENT_ID",
    "CHROME_CLIENT_SECRET",
    "CHROME_REFRESH_TOKEN"
  ]
  const missing = fields.filter((field) => !env[field])
  if (missing.length)
    throw Error("Missing GitHub secrets: " + missing.join(", "))
  if (env.CHROME_EXTENSION_ID !== extension)
    throw Error("Wrong Chrome Web Store item ID")
  const token = await request("OAuth", "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: env.CHROME_CLIENT_ID,
      client_secret: env.CHROME_CLIENT_SECRET,
      refresh_token: env.CHROME_REFRESH_TOKEN
    })
  })
  if (!token.access_token) throw Error("Missing Google access token")
  async function call(action, body, type) {
    const url =
      origin +
      (action === "upload" ? "upload/" : "") +
      "v2/" +
      item +
      ":" +
      action
    const headers = { Authorization: "Bearer " + token.access_token }
    if (type) headers["Content-Type"] = type
    const data = await request(action, url, {
      headers,
      method: body ? "POST" : "GET",
      body
    })
    if (data.itemId !== extension || (data.name && data.name !== item))
      throw Error("Unexpected Chrome Web Store item")
    return data
  }
  return {
    status: () => call("fetchStatus"),
    upload: (zip) => call("upload", zip, "application/octet-stream"),
    publish: () =>
      call(
        "publish",
        JSON.stringify({
          publishType: "DEFAULT_PUBLISH",
          blockOnWarnings: true
        }),
        "application/json"
      )
  }
}

export function describe(data) {
  for (const revision of [
    data.publishedItemRevisionStatus,
    data.submittedItemRevisionStatus
  ]) {
    if (!revision) continue
    const versions =
      revision.distributionChannels?.map((c) => c.crxVersion).join(", ") ||
      "version unavailable"
    console.log("Chrome Web Store", revision.state, versions)
  }
  console.log("Last async upload", data.lastAsyncUploadState || "none")
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const api = await connect()
  describe(await api.status())
}
