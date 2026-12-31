import * as pdfjsLib from "pdfjs-dist"
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react"

import { DocumentSearchBar } from "~components/DocumentSearchBar"
import { validateFileBytes } from "~utils/file"
import { t } from "~utils/i18n"
import { findPdfMatches, type PdfTextMatch } from "~utils/pdf-search"
import { normalizeSearchQuery } from "~utils/text-highlight"

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString()

/** 逻辑缩放（CSS 像素）；实际位图会再乘 devicePixelRatio */
const SCALE = 1.5

type ViewMode = "page" | "scroll"

interface PdfViewerProps {
  blob: Blob
}

function getOutputScale() {
  return Math.min(window.devicePixelRatio || 1, 3)
}

function HighlightLayer({
  matches,
  activeIndex,
  pageNum,
  pageWidth,
  pageHeight
}: {
  matches: PdfTextMatch[]
  activeIndex: number
  pageNum: number
  pageWidth: number
  pageHeight: number
}) {
  if (!pageWidth || !pageHeight) return null

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {matches.map((match, index) => {
        if (match.pageNum !== pageNum) return null
        return (
          <div
            key={`${pageNum}-${index}-${match.left}-${match.top}`}
            data-pdf-hit={index}
            className={`dp-pdf-hit${
              index === activeIndex ? " dp-pdf-hit-active" : ""
            }`}
            style={{
              left: `${(match.left / pageWidth) * 100}%`,
              top: `${(match.top / pageHeight) * 100}%`,
              width: `${(match.width / pageWidth) * 100}%`,
              height: `${(match.height / pageHeight) * 100}%`
            }}
          />
        )
      })}
    </div>
  )
}

type PageSize = { width: number; height: number }
interface PageSlotProps {
  initialSize: PageSize
  pdf: pdfjsLib.PDFDocumentProxy
  pageNum: number
  active: boolean
  matches: PdfTextMatch[]
  activeMatchIndex: number
  onVisible?: (pageNum: number, ratio: number) => void
}

function PageSlot({
  initialSize,
  pdf,
  pageNum,
  active,
  matches,
  activeMatchIndex,
  onVisible
}: PageSlotProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const taskRef = useRef<pdfjsLib.RenderTask | null>(null)
  const [placeholder, setPlaceholder] = useState(initialSize)
  const [ready, setReady] = useState(false)

  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el || !onVisible) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        onVisible(pageNum, entry.isIntersecting ? entry.intersectionRatio : 0)
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1], rootMargin: "0px" }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [pageNum, onVisible])

  useEffect(() => {
    if (!active) {
      taskRef.current?.cancel()
      taskRef.current = null
      const canvas = canvasRef.current
      if (canvas) {
        canvas.width = 0
        canvas.height = 0
        canvas.style.width = ""
        canvas.style.height = ""
      }
      setReady(false)
      return
    }

    let cancelled = false
    const canvas = canvasRef.current
    if (!canvas) return

    setFailed(false)
    const run = async () => {
      try {
        const page = await pdf.getPage(pageNum)
        if (cancelled) return

        taskRef.current?.cancel()

        const outputScale = getOutputScale()
        const viewport = page.getViewport({ scale: SCALE })
        const cssWidth = Math.floor(viewport.width)
        const cssHeight = Math.floor(viewport.height)
        const context = canvas.getContext("2d")
        if (!context) return

        canvas.width = Math.floor(cssWidth * outputScale)
        canvas.height = Math.floor(cssHeight * outputScale)
        canvas.style.width = `${cssWidth}px`
        canvas.style.height = "auto"
        setPlaceholder({ width: cssWidth, height: cssHeight })

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined

        const task = page.render({
          canvasContext: context,
          viewport,
          transform
        })
        taskRef.current = task
        await task.promise
        if (!cancelled) setReady(true)
      } catch (err) {
        if (
          err instanceof Error &&
          err.message.includes("Rendering cancelled")
        ) {
          return
        }
        if (!cancelled) setFailed(true)
      }
    }

    void run()

    return () => {
      cancelled = true
      taskRef.current?.cancel()
      taskRef.current = null
    }
  }, [pdf, pageNum, active])

  return (
    <div
      ref={wrapRef}
      data-page={pageNum}
      className="relative mx-auto shadow-sm border rounded overflow-hidden bg-white"
      style={{
        borderColor: "var(--dp-border)",
        width: placeholder.width,
        maxWidth: "100%",
        aspectRatio: `${placeholder.width} / ${placeholder.height}`
      }}>
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-sm">
          {failed
            ? t("pdf_parseFailed")
            : active
              ? t("pdf_rendering")
              : `${pageNum}`}
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={`block max-w-full h-auto ${ready ? "opacity-100" : "opacity-0"}`}
      />
      {active && (
        <HighlightLayer
          matches={matches}
          activeIndex={activeMatchIndex}
          pageNum={pageNum}
          pageWidth={placeholder.width}
          pageHeight={placeholder.height}
        />
      )}
    </div>
  )
}

function ContinuousScrollView({
  initialSize,
  pdf,
  total,
  matches,
  activeMatchIndex,
  focusPage,
  onCurrentPage
}: {
  pdf: pdfjsLib.PDFDocumentProxy
  initialSize: PageSize
  total: number
  matches: PdfTextMatch[]
  activeMatchIndex: number
  focusPage: number | null
  onCurrentPage: (page: number) => void
}) {
  const visibleRef = useRef(new Map<number, number>())
  const [activePages, setActivePages] = useState(new Set([1]))
  useEffect(() => {
    if (!focusPage) return
    document
      .querySelector('[data-page="' + focusPage + '"]')
      ?.scrollIntoView({ block: "start" })
  }, [focusPage])

  const handleVisible = useCallback(
    (pageNum: number, ratio: number) => {
      const visible = visibleRef.current
      if (ratio > 0) visible.set(pageNum, ratio)
      else visible.delete(pageNum)
      if (!visible.size) return
      let best = 0
      let current = 1
      const next = new Set<number>()
      for (const [page, r] of visible) {
        if (r > best) {
          best = r
          current = page
        }
        next.add(page - 1)
        next.add(page)
        next.add(page + 1)
      }
      onCurrentPage(current)
      setActivePages((prev) =>
        prev.size === next.size && [...prev].every((p) => next.has(p))
          ? prev
          : next
      )
    },
    [onCurrentPage]
  )

  return (
    <div className="flex flex-col items-center gap-4 w-full">
      {Array.from({ length: total }, (_, i) => i + 1).map((pageNum) => (
        <PageSlot
          initialSize={initialSize}
          key={pageNum}
          pdf={pdf}
          pageNum={pageNum}
          active={activePages.has(pageNum)}
          matches={matches}
          activeMatchIndex={activeMatchIndex}
          onVisible={handleVisible}
        />
      ))}
    </div>
  )
}

export function PdfViewer({ blob }: PdfViewerProps) {
  const [error, setError] = useState(false)
  const [pdf, setPdf] = useState<pdfjsLib.PDFDocumentProxy | null>(null)
  const [initialSize, setInitialSize] = useState<PageSize>()
  const [mode, setMode] = useState<ViewMode>("scroll")
  const [current, setCurrent] = useState(1)
  const [focusPage, setFocusPage] = useState<number | null>(null)
  const [query, setQuery] = useState("")
  const [matches, setMatches] = useState<PdfTextMatch[]>([])
  const [activeMatchIndex, setActiveMatchIndex] = useState(0)
  const [searching, setSearching] = useState(false)
  const toolbar = useRef<HTMLDivElement>(null)
  const pageInfo = { current, total: pdf?.numPages || 0 }

  useEffect(() => {
    let cancelled = false
    let task: pdfjsLib.PDFDocumentLoadingTask | undefined
    async function load() {
      try {
        const bytes = new Uint8Array(await blob.arrayBuffer())
        if (cancelled) return
        if (!validateFileBytes(bytes, "pdf")) throw Error()
        task = pdfjsLib.getDocument({ data: bytes })
        const doc = await task.promise
        const first = await doc.getPage(1)
        if (cancelled) return
        const { width, height } = first.getViewport({ scale: SCALE })
        setInitialSize({ width: Math.floor(width), height: Math.floor(height) })
        setPdf(doc)
      } catch {
        if (!cancelled) setError(true)
      }
    }
    void load()
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [blob])

  useLayoutEffect(() => {
    if (mode === "page")
      toolbar.current?.closest(".reading-area")?.scrollTo(0, 0)
  }, [mode, current])

  useEffect(() => {
    const q = normalizeSearchQuery(query)
    setMatches([])
    setActiveMatchIndex(0)
    if (!pdf || !q) {
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    void findPdfMatches(pdf, q, SCALE, () => cancelled)
      .then((found) => {
        if (cancelled) return
        setMatches(found)
        if (found.length) {
          setCurrent(found[0].pageNum)
          setFocusPage(found[0].pageNum)
        }
      })
      .catch(() => {
        if (!cancelled) setMatches([])
      })
      .finally(() => {
        if (!cancelled) setSearching(false)
      })
    return () => {
      cancelled = true
    }
  }, [pdf, query])

  useEffect(() => {
    if (!matches.length) return
    const frame = requestAnimationFrame(() =>
      document
        .querySelector(".dp-pdf-hit-active")
        ?.scrollIntoView({ block: "center" })
    )
    return () => cancelAnimationFrame(frame)
  }, [activeMatchIndex, matches])

  function goToPage(delta: number) {
    const next = current + delta
    if (next < 1 || next > pageInfo.total) return
    setCurrent(next)
    setFocusPage(next)
    if (mode === "scroll")
      document
        .querySelector('[data-page="' + next + '"]')
        ?.scrollIntoView({ block: "start" })
  }
  function goToMatch(delta: number) {
    if (!matches.length) return
    const index = (activeMatchIndex + delta + matches.length) % matches.length
    setActiveMatchIndex(index)
    goToPage(matches[index].pageNum - current)
  }
  function switchMode(next: ViewMode) {
    if (next === mode) return
    setFocusPage(current)
    setMode(next)
  }

  if (error) {
    return <div className="text-red-500 text-sm">{t("pdf_parseFailed")}</div>
  }

  if (!pdf || !initialSize)
    return <div className="loading">{t("pdf_rendering")}</div>

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <div ref={toolbar} className="pdf-tools">
        <DocumentSearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={matches.length}
          activeIndex={activeMatchIndex}
          onPrev={() => goToMatch(-1)}
          onNext={() => goToMatch(1)}
          searching={searching}
        />
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
          <div
            className="flex rounded-md border overflow-hidden"
            style={{ borderColor: "var(--dp-border)" }}>
            <button
              type="button"
              onClick={() => switchMode("page")}
              className={`px-3 py-1 transition-colors ${
                mode === "page"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 hover:bg-slate-200"
              }`}>
              {t("pdf_mode_page")}
            </button>
            <button
              type="button"
              onClick={() => switchMode("scroll")}
              className={`px-3 py-1 transition-colors ${
                mode === "scroll"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 hover:bg-slate-200"
              }`}>
              {t("pdf_mode_scroll")}
            </button>
          </div>

          <div className="flex items-center gap-2 justify-center">
            <button
              type="button"
              onClick={() => goToPage(-1)}
              disabled={mode !== "page" || pageInfo.current <= 1}
              className={`px-3 py-1 rounded-md bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed ${
                mode !== "page" ? "hidden" : ""
              }`}>
              {t("pdf_prev")}
            </button>
            <span className="tabular-nums whitespace-nowrap">
              <input
                className="page-index"
                type="number"
                min={1}
                max={pageInfo.total}
                aria-label={t("pdf_mode_page")}
                key={pageInfo.current}
                defaultValue={pageInfo.current}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur()
                  if (e.key === "Escape") {
                    e.currentTarget.value = String(pageInfo.current)
                    e.currentTarget.blur()
                  }
                }}
                onBlur={(e) => {
                  const next = Number(e.currentTarget.value)
                  e.currentTarget.value = String(pageInfo.current)
                  if (
                    !Number.isInteger(next) ||
                    next < 1 ||
                    next > pageInfo.total ||
                    next === pageInfo.current
                  )
                    return
                  goToPage(next - pageInfo.current)
                }}
              />{" "}
              / {pageInfo.total}
            </span>
            <button
              type="button"
              onClick={() => goToPage(1)}
              disabled={mode !== "page" || pageInfo.current >= pageInfo.total}
              className={`px-3 py-1 rounded-md bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed ${
                mode !== "page" ? "hidden" : ""
              }`}>
              {t("pdf_next")}
            </button>
          </div>
        </div>
      </div>
      {mode === "page" ? (
        <PageSlot
          key={current}
          initialSize={initialSize}
          active
          pageNum={current}
          pdf={pdf}
          matches={matches}
          activeMatchIndex={activeMatchIndex}
        />
      ) : (
        <ContinuousScrollView
          initialSize={initialSize}
          pdf={pdf}
          total={pageInfo.total}
          matches={matches}
          activeMatchIndex={activeMatchIndex}
          focusPage={focusPage}
          onCurrentPage={setCurrent}
        />
      )}
    </div>
  )
}
