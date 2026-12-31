// Only formatted values survive a workbook switch. Never retain a worker or
// another copy of the original file. The owner is a single dashboard tab.
export type Sheet = {
  names: string[]
  index: number
  columns: number
  rows: string[][]
  estimatedBytes: number
}
export type Sort = { col: number; direction: 1 | -1 }
export type SheetView = {
  sort: Sort[]
  filters: Record<number, string>
  search: string
  top: number
  left: number
}

export function createSheetView(): SheetView {
  return { sort: [], filters: {}, search: "", top: 0, left: 0 }
}

const MAX_BYTES = 32 * 1024 * 1024
const MAX_SHEETS = 6

export class SheetCache {
  private entries = new Map<
    string,
    { id: string; sheet: Sheet; view: SheetView }
  >()

  get(id: string, index?: number) {
    if (index !== undefined) return this.entries.get(id + ":" + index)
    return [...this.entries.values()].reverse().find((entry) => entry.id === id)
  }

  remember(id: string, sheet: Sheet, view: SheetView) {
    if (sheet.estimatedBytes > MAX_BYTES) {
      for (const [key, entry] of this.entries)
        if (entry.id === id) this.entries.delete(key)
      return
    }
    const key = id + ":" + sheet.index
    this.entries.delete(key)
    this.entries.set(key, { id, sheet, view })
    let total = 0
    let count = 0
    for (const [k, entry] of [...this.entries].reverse()) {
      total += entry.sheet.estimatedBytes
      if (++count > MAX_SHEETS || total > MAX_BYTES) this.entries.delete(k)
    }
  }

  retain(ids: Set<string>) {
    for (const [key, entry] of this.entries)
      if (!ids.has(entry.id)) this.entries.delete(key)
  }
}
