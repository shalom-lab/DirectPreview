import type { SupportedType } from "~utils/file"

const DOC = /\.(xlsx|docx|doc|pdf)$/i
const DOWNLOAD_PATH =
  /\/(downloads?|attachments?|files?|export|getfile|downfile|docs?|resources?|uploads?)(\/|$)/i
const PAGE = /\.(html?|php|asp|aspx|jsp|jspx|cgi|do|action|vue)$/i
const NAME_KEYS = [
  "filename",
  "file",
  "name",
  "download",
  "attname",
  "attach",
  "fn",
  "savedownload",
  "response-content-disposition"
]

export function extractFilenameFromText(text: string): string | null {
  const trimmed = text.trim()
  if (!/\.(xlsx|docx|doc|pdf)\b/i.test(trimmed)) return null
  if (DOC.test(trimmed) && !/[/\\<>:"|?*]/.test(trimmed)) return trimmed
  return (
    trimmed.match(/([^\s/\\<>:"|?*]+\.(xlsx|docx|doc|pdf))\b/i)?.[1] ?? null
  )
}

function decode(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function parseDocumentLink(anchor: HTMLAnchorElement) {
  const raw = anchor.getAttribute("href")?.trim()
  if (!raw || raw.startsWith("#") || !/^https?:$/.test(anchor.protocol)) return
  const path = anchor.pathname
  let filename = decode(path.slice(path.lastIndexOf("/") + 1))
  const params = anchor.search ? new URLSearchParams(anchor.search) : null
  if (!DOC.test(filename)) {
    filename = ""
    if (params)
      for (const key of NAME_KEYS) {
        const value = params.get(key)
        if (!value) continue
        filename = extractFilenameFromText(decode(value)) || ""
        if (filename) break
      }
  }
  const downloadName = extractFilenameFromText(anchor.download)
  if (
    !filename &&
    !downloadName &&
    (PAGE.test(path) ||
      !(
        anchor.hasAttribute("download") ||
        DOWNLOAD_PATH.test(path) ||
        params?.has("download") ||
        params?.has("attachment") ||
        params?.has("response-content-disposition")
      ))
  )
    return

  // textContent avoids synchronous layout while walking a large link list.
  const text = (anchor.textContent || "").replace(/\s+/g, " ").trim()
  const explicit =
    downloadName ||
    extractFilenameFromText(text) ||
    extractFilenameFromText(anchor.title)
  if (text.length > 150 && !explicit) return
  const name = explicit || filename
  const type = name.match(DOC)?.[1].toLowerCase() as SupportedType | undefined
  if (type) return { url: anchor.href, name, type }
}
