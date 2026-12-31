import React, {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react"

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Search,
  Sheet as SheetIcon,
  X
} from "~components/icons"
import { t } from "~utils/i18n"
import {
  createSheetView,
  type Sheet,
  type SheetCache,
  type SheetView
} from "~utils/sheet-cache"

const ROW = 30
const COLUMN = 158
const GUTTER = 54

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base"
})
function letter(col: number) {
  let result = ""
  do {
    result = String.fromCharCode(65 + (col % 26)) + result
    col = Math.floor(col / 26) - 1
  } while (col >= 0)
  return result
}

function ExcelDataGrid({ sheet, view }: { sheet: Sheet; view: SheetView }) {
  const [sort, setSort] = useState(view.sort)
  const [filters, setFilters] = useState(view.filters)
  const [search, setSearch] = useState(view.search)
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(
    null
  )
  const viewport = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({
    top: Math.floor(view.top / ROW),
    left: Math.floor(view.left / COLUMN),
    height: 700,
    width: 1200
  })
  // Defer typing, but clear immediately without painting the previous result again.
  const normalized = search.trim().toLowerCase()
  const pendingQuery = useDeferredValue(normalized)
  const pendingFilters = useDeferredValue(filters)
  const query = normalized ? pendingQuery : ""
  const deferredFilters = Object.keys(filters).length ? pendingFilters : filters
  const { rows, columns } = sheet
  const indices = useMemo(() => {
    const tests = Object.entries(deferredFilters).map(([key, value]) => ({
      col: Number(key),
      term: value.toLowerCase()
    }))
    if (!query && !tests.length && !sort.length) return null
    const result: number[] = []
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]
      if (query && !row?.some((value) => value.toLowerCase().includes(query)))
        continue
      if (
        tests.some(({ col, term }) => !row?.[col]?.toLowerCase().includes(term))
      )
        continue
      result.push(r)
    }
    if (sort.length)
      result.sort((a, b) => {
        for (const { col, direction } of sort) {
          const x = rows[a]?.[col] || "",
            y = rows[b]?.[col] || ""
          const diff =
            x && y && Number.isFinite(+x) && Number.isFinite(+y)
              ? +x - +y
              : collator.compare(x, y)
          if (diff) return diff * direction
        }
        return 0
      })
    return result
  }, [rows, sort, query, deferredFilters])

  const count = indices?.length ?? rows.length
  function measure() {
    const el = viewport.current!
    view.top = el.scrollTop
    view.left = el.scrollLeft
    const top = Math.floor(view.top / ROW),
      left = Math.floor(view.left / COLUMN)
    const height = el.clientHeight,
      width = el.clientWidth
    setBox((old) =>
      old.top === top &&
      old.left === left &&
      old.height === height &&
      old.width === width
        ? old
        : { top, left, height, width }
    )
  }
  const previous = useRef(indices)
  useLayoutEffect(() => {
    const el = viewport.current!
    el.scrollTo(view.left, view.top)
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (previous.current !== indices) {
      previous.current = indices
      const el = viewport.current!
      el.scrollTop = 0
      if (query && indices?.length) {
        const c = rows[indices[0]].findIndex((value) =>
          value?.toLowerCase().includes(query)
        )
        if (
          c >= 0 &&
          (c * COLUMN < el.scrollLeft ||
            (c + 1) * COLUMN + GUTTER > el.scrollLeft + el.clientWidth)
        ) {
          el.scrollLeft = c * COLUMN
        }
      }
      setSelected(null)
    }
    measure()
  }, [indices])
  useLayoutEffect(() => {
    Object.assign(view, { sort, filters, search })
  }, [sort, filters, search, view])

  useEffect(() => {
    if (!selected) return
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]"))
        setSelected(null)
    }
    document.addEventListener("keydown", close)
    return () => document.removeEventListener("keydown", close)
  }, [selected])

  const first = Math.max(0, box.top - 6)
  const last = Math.min(count, box.top + Math.ceil(box.height / ROW) + 6)
  const start = Math.max(0, box.left - 2)
  const end = Math.min(columns, box.left + Math.ceil(box.width / COLUMN) + 2)
  const visible = Array.from({ length: end - start }, (_, i) => start + i)
  const width = Math.max(GUTTER + columns * COLUMN, box.width)
  const colWidth = columns ? (width - GUTTER) / columns : COLUMN
  const changed = search || sort.length || Object.keys(filters).length
  return (
    <>
      <div className="sheet-tools">
        <label className="dp-field">
          <Search size={16} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("excel_globalSearch")}
          />
        </label>
        <span>
          {t("excel_rowsShown", [String(count), String(rows.length)])}
        </span>
        {!!changed && (
          <button
            className="dp-icon"
            title={t("excel_clearFilters")}
            onClick={() => {
              viewport.current!.scrollLeft = 0
              setSearch("")
              setSort([])
              setFilters({})
            }}>
            <X />
          </button>
        )}
      </div>
      {selected && (
        <div className="sheet-value">
          <b>
            {letter(selected.c)}
            {selected.r + 1}
          </b>
          <span>{rows[selected.r]?.[selected.c]}</span>
          <button
            className="dp-icon"
            title={t("library_close")}
            onClick={() => setSelected(null)}>
            <X size={14} />
          </button>
        </div>
      )}
      <div ref={viewport} className="sheet-scroll" onScroll={measure}>
        <table
          style={{ width }}
          aria-rowcount={count + 1}
          aria-colcount={columns + 1}>
          <colgroup>
            <col style={{ width: GUTTER }} />
            {start > 0 && <col style={{ width: start * COLUMN }} />}
            {visible.map((c) => (
              <col key={c} style={{ width: colWidth }} />
            ))}
            {end < columns && (
              <col style={{ width: (columns - end) * COLUMN }} />
            )}
          </colgroup>
          <thead>
            <tr>
              <th>#</th>
              {start > 0 && <th />}
              {visible.map((c) => {
                const dir = sort.find((s) => s.col === c)?.direction
                const Icon =
                  dir === 1 ? ArrowUp : dir === -1 ? ArrowDown : ArrowUpDown
                return (
                  <th
                    key={c}
                    aria-colindex={c + 2}
                    aria-sort={
                      dir === 1
                        ? "ascending"
                        : dir === -1
                          ? "descending"
                          : "none"
                    }>
                    <button
                      onClick={(e) => {
                        const next = e.shiftKey
                          ? sort.filter((s) => s.col !== c)
                          : []
                        if (dir !== -1)
                          next.push({ col: c, direction: dir ? -1 : 1 })
                        setSort(next)
                      }}>
                      {letter(c)} <Icon size={13} />
                    </button>
                    <input
                      type="search"
                      aria-label={letter(c) + " " + t("excel_filter")}
                      placeholder={t("excel_filter")}
                      value={filters[c] || ""}
                      onChange={(e) => {
                        const next = { ...filters }
                        if (e.target.value) next[c] = e.target.value
                        else delete next[c]
                        setFilters(next)
                      }}
                    />
                  </th>
                )
              })}
              {end < columns && <th />}
            </tr>
          </thead>
          <tbody>
            {first > 0 && <tr aria-hidden style={{ height: first * ROW }} />}
            {Array.from(
              { length: Math.max(0, last - first) },
              (_, i) => indices?.[first + i] ?? first + i
            ).map((r, i) => (
              <tr key={r} aria-rowindex={first + i + 2} style={{ height: ROW }}>
                <th scope="row">{r + 1}</th>
                {start > 0 && <td />}
                {visible.map((c) => (
                  <td
                    key={c}
                    aria-colindex={c + 2}
                    title={rows[r]?.[c]}
                    className={
                      selected?.c === c && selected.r === r
                        ? "chosen"
                        : query && rows[r]?.[c]?.toLowerCase().includes(query)
                          ? "matched"
                          : ""
                    }
                    onClick={() => setSelected({ r, c })}>
                    {rows[r]?.[c]}
                  </td>
                ))}
                {end < columns && <td />}
              </tr>
            ))}
            {last < count && (
              <tr aria-hidden style={{ height: (count - last) * ROW }} />
            )}
          </tbody>
        </table>
        {!count && (
          <p className="text-center p-6 dp-text-muted">{t("excel_noData")}</p>
        )}
      </div>
    </>
  )
}

export function ExcelViewer({
  blob,
  id,
  cache
}: {
  blob: Blob
  id: string
  cache: SheetCache
}) {
  const [current, setCurrent] = useState(() => cache.get(id))
  const [pending, setPending] = useState<number | null>(null)
  const [error, setError] = useState(false)
  const worker = useRef<Worker>()
  const requested = useRef(0)

  function stop() {
    if (worker.current) {
      worker.current.onmessage = null
      worker.current.onerror = null
      worker.current.terminate()
      worker.current = undefined
    }
  }
  function fail() {
    stop()
    setPending(null)
    setError(true)
  }
  function select(index: number) {
    requested.current = index
    setError(false)
    const hit = cache.get(id, index)
    if (hit) {
      setCurrent(hit)
      setPending(null)
      return
    }
    setPending(index)
    if (worker.current) {
      worker.current.postMessage({ index })
      return
    }
    try {
      const instance = new Worker(
        new URL("../utils/sheet-worker.ts", import.meta.url),
        { type: "module" }
      )
      worker.current = instance
      instance.onerror = fail
      instance.onmessage = ({
        data
      }: {
        data: Sheet | { error: true; index: number }
      }) => {
        if (data.index !== requested.current) return
        if ("error" in data) {
          fail()
          return
        }
        const entry = { id, sheet: data, view: createSheetView() }
        setCurrent(entry)
        setPending(null)
        if (data.names.length === 1) stop()
      }
      instance.postMessage({ blob, index })
    } catch {
      fail()
    }
  }
  useEffect(() => {
    if (!current) select(0)
    return stop
  }, [])
  useLayoutEffect(() => {
    if (current) cache.remember(id, current.sheet, current.view)
  }, [current])
  if (!current)
    return error ? (
      <div role="alert" className="text-red-600">
        {t("excel_parseFailed")}
      </div>
    ) : (
      <div role="status">{t("excel_parsing")}</div>
    )
  const { sheet, view } = current
  return (
    <div className="sheet-view" aria-busy={pending !== null}>
      <ExcelDataGrid key={sheet.index} sheet={sheet} view={view} />
      <div className="sheet-tabs">
        {sheet.names.map((name, index) => (
          <button
            key={name}
            aria-pressed={index === sheet.index}
            onClick={() => {
              if (index === sheet.index) {
                requested.current = index
                setPending(null)
                setError(false)
              } else select(index)
            }}>
            <SheetIcon size={14} />
            {name}
            {index === pending ? " …" : ""}
          </button>
        ))}
        {error && (
          <span role="alert" className="text-red-600">
            {t("excel_parseFailed")}
          </span>
        )}
      </div>
    </div>
  )
}
