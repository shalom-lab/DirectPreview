import type { PreviewFile } from "~db"
import { createTypedBlob } from "~utils/file"
import { sanitizeFilename } from "~utils/security"

/** More than this many selected files → single zip download. */
const BATCH_ZIP_THRESHOLD = 3

function uniqueZipEntryName(used: Set<string>, name: string): string {
  const safe = sanitizeFilename(name)
  if (!used.has(safe)) {
    used.add(safe)
    return safe
  }

  const dot = safe.lastIndexOf(".")
  const stem = dot > 0 ? safe.slice(0, dot) : safe
  const ext = dot > 0 ? safe.slice(dot) : ""
  let i = 2
  let candidate = `${stem} (${i})${ext}`
  while (used.has(candidate)) {
    i += 1
    candidate = `${stem} (${i})${ext}`
  }
  used.add(candidate)
  return candidate
}

function buildBatchZipName(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `DirectPreview-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.zip`
}

const resolveTypedBlob = async (file: PreviewFile): Promise<Blob> => {
  if (file.blob.type === file.mime) return file.blob
  const buffer = await file.blob.arrayBuffer()
  return createTypedBlob(buffer, file.type)
}

const triggerDownload = (blob: Blob, filename: string) => {
  const blobUrl = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = blobUrl
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(blobUrl), 30000)
}

const downloadBlob = async (file: PreviewFile) => {
  const typedBlob = await resolveTypedBlob(file)
  triggerDownload(typedBlob, sanitizeFilename(file.name))
}

const downloadFilesAsZip = async (files: PreviewFile[]) => {
  // Parcel can return the CommonJS constructor directly for a lazy import.
  const imported = await import("jszip")
  const JSZip =
    imported.default ?? (imported as unknown as typeof imported.default)
  const zip = new JSZip()
  const usedNames = new Set<string>()

  for (const file of files) {
    const typedBlob = await resolveTypedBlob(file)
    const entryName = uniqueZipEntryName(usedNames, file.name)
    zip.file(entryName, typedBlob)
  }

  const zipBlob = await zip.generateAsync({ type: "blob" })
  triggerDownload(zipBlob, buildBatchZipName())
}

export async function downloadFiles(files: PreviewFile[]) {
  if (files.length > BATCH_ZIP_THRESHOLD) return downloadFilesAsZip(files)
  for (const file of files) {
    await downloadBlob(file)
    if (file !== files[files.length - 1])
      await new Promise((resolve) => setTimeout(resolve, 350))
  }
}
