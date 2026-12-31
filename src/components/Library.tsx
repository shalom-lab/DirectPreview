import React, { useEffect, useMemo, useRef, useState } from "react"

import {
  Download,
  Eye,
  Files,
  FileSearch,
  FolderOpen,
  HardDrive,
  History,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Star,
  Trash2,
  X
} from "~components/icons"
import type { PreviewFile } from "~db"
import { useAppSettings } from "~providers/AppSettingsProvider"
import { getCategoryColor } from "~utils/categories"
import { SUPPORTED_TYPES } from "~utils/file"
import { t } from "~utils/i18n"
import { MAX_HISTORY_ITEMS } from "~utils/security"

const nameOrder = new Intl.Collator(undefined, { numeric: true })
const shortDate = new Intl.DateTimeFormat(undefined, {
  month: "2-digit",
  day: "2-digit"
})

export function formatSize(bytes: number) {
  const units = ["B", "KB", "MB", "GB"]
  let index = 0
  while (bytes >= 1024 && index < 3) {
    bytes /= 1024
    index++
  }
  return bytes.toFixed(index ? 1 : 0) + " " + units[index]
}

export function FileMark({ type }: { type: string }) {
  return (
    <span aria-hidden className={"file-mark " + type}>
      {type === "xlsx" ? "X" : type === "pdf" ? "PDF" : "W"}
    </span>
  )
}

export function EmptyView({ open }: { open: () => void }) {
  return (
    <div className="welcome">
      <div className="papers" aria-hidden>
        {["xlsx", "docx", "pdf"].map((type) => (
          <div key={type} className={"paper " + type}>
            <div className="paper-ink" />
            <b>{type.toUpperCase()}</b>
          </div>
        ))}
      </div>
      <h1>{t("library_drop")}</h1>
      <p>{t("library_hint")}</p>
      <button className="primary" onClick={open}>
        <FolderOpen size={18} />
        {t("library_open")}
        <kbd>{navigator.platform.includes("Mac") ? "⌘" : "Ctrl"} O</kbd>
      </button>
      <span className="formats">
        PDF <i /> DOCX <i /> DOC <i /> XLSX
      </span>
    </div>
  )
}

export function Library({
  items,
  activeId,
  open,
  choose,
  settingsPage,
  remove,
  download,
  downloading,
  star,
  close
}: {
  items: PreviewFile[]
  activeId?: string
  open: () => void
  choose: (file: PreviewFile) => void
  settingsPage: () => void
  remove: (files: PreviewFile[]) => void
  download: (files: PreviewFile[]) => void
  downloading: boolean
  star: (file: PreviewFile) => void
  close: () => void
}) {
  const { settings } = useAppSettings()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<string | null>(null)
  const [format, setFormat] = useState("")
  const [order, setOrder] = useState("newest")
  const [favorites, setFavorites] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [selection, setSelection] = useState(new Set<string>())
  const selectAll = useRef<HTMLInputElement>(null)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const result = items.filter(
      (f) =>
        (!favorites || f.favorite) &&
        (!format || format === f.type) &&
        (category === null || category === (f.category || "")) &&
        f.name.toLowerCase().includes(q)
    )
    if (order === "largest") result.sort((a, b) => b.size - a.size)
    if (order === "name")
      result.sort((a, b) => nameOrder.compare(a.name, b.name))
    return result
  }, [items, favorites, format, category, query, order])
  const selected = filtered.filter((f) => selection.has(f.id))
  const all = filtered.length > 0 && selected.length === filtered.length
  const constrained = !!format || category !== null || !!query
  function reset() {
    setCategory(null)
    setFormat("")
    setQuery("")
    setOrder("newest")
    setFavorites(false)
  }
  useEffect(() => {
    setSelection(new Set())
  }, [query, category, format, favorites])
  useEffect(() => {
    if (selectAll.current)
      selectAll.current.indeterminate = !!selected.length && !all
  }, [selected.length, all])
  useEffect(() => {
    if (category && !settings.categories.includes(category)) setCategory(null)
  }, [category, settings.categories])
  return (
    <aside className="library">
      <div className="brand">
        <span className="logo">
          <Eye size={23} />
        </span>{" "}
        DirectPreview
        <button
          className="dp-icon ml-auto"
          title={t("preview_importLocal")}
          onClick={open}>
          <Plus />
        </button>
        <button
          className="dp-icon"
          title={t("preview_settings")}
          onClick={settingsPage}>
          <Settings />
        </button>
        <button
          className="dp-icon mobile"
          title={t("library_close")}
          onClick={close}>
          <X />
        </button>
      </div>
      <div className="library-tools">
        <div className="flex gap-2">
          <label className="dp-field">
            <Search size={16} />
            <input
              type="search"
              id="library-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("preview_filterPlaceholder")}
            />
          </label>
          <button
            className="dp-icon filters"
            title={t("library_filters")}
            aria-expanded={showFilters}
            aria-pressed={
              showFilters || !!format || category !== null || order !== "newest"
            }
            onClick={() => setShowFilters(!showFilters)}>
            <SlidersHorizontal />
          </button>
        </div>
        {showFilters && (
          <div className="filter-options">
            <select
              aria-label={t("library_formats")}
              value={format}
              onChange={(e) => setFormat(e.target.value)}>
              <option value="">{t("library_formats")}</option>
              {SUPPORTED_TYPES.map((type) => (
                <option value={type} key={type}>
                  {type.toUpperCase()}
                </option>
              ))}
            </select>
            <select
              aria-label={t("library_filters")}
              value={order}
              onChange={(e) => setOrder(e.target.value)}>
              {["newest", "name", "largest"].map((option) => (
                <option key={option} value={option}>
                  {t("library_" + option)}
                </option>
              ))}
            </select>
            {!!settings.categories.length && (
              <select
                aria-label={t("preview_filter_category")}
                value={category === null ? "*" : "c:" + category}
                onChange={(e) =>
                  setCategory(
                    e.target.value === "*" ? null : e.target.value.slice(2)
                  )
                }>
                <option value="*">{t("preview_filter_category_all")}</option>
                <option value="c:">{t("preview_category_none")}</option>
                {settings.categories.map((name) => (
                  <option key={name} value={"c:" + name}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        <div className="library-tabs">
          <button aria-pressed={!favorites} onClick={() => setFavorites(false)}>
            <History />
            {t("library_recent")}
          </button>
          <button aria-pressed={favorites} onClick={() => setFavorites(true)}>
            <Star />
            {t("library_favorites")}
          </button>
        </div>
      </div>
      {filtered.length > 0 && (
        <div className="selection">
          <label>
            <input
              ref={selectAll}
              type="checkbox"
              checked={all}
              onChange={() =>
                setSelection(new Set(all ? [] : filtered.map((f) => f.id)))
              }
            />
            {t("preview_selectAll")} ·{" "}
            {selected.length ? selected.length + " / " : ""}
            {filtered.length}
          </label>
          {!!selected.length && (
            <>
              <button
                className="dp-icon"
                title={t("preview_batchDownload")}
                disabled={downloading}
                onClick={() => download(selected)}>
                <Download />
              </button>
              <button
                className="dp-icon danger"
                title={t("preview_delete")}
                onClick={() => remove(selected)}>
                <Trash2 />
              </button>
              <button
                className="dp-icon"
                title={t("preview_cancel")}
                onClick={() => setSelection(new Set())}>
                <X />
              </button>
            </>
          )}
        </div>
      )}
      <div className="library-list">
        {!filtered.length && (
          <div className="no-files">
            {constrained ? <FileSearch /> : favorites ? <Star /> : <Files />}
            {constrained
              ? t("doc_search_none")
              : favorites
                ? t("library_noFavorites")
                : t("preview_noHistory")}
            {constrained && (
              <button onClick={reset}>{t("excel_clearFilters")}</button>
            )}
          </div>
        )}
        {filtered.map((f) => (
          <div
            key={f.id}
            className={
              "entry" +
              (activeId === f.id
                ? " current"
                : selection.has(f.id)
                  ? " checked"
                  : "")
            }>
            <label className="file-check">
              <FileMark type={f.type} />
              <input
                type="checkbox"
                checked={selection.has(f.id)}
                aria-label={f.name}
                onChange={() => {
                  const next = new Set(selection)
                  if (!next.delete(f.id)) next.add(f.id)
                  setSelection(next)
                }}
              />
            </label>
            <button
              className="entry-open"
              title={f.name}
              aria-current={activeId === f.id}
              onClick={() => choose(f)}>
              <strong>{f.name}</strong>
              <small>
                {formatSize(f.size)} <i /> {shortDate.format(f.createdAt)}
                {f.category && (
                  <span
                    style={{
                      color: getCategoryColor(f.category).text,
                      background: getCategoryColor(f.category).bg
                    }}>
                    {f.category}
                  </span>
                )}
              </small>
            </button>
            <div className="entry-actions">
              <button
                className={"dp-icon" + (f.favorite ? " starred" : "")}
                title={t(
                  f.favorite ? "library_unfavorite" : "library_favorites"
                )}
                onClick={() => star(f)}>
                <Star />
              </button>
              <button
                className="dp-icon"
                title={t("preview_directDownload")}
                disabled={downloading}
                onClick={() => download([f])}>
                <Download />
              </button>
              <button
                className="dp-icon danger"
                title={t("preview_delete")}
                onClick={() => remove([f])}>
                <Trash2 />
              </button>
            </div>
          </div>
        ))}
      </div>
      <footer>
        <HardDrive size={15} />
        {t("library_local")} ·{" "}
        {formatSize(items.reduce((n, f) => n + f.size, 0))}
        <span>
          {items.length} / {MAX_HISTORY_ITEMS}
        </span>
      </footer>
    </aside>
  )
}
