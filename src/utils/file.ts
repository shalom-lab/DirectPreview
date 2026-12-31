import { te } from "~utils/i18n"
import { extractFilenameFromText } from "~utils/link-parse"
import {
  assertFileSize,
  FETCH_TIMEOUT_MS,
  MAX_FILE_SIZE,
  sanitizeFilename,
  validateRemoteUrl
} from "~utils/security"

export const SUPPORTED_TYPES = ["xlsx", "docx", "doc", "pdf"] as const
export type SupportedType = (typeof SUPPORTED_TYPES)[number]

const MIME_MAP: Record<SupportedType, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  pdf: "application/pdf"
}

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46] as const // %PDF
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const

export function getFileExtension(name: string): string {
  const base = name.split(/[/\\]/).pop() || name
  const dot = base.lastIndexOf(".")
  if (dot <= 0) return ""
  return base.slice(dot + 1).toLowerCase()
}

export function decodeFilename(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return trimmed

  try {
    if (/%[0-9A-Fa-f]{2}/.test(trimmed)) {
      return decodeURIComponent(trimmed)
    }
  } catch {
    // fall through
  }

  try {
    if (/^[\x00-\xff]+$/.test(trimmed) && /[\x80-\xff]/.test(trimmed)) {
      const bytes = Uint8Array.from(trimmed, (c) => c.charCodeAt(0) & 0xff)
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    }
  } catch {
    // fall through
  }

  return trimmed
}

export function parseFilenameFromDisposition(
  header: string | null
): string | null {
  if (!header) return null

  const utf8Match = header.match(/filename\*=(?:UTF-8|utf-8)''([^;\n]+)/i)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim())
    } catch {
      return utf8Match[1].trim()
    }
  }

  const quoted = header.match(/filename="([^"]+)"/i)
  if (quoted?.[1]) return decodeFilename(quoted[1])

  const plain = header.match(/filename=([^;\n]+)/i)
  if (plain?.[1]) return decodeFilename(plain[1].trim())

  return null
}

export function mimeToType(mime: string): SupportedType | "" {
  const lower = mime.toLowerCase()
  if (lower.includes("spreadsheetml")) return "xlsx"
  if (lower.includes("wordprocessingml")) return "docx"
  if (lower.includes("msword") || lower.includes("application/doc"))
    return "doc"
  if (lower.includes("pdf")) return "pdf"
  return ""
}

/** 修正 document.bin 等错误扩展名，确保文件名后缀与真实类型一致 */
export function ensureFilenameExtension(
  name: string,
  type: SupportedType
): string {
  const sanitized = sanitizeFilename(name)
  if (getFileExtension(sanitized) === type) return sanitized
  return alignNameWithType(sanitized, type)
}

/** 从下载 URL 路径或 query 参数推断真实文件名 */
export function guessFilenameFromUrl(
  url: string,
  type: SupportedType
): string | null {
  try {
    const parsed = new URL(url)

    for (const key of ["filename", "file", "name", "download", "attname"]) {
      const value = parsed.searchParams.get(key)
      if (!value) continue
      const candidate = ensureFilenameExtension(decodeFilename(value), type)
      if (resolveFileType(candidate, type) === type) return candidate
    }

    const segment = parsed.pathname.split("/").pop() || ""
    if (!segment || segment === "/") return null

    const decoded = decodeFilename(segment)
    const candidate = ensureFilenameExtension(decoded, type)
    if (resolveFileType(candidate, "", "") === type) return candidate

    if (getFileExtension(decoded)) return candidate
  } catch {
    return null
  }

  return null
}

/** 判断是否为无意义的系统生成文件名（纯数字、哈希、document.bin 等） */
export function isGarbageFilename(name: string): boolean {
  const base = sanitizeFilename(
    decodeFilename(name.split(/[/\\]/).pop() || name)
  )
  const stem = base.replace(/\.[^.]+$/, "")
  const ext = getFileExtension(base)

  if (!stem || stem === "document") return true
  if (ext === "bin" || ext === "dat") return true
  if (/^\d+$/.test(stem)) return true
  if (/^[\d._-]+$/.test(stem) && stem.replace(/\D/g, "").length >= 6)
    return true
  if (/^[0-9a-f-]{20,}$/i.test(stem)) return true

  return false
}

export function resolveDisplayName(
  rawName: string,
  type: SupportedType,
  sourceUrl = "",
  linkLabel = ""
): string {
  if (linkLabel) {
    return ensureFilenameExtension(
      sanitizeFilename(decodeFilename(linkLabel)),
      type
    )
  }

  let name = ensureFilenameExtension(
    sanitizeFilename(decodeFilename(rawName.split(/[/\\]/).pop() || rawName)),
    type
  )

  if (isGarbageFilename(name) && sourceUrl) {
    const fromUrl = guessFilenameFromUrl(sourceUrl, type)
    if (fromUrl && !isGarbageFilename(fromUrl)) {
      name = fromUrl
    }
  }

  return ensureFilenameExtension(name, type)
}

export function resolveFileType(
  name: string,
  hint = "",
  mime = ""
): SupportedType | "" {
  const fromHint = hint.toLowerCase()
  if (SUPPORTED_TYPES.includes(fromHint as SupportedType)) {
    return fromHint as SupportedType
  }

  const fromMime = mimeToType(mime)
  if (fromMime) return fromMime

  const ext = getFileExtension(name)
  if (SUPPORTED_TYPES.includes(ext as SupportedType)) {
    return ext as SupportedType
  }

  return ""
}

export function getMimeType(type: SupportedType): string {
  return MIME_MAP[type]
}

function matchMagic(bytes: Uint8Array, magic: readonly number[]): boolean {
  if (bytes.length < magic.length) return false
  return magic.every((value, index) => bytes[index] === value)
}

function inferZipOfficeType(bytes: Uint8Array): "xlsx" | "docx" | "" {
  // Search only the ZIP directory, never arbitrary compressed payload text.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const start = Math.max(0, bytes.length - 22 - 65535)
  for (let end = bytes.length - 22; end >= start; end--) {
    if (
      view.getUint32(end, true) !== 0x06054b50 ||
      end + 22 + view.getUint16(end + 20, true) !== bytes.length
    )
      continue
    let offset = view.getUint32(end + 16, true)
    // ZIP64 archives can carry a 64-bit directory offset even for small files.
    if (
      offset === 0xffffffff &&
      end >= 20 &&
      view.getUint32(end - 20, true) === 0x07064b50
    ) {
      const record = Number(view.getBigUint64(end - 12, true))
      if (record + 56 > end || view.getUint32(record, true) !== 0x06064b50)
        return ""
      offset = Number(view.getBigUint64(record + 48, true))
    }
    const decoder = new TextDecoder()
    while (offset + 46 <= end && view.getUint32(offset, true) === 0x02014b50) {
      const length = view.getUint16(offset + 28, true)
      const next =
        offset +
        46 +
        length +
        view.getUint16(offset + 30, true) +
        view.getUint16(offset + 32, true)
      if (next > end) return ""
      if (
        length === "xl/workbook.xml".length ||
        length === "word/document.xml".length
      ) {
        const path = decoder
          .decode(bytes.subarray(offset + 46, offset + 46 + length))
          .toLowerCase()
        if (path === "word/document.xml") return "docx"
        if (path === "xl/workbook.xml") return "xlsx"
      }
      offset = next
    }
    break
  }
  return ""
}

export function alignNameWithType(name: string, type: SupportedType): string {
  const decoded = sanitizeFilename(name)
  const stem = decoded.replace(/\.[^.]+$/, "") || "document"
  return `${stem}.${type}`
}

export function inferTypeFromBytes(bytes: Uint8Array): SupportedType | "" {
  if (matchMagic(bytes, PDF_MAGIC)) return "pdf"
  if (matchMagic(bytes, ZIP_MAGIC)) return inferZipOfficeType(bytes)
  if (matchMagic(bytes, OLE_MAGIC)) {
    // OLE directory entries are 128 bytes, names are null-terminated UTF-16LE.
    const stream = "WordDocument\0"
    for (let i = 512; i + 128 <= bytes.length; i += 128) {
      if (bytes[i] !== 87 || bytes[i + 66] !== 2) continue
      if (
        new TextDecoder("utf-16le").decode(
          bytes.subarray(i, i + stream.length * 2)
        ) === stream
      )
        return "doc"
    }
  }
  return ""
}

export function validateFileBytes(
  bytes: Uint8Array,
  type: SupportedType
): boolean {
  return inferTypeFromBytes(bytes) === type
}

export function createTypedBlob(
  buffer: ArrayBuffer,
  type: SupportedType
): Blob {
  return new Blob([buffer], { type: getMimeType(type) })
}

export function generateFileId(): string {
  return crypto.randomUUID()
}

export function isHtmlResponse(contentType: string | null): boolean {
  if (!contentType) return false
  const lower = contentType.toLowerCase()
  return lower.includes("text/html") || lower.includes("application/xhtml")
}

export interface FetchedFile {
  buffer: ArrayBuffer
  name: string
  type: SupportedType
  mime: string
  size: number
}

export async function fetchRemoteFile(
  url: string,
  fallbackName: string,
  fallbackType: string
): Promise<FetchedFile> {
  const safeUrl = validateRemoteUrl(url)
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  let response: Response
  let buffer: ArrayBuffer
  try {
    response = await fetch(safeUrl, {
      credentials: "include",
      redirect: "follow",
      signal: controller.signal
    })
    if (!response.ok) throw te("error_httpStatus", String(response.status))
    if (isHtmlResponse(response.headers.get("Content-Type")))
      throw te("error_htmlResponse")
    const length = Number(response.headers.get("Content-Length"))
    if (length > MAX_FILE_SIZE) assertFileSize(length)
    const reader = response.body?.getReader()
    if (!reader) throw te("error_fileEmpty")
    const chunks: Uint8Array[] = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_FILE_SIZE) assertFileSize(size)
      chunks.push(value)
    }
    assertFileSize(size)
    const data = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      data.set(chunk, offset)
      offset += chunk.byteLength
    }
    buffer = data.buffer
  } catch (err) {
    if (controller.signal.aborted) throw te("error_downloadTimeout")
    controller.abort()
    if (err instanceof TypeError) throw te("error_networkFailed")
    throw err
  } finally {
    clearTimeout(timeoutId)
  }
  const contentType = response.headers.get("Content-Type")

  const bytes = new Uint8Array(buffer)
  const headerName = parseFilenameFromDisposition(
    response.headers.get("Content-Disposition")
  )

  const name = sanitizeFilename(headerName || fallbackName)
  const type = inferTypeFromBytes(bytes)
  if (!type) {
    const hint = resolveFileType(name, fallbackType, contentType || "")
    if (!hint) throw te("error_formatUnknown")
    throw te("error_fileTypeMismatch", hint.toUpperCase())
  }

  return {
    buffer,
    name: resolveDisplayName(
      name,
      type,
      safeUrl,
      (extractFilenameFromText(fallbackName) || "").trim() ||
        (!isGarbageFilename(fallbackName) ? fallbackName : "")
    ),
    type,
    mime: getMimeType(type),
    size: buffer.byteLength
  }
}

export const PENDING_PREVIEW_KEY = "directpreview_pending_capture"

export interface PendingPreviewPayload {
  url: string
  name: string
  type: string
}

export async function storePendingPreview(
  payload: PendingPreviewPayload,
  key = PENDING_PREVIEW_KEY
): Promise<void> {
  const safe: PendingPreviewPayload = {
    url: validateRemoteUrl(payload.url),
    name: sanitizeFilename(decodeFilename(payload.name)),
    type: payload.type
  }
  await chrome.storage.session.set({ [key]: safe })
}

export async function consumePendingPreview(
  key = PENDING_PREVIEW_KEY
): Promise<PendingPreviewPayload | null> {
  if (
    key !== PENDING_PREVIEW_KEY &&
    !/^directpreview_pending_capture_[a-f0-9-]{36}$/.test(key)
  )
    return null
  const result = await chrome.storage.session.get(key)
  const payload = result[key] as PendingPreviewPayload | undefined

  if (!payload?.url) return null

  await chrome.storage.session.remove(key)

  try {
    return {
      url: validateRemoteUrl(payload.url),
      name: sanitizeFilename(decodeFilename(payload.name)),
      type: payload.type
    }
  } catch {
    return null
  }
}
