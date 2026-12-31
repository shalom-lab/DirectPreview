import { useLiveQuery } from "dexie-react-hooks"
import React, { lazy, memo, Suspense, useEffect, useRef, useState } from "react"

import {
  Check,
  Download,
  Link2,
  LoaderCircle,
  PanelLeft,
  Pencil,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  UploadCloud,
  X
} from "~components/icons"
import { EmptyView, FileMark, formatSize, Library } from "~components/Library"
import {
  buildPreviewRecord,
  createFromLocalFile,
  db,
  savePreviewRecord,
  updateFileCategory,
  type PreviewFile
} from "~db"
import {
  AppSettingsProvider,
  useAppSettings
} from "~providers/AppSettingsProvider"
import { downloadFiles } from "~utils/download"
import {
  consumePendingPreview,
  fetchRemoteFile,
  SUPPORTED_TYPES
} from "~utils/file"
import { t } from "~utils/i18n"
import { sanitizeFilename } from "~utils/security"
import { SheetCache } from "~utils/sheet-cache"

import "~style.css"
import "~workspace.css"

const Excel = lazy(() =>
  import("~components/ExcelViewer").then((m) => ({ default: m.ExcelViewer }))
)
const Pdf = lazy(() =>
  import("~components/PdfViewer").then((m) => ({ default: m.PdfViewer }))
)
const Word = lazy(() =>
  import("~components/WordViewer").then((m) => ({ default: m.WordViewer }))
)
const Settings = lazy(() =>
  import("~components/SettingsContent").then((m) => ({
    default: m.SettingsContent
  }))
)

const Viewer = memo(
  function Viewer({ file, cache }: { file: PreviewFile; cache: SheetCache }) {
    useAppSettings()
    // Blobs are immutable for a given id, even when live queries return fresh objects.
    const blob = useRef(file.blob).current
    if (file.type === "xlsx")
      return <Excel blob={blob} id={file.id} cache={cache} />
    if (file.type === "pdf") return <Pdf blob={blob} />
    return <Word blob={blob} declaredType={file.type} />
  },
  (a, b) => a.file.id === b.file.id
)

function Modal({
  children,
  close,
  label
}: {
  children: React.ReactNode
  close: () => void
  label: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="dp-modal"
      aria-label={label}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}>
      <div>{children}</div>
    </dialog>
  )
}

function Dashboard() {
  const { settings, ready, updateSettings } = useAppSettings()
  const items = useLiveQuery(() =>
    db.files.orderBy("createdAt").reverse().toArray()
  )
  const [cache] = useState(() => new SheetCache())
  useEffect(() => {
    if (items) cache.retain(new Set(items.map((file) => file.id)))
  }, [items, cache])
  const [activeId, setActiveId] = useState(() =>
    new URLSearchParams(location.search).get("id")
  )
  const active = items?.find((f) => f.id === activeId)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [drag, setDrag] = useState(false)
  const [sidebar, setSidebar] = useState(() => innerWidth > 760)
  const [showSettings, setShowSettings] = useState(false)
  const [deleting, setDeleting] = useState<PreviewFile[]>([])
  const [draft, setDraft] = useState<string | null>(null)
  const [categoryDraft, setCategoryDraft] = useState<string | null>(null)
  const [messages, setMessages] = useState<{ text: string; error: boolean }[]>(
    []
  )
  const input = useRef<HTMLInputElement>(null)
  const booted = useRef(false)
  const choice = useRef(0)
  const message = messages[0]
  const notify = (text: string, error = true) =>
    setMessages((prev) =>
      prev.some((m) => m.text === text) ? prev : [...prev, { text, error }]
    )
  const dismiss = () => setMessages((queue) => queue.slice(1))
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(dismiss, message.error ? 6500 : 2200)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    if (!ready || booted.current) return
    booted.current = true
    const query = new URLSearchParams(location.search)
    if (!query.has("url") && query.get("from") !== "session") return
    const startChoice = choice.current
    setBusy(true)
    void (async () => {
      try {
        const payload =
          query.get("from") === "session"
            ? await consumePendingPreview(query.get("key") || undefined)
            : {
                url: query.get("url"),
                name: query.get("name") || "document",
                type: query.get("type") || ""
              }
        if (!payload?.url) throw Error(t("error_initFailed"))
        const fetched = await fetchRemoteFile(
          payload.url,
          payload.name,
          payload.type
        )
        const record = buildPreviewRecord({ ...fetched, url: payload.url })
        await savePreviewRecord(record)
        if (choice.current === startChoice) choose(record)
      } catch (e) {
        notify(e instanceof Error ? e.message : t("error_fetchFailed"))
      } finally {
        setBusy(false)
      }
    })()
  }, [ready])
  useEffect(() => {
    if (!items || busy || !ready) return
    if (!active && activeId && items.length === 0) {
      setDraft(null)
      setCategoryDraft(null)
    }
    document.title = active ? active.name + " · DirectPreview" : "DirectPreview"
    history.replaceState(
      null,
      "",
      location.pathname + (active ? "?id=" + active.id : "")
    )
  }, [items, active, busy, ready])
  useEffect(() => {
    const media = matchMedia("(max-width:760px)")
    const resize = () => setSidebar(!media.matches)
    media.addEventListener("change", resize)
    return () => media.removeEventListener("change", resize)
  }, [])
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return
      const control = e.ctrlKey || e.metaKey
      if (control && e.code === "KeyO") {
        e.preventDefault()
        open()
      }
      if (control && e.code === "KeyK") {
        e.preventDefault()
        setSidebar(true)
        requestAnimationFrame(() =>
          document.getElementById("library-search")?.focus()
        )
      }
      if (control && e.code === "KeyF" && active) {
        const search = document.querySelector<HTMLInputElement>(
          ".viewer input[type=search]"
        )
        if (search) {
          e.preventDefault()
          search.focus()
          search.select()
        }
      }
      if (e.key === "Escape" && innerWidth <= 760) setSidebar(false)
    }
    document.addEventListener("keydown", keydown)
    return () => document.removeEventListener("keydown", keydown)
  }, [active, busy, showSettings])
  function choose(file?: PreviewFile) {
    choice.current++
    setDraft(null)
    setCategoryDraft(null)
    setActiveId(file?.id || null)
    if (innerWidth <= 760) setSidebar(false)
  }
  function open() {
    if (!busy && !showSettings) input.current?.click()
  }
  async function importFiles(files: File[]) {
    if (!files.length || busy || showSettings) return
    setBusy(true)
    const startChoice = choice.current
    const failed: string[] = []
    let last: PreviewFile | undefined
    try {
      for (const file of files) {
        try {
          last = await createFromLocalFile(file)
        } catch (e) {
          failed.push(
            file.name +
              " · " +
              (e instanceof Error ? e.message : t("error_localReadFailed"))
          )
        }
      }
      if (last && choice.current === startChoice) choose(last)
      if (failed.length)
        notify(
          files.length === 1
            ? failed[0]
            : t("error_batchImportPartial", [
                String(files.length - failed.length),
                String(failed.length),
                failed.slice(0, 3).join(" / ")
              ])
        )
    } finally {
      setBusy(false)
    }
  }
  async function download(files: PreviewFile[]) {
    if (downloading) return
    setDownloading(true)
    try {
      await downloadFiles(files)
    } catch {
      notify(t("error_downloadFailed"))
    } finally {
      setDownloading(false)
    }
  }
  async function remove() {
    const ids = deleting.map((f) => f.id)
    setDeleting([])
    try {
      await db.files.bulkDelete(ids)
      if (active && ids.includes(active.id)) choose()
      notify(t("library_deleted"), false)
    } catch {
      notify(t("error_deleteFailed"))
    }
  }
  async function star(file: PreviewFile) {
    try {
      await db.files.update(file.id, { favorite: !file.favorite })
    } catch {
      notify(t("library_saveFailed"))
    }
  }
  async function rename() {
    if (!active || draft === null) return
    const value = draft.trim()
    setDraft(null)
    if (!value) return
    const stem = value.replace(/\.(docx?|xlsx|pdf)$/i, "")
    if (!stem) return
    try {
      await db.files.update(active.id, {
        name: sanitizeFilename(stem + "." + active.type)
      })
    } catch {
      notify(t("error_renameFailed"))
    }
  }
  async function changeCategory(value: string) {
    if (!active) return
    const name = value.trim()
    setCategoryDraft(null)
    try {
      if (name && !settings.categories.includes(name))
        await updateSettings({ categories: [...settings.categories, name] })
      await updateFileCategory(active.id, name)
    } catch {
      notify(t("error_categoryFailed"))
    }
  }
  const edit = () => active && setDraft(active.name.replace(/\.[^.]+$/, ""))
  return (
    <div
      className={"dp-themed dashboard" + (sidebar ? " expanded" : "")}
      onDragOver={(e) => {
        e.preventDefault()
        if (!busy && e.dataTransfer.types.includes("Files")) setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        void importFiles(Array.from(e.dataTransfer.files))
      }}>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={SUPPORTED_TYPES.map((type) => "." + type).join(",")}
        onChange={(e) => {
          void importFiles(Array.from(e.currentTarget.files || []))
          e.currentTarget.value = ""
        }}
      />
      <Library
        items={items || []}
        activeId={active?.id}
        choose={choose}
        open={open}
        settingsPage={() => setShowSettings(true)}
        download={download}
        downloading={downloading}
        remove={setDeleting}
        star={star}
        close={() => setSidebar(false)}
      />
      {sidebar && (
        <button
          className="scrim mobile"
          aria-label={t("library_close")}
          onClick={() => setSidebar(false)}
        />
      )}
      <main>
        <header className="reader-head">
          <button
            title={t("library_sidebar")}
            aria-expanded={sidebar}
            className="dp-icon"
            onClick={() => setSidebar(!sidebar)}>
            <PanelLeft />
          </button>
          <i />
          {active ? (
            <>
              <FileMark type={active.type} />
              <div className="name-group">
                {draft !== null ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void rename()
                    }}>
                    <input
                      autoFocus
                      onFocus={(e) => e.target.select()}
                      maxLength={249}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onBlur={rename}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setDraft(null)
                      }}
                    />
                    .{active.type}
                  </form>
                ) : (
                  <div className="flex items-center gap-1">
                    <h1 title={active.name} onDoubleClick={edit}>
                      {active.name}
                    </h1>
                    <button
                      className="dp-icon"
                      title={t("preview_rename")}
                      onClick={edit}>
                      <Pencil />
                    </button>
                  </div>
                )}
                <small>
                  {formatSize(active.size)} ·{" "}
                  {new Date(active.createdAt).toLocaleString()}
                </small>
              </div>
              {categoryDraft === null ? (
                <label className="tag-control">
                  <Tag size={14} />
                  <select
                    aria-label={t("preview_category")}
                    value={active.category ? "c:" + active.category : ""}
                    onChange={(e) => {
                      if (e.target.value === "+") setCategoryDraft("")
                      else void changeCategory(e.target.value.slice(2))
                    }}>
                    <option value="">{t("preview_category_none")}</option>
                    {settings.categories.map((name) => (
                      <option key={name} value={"c:" + name}>
                        {name}
                      </option>
                    ))}
                    <option value="+">+ {t("library_newCategory")}</option>
                  </select>
                </label>
              ) : (
                <form
                  className="tag-control"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (categoryDraft.trim()) void changeCategory(categoryDraft)
                  }}>
                  <input
                    autoFocus
                    placeholder={t("library_newCategory")}
                    value={categoryDraft}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setCategoryDraft(null)
                    }}
                    onChange={(e) => setCategoryDraft(e.target.value)}
                  />
                  <button title={t("library_newCategory")}>
                    <Check size={16} />
                  </button>
                  <button
                    type="button"
                    title={t("preview_cancel")}
                    onClick={() => setCategoryDraft(null)}>
                    <X size={16} />
                  </button>
                </form>
              )}
              <button
                className={"dp-icon" + (active.favorite ? " starred" : "")}
                title={t(
                  active.favorite ? "library_unfavorite" : "library_favorites"
                )}
                onClick={() => star(active)}>
                <Star />
              </button>
              {active.url && (
                <button
                  className="dp-icon"
                  title={t("preview_downloadFromUrl")}
                  onClick={() =>
                    chrome.runtime.sendMessage({
                      action: "ROUTE_NATIVE_DOWNLOAD",
                      url: active.url
                    })
                  }>
                  <Link2 />
                </button>
              )}
              <button
                className="dp-icon danger"
                title={t("preview_delete")}
                onClick={() => setDeleting([active])}>
                <Trash2 />
              </button>
              <button
                className="dp-icon primary"
                disabled={downloading}
                title={t("preview_directDownload")}
                onClick={() => download([active])}>
                <Download />
              </button>
              <button
                className="dp-icon"
                title={t("library_close")}
                onClick={() => choose()}>
                <X />
              </button>
            </>
          ) : (
            <>
              <h1>{t("library_workspace")}</h1>
              <span className="privacy">
                <ShieldCheck size={16} />
                {t("library_local")}
              </span>
            </>
          )}
        </header>
        <section
          key={active?.id}
          className={"dp-dot-grid reading-area " + (active?.type || "")}>
          <Suspense
            fallback={<div className="loading">{t("library_opening")}</div>}>
            {active ? (
              <div className="viewer">
                <Viewer file={active} cache={cache} />
              </div>
            ) : (
              !busy && <EmptyView open={open} />
            )}
          </Suspense>
        </section>
      </main>
      {(busy || downloading) && (
        <div className="pending" role="status">
          <LoaderCircle className="animate-spin" size={16} />
          {t(busy ? "library_opening" : "preview_batchDownloading")}
        </div>
      )}
      {message && (
        <div
          className={"toast" + (message.error ? " failed" : "")}
          role="status">
          {message.text}
          <button title={t("library_close")} onClick={dismiss}>
            <X size={16} />
          </button>
        </div>
      )}
      {drag && (
        <div className="drop-screen">
          <UploadCloud />
          {t("library_release")}
        </div>
      )}
      {!!deleting.length && (
        <Modal
          close={() => setDeleting([])}
          label={t("preview_confirmDeleteTitle")}>
          <div className="confirm">
            <h2>{t("preview_confirmDeleteTitle")}</h2>
            <p>
              {deleting.length === 1
                ? t("preview_confirmDeleteOne", deleting[0].name)
                : t("library_deleteMany", String(deleting.length))}
            </p>
            <div>
              <button onClick={() => setDeleting([])}>
                {t("preview_cancel")}
              </button>
              <button onClick={remove}>{t("preview_confirmDeleteBtn")}</button>
            </div>
          </div>
        </Modal>
      )}
      {showSettings && (
        <Modal label={t("settings_title")} close={() => setShowSettings(false)}>
          <Suspense
            fallback={<div className="p-6">{t("library_opening")}</div>}>
            <Settings onClose={() => setShowSettings(false)} />
          </Suspense>
        </Modal>
      )}
    </div>
  )
}

export default function PreviewTab() {
  return (
    <AppSettingsProvider>
      <Dashboard />
    </AppSettingsProvider>
  )
}
