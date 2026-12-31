import * as XLSX from "xlsx"

import type { Sheet } from "~utils/sheet-cache"

let loading: Promise<XLSX.WorkBook>
self.onmessage = async ({ data }: { data: { blob?: Blob; index: number } }) => {
  try {
    if (data.blob) {
      loading = data.blob.arrayBuffer().then((buffer) =>
        XLSX.read(buffer, {
          type: "array",
          dense: true,
          codepage: 65001,
          cellText: true
        })
      )
    }
    const book = await loading
    // SheetJS 0.18 dense mode keeps actual row/column coordinates without
    // allocating property strings ("AA12345") and decoding them again.
    const sheet = book.Sheets[
      book.SheetNames[data.index]
    ] as unknown as XLSX.CellObject[][]
    if (!Array.isArray(sheet)) throw Error()
    const rows: string[][] = []
    let columns = 0
    let estimatedBytes = 0
    sheet.forEach((cells, r) => {
      if (r >= 1048576) return
      let row: string[] | undefined
      cells.forEach((cell, c) => {
        if (c >= 16384 || cell?.v == null) return
        const value = cell.w ?? XLSX.utils.format_cell(cell)
        if (!row) row = rows[r] = []
        row[c] = value
        estimatedBytes += 32 + value.length * 2
      })
      if (row) {
        columns = Math.max(columns, row.length)
        estimatedBytes += 64 + row.length * 8
      }
    })
    estimatedBytes += rows.length * 8
    const result: Sheet = {
      names: book.SheetNames,
      index: data.index,
      columns,
      rows,
      estimatedBytes
    }
    self.postMessage(result)
  } catch {
    self.postMessage({ error: true, index: data.index })
  }
}
