import Dexie, { type Table } from "dexie"

import {
  alignNameWithType,
  createTypedBlob,
  decodeFilename,
  generateFileId,
  getMimeType,
  inferTypeFromBytes,
  resolveFileType,
  type SupportedType
} from "~utils/file"
import { te } from "~utils/i18n"
import {
  assertFileSize,
  MAX_HISTORY_ITEMS,
  sanitizeFilename,
  validateRemoteUrl
} from "~utils/security"

export { type SupportedType }

export interface PreviewFile {
  id: string
  name: string
  url: string
  type: SupportedType
  mime: string
  size: number
  blob: Blob
  createdAt: number
  /** Single category name; empty/undefined = uncategorized */
  category?: string
  favorite?: boolean
}

export function buildPreviewRecord({
  name,
  url = "",
  type,
  buffer
}: {
  name: string
  url?: string
  type: SupportedType
  buffer: ArrayBuffer
}): PreviewFile {
  assertFileSize(buffer.byteLength)

  const safeUrl = url ? validateRemoteUrl(url) : ""

  return {
    id: generateFileId(),
    name: sanitizeFilename(name),
    url: safeUrl,
    type,
    mime: getMimeType(type),
    size: buffer.byteLength,
    blob: createTypedBlob(buffer, type),
    createdAt: Date.now()
  }
}

export const createFromLocalFile = async (file: File): Promise<PreviewFile> => {
  const type = resolveFileType(file.name)

  if (!type) {
    throw te("error_unsupportedFormat")
  }

  assertFileSize(file.size)

  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const reconciledType = inferTypeFromBytes(bytes)
  if (!reconciledType) {
    throw te("error_formatMismatchShort", type.toUpperCase())
  }

  const record = buildPreviewRecord({
    name: alignNameWithType(file.name, reconciledType),
    type: reconciledType,
    buffer
  })

  await savePreviewRecord(record)
  return record
}

class DirectPreviewDB extends Dexie {
  files!: Table<PreviewFile>

  constructor() {
    super("DirectPreviewDB")
    this.version(1).stores({
      files: "id, name, type, url, createdAt"
    })
    this.version(2)
      .stores({
        files: "id, name, type, url, createdAt"
      })
      .upgrade(async (tx) => {
        const files = await tx.table("files").toArray()
        for (const file of files) {
          try {
            const type = resolveFileType(file.name, file.type)
            if (!type || !file.blob) continue

            const blob = file.blob.slice(0, file.blob.size, getMimeType(type))
            await tx.table("files").put({
              ...file,
              name: sanitizeFilename(decodeFilename(file.name)),
              type,
              mime: getMimeType(type),
              blob
            })
          } catch {
            // Preserve the original entry if an old record cannot be normalized.
            continue
          }
        }
      })

    this.version(3).stores({
      files: "id, name, type, url, createdAt, category"
    })
  }
}

export const db = new DirectPreviewDB()

export async function savePreviewRecord(record: PreviewFile): Promise<void> {
  await db.transaction("rw", db.files, async () => {
    await db.files.put(record)
    await pruneHistoryIfNeeded()
  })
}

export async function updateFileCategory(
  id: string,
  category: string | undefined
): Promise<void> {
  const value = category?.trim() || ""
  await db.files
    .where("id")
    .equals(id)
    .modify((file) => {
      if (value) {
        file.category = value
      } else {
        delete file.category
      }
    })
}

/** Apply renames then clear categories that no longer exist in settings. */
export async function syncFileCategoriesAfterSettingsChange(
  renames: Map<string, string>,
  deleted: string[]
): Promise<void> {
  if (renames.size === 0 && deleted.length === 0) return

  await db.files
    .where("category")
    .anyOf([...renames.keys(), ...deleted])
    .modify((file) => {
      const name = renames.get(file.category!)
      if (name) file.category = name
      else delete file.category
    })
}

async function pruneHistoryIfNeeded(): Promise<void> {
  const count = await db.files.count()
  if (count <= MAX_HISTORY_ITEMS) return

  const excess = count - MAX_HISTORY_ITEMS
  const oldest = await db.files.orderBy("createdAt").limit(excess).primaryKeys()
  await db.files.bulkDelete(oldest)
}
