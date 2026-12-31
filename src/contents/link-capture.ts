import type { PlasmoCSConfig } from "plasmo"

import { isUrlExcluded, normalizeExcludeSites } from "~utils/exclude-sites"
import { parseDocumentLink } from "~utils/link-parse"
import { detectAppLocale, isAppLocale } from "~utils/locales"

// Only two strings are needed on ordinary web pages.
const labels = {
  de: [
    "DirectPreview-Vorschau (Original-Link lädt weiterhin normal)",
    "DirectPreview-Vorschau"
  ],
  en: [
    "DirectPreview (original link still downloads normally)",
    "DirectPreview preview"
  ],
  es: [
    "Vista previa DirectPreview (el enlace original sigue descargando)",
    "Vista previa DirectPreview"
  ],
  fr: [
    "Aperçu DirectPreview (le lien original télécharge normalement)",
    "Aperçu DirectPreview"
  ],
  it: [
    "Anteprima DirectPreview (il link originale scarica normalmente)",
    "Anteprima DirectPreview"
  ],
  ja: [
    "DirectPreview プレビュー（元のリンクは通常どおりダウンロード）",
    "DirectPreview プレビュー"
  ],
  ko: [
    "DirectPreview 미리보기 (원본 링크는 일반 다운로드)",
    "DirectPreview 미리보기"
  ],
  pt_BR: [
    "Visualização DirectPreview (o link original ainda baixa normalmente)",
    "Visualização DirectPreview"
  ],
  ru: [
    "Предпросмотр DirectPreview (исходная ссылка по-прежнему скачивает)",
    "Предпросмотр DirectPreview"
  ],
  zh_CN: ["DirectPreview 预览（原链接仍为普通下载）", "DirectPreview 预览"]
}
const SETTINGS_STORAGE_KEY = "directpreview_settings"

// Clone one SVG template. No HTML parsing or Trusted Types sink on host pages.
function eyeIcon() {
  const ns = "http://www.w3.org/2000/svg"
  const svg = document.createElementNS(ns, "svg")
  for (const [name, value] of Object.entries({
    width: "14",
    height: "14",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linejoin": "round",
    "aria-hidden": "true"
  })) {
    svg.setAttribute(name, value)
  }
  const path = document.createElementNS(ns, "path")
  path.setAttribute(
    "d",
    "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0"
  )
  svg.append(path)
  return svg
}
const eye = eyeIcon()
export const config: PlasmoCSConfig = {
  matches: ["http://*/*", "https://*/*"],
  run_at: "document_end",
  all_frames: true
}

const buttons = new Map<HTMLAnchorElement, HTMLButtonElement>()
let locale = detectAppLocale(chrome.i18n.getUILanguage())

function injectStyles(): void {
  if (document.getElementById("dp-preview-styles")) return

  const style = document.createElement("style")
  style.id = "dp-preview-styles"
  style.textContent = `
    .dp-preview-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      margin-left: 4px;
      padding: 0;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      background: #f8fafc;
      color: #2563eb;
      cursor: pointer;
      vertical-align: middle;
      flex-shrink: 0;
      transition: all 0.15s ease;
      line-height: 0;
    }
    .dp-preview-btn:hover {
      background: #2563eb;
      border-color: #2563eb;
      color: #fff;
      box-shadow: 0 2px 6px rgba(37, 99, 235, 0.35);
    }
    .dp-preview-btn:active {
      transform: scale(0.95);
    }
  `
  document.head.appendChild(style)
}

function enhance(anchor: HTMLAnchorElement) {
  if (!(anchor instanceof HTMLAnchorElement)) return
  const previous = buttons.get(anchor)
  if (!anchor.isConnected || !parseDocumentLink(anchor)) {
    previous?.remove()
    buttons.delete(anchor)
    return
  }
  if (previous && anchor.nextElementSibling === previous) return
  const btn = previous || document.createElement("button")
  if (!previous) {
    btn.type = "button"
    btn.className = "dp-preview-btn"
    btn.append(eye.cloneNode(true))
    btn.addEventListener("click", (event) => {
      if (!event.isTrusted) return
      event.preventDefault()
      event.stopPropagation()
      const file = parseDocumentLink(anchor)
      if (file)
        void chrome.runtime.sendMessage({ action: "OPEN_PREVIEW", ...file })
    })
    buttons.set(anchor, btn)
  }
  btn.title = labels[locale][0]
  btn.setAttribute("aria-label", labels[locale][1])
  anchor.after(btn)
}

const observer = new MutationObserver((records) => {
  const anchors = new Set<HTMLAnchorElement>()
  for (const record of records) {
    const target = record.target
    const parent = (
      target instanceof Element ? target : target.parentElement
    )?.closest("a")
    if (parent instanceof HTMLAnchorElement) anchors.add(parent)
    for (const nodes of [record.addedNodes, record.removedNodes])
      nodes.forEach((node) => {
        if (node instanceof HTMLAnchorElement) anchors.add(node)
        else if (
          node instanceof HTMLElement &&
          node.childElementCount &&
          !node.classList.contains("dp-preview-btn")
        )
          node.querySelectorAll("a").forEach((a) => anchors.add(a))
      })
  }
  anchors.forEach(enhance)
})

function configure(settings?: { locale?: string; eyeExcludeSites?: string[] }) {
  observer.disconnect()
  buttons.forEach((btn) => btn.remove())
  buttons.clear()
  locale =
    settings?.locale && isAppLocale(settings.locale)
      ? settings.locale
      : detectAppLocale(chrome.i18n.getUILanguage())
  if (
    isUrlExcluded(
      location.href,
      normalizeExcludeSites(settings?.eyeExcludeSites || [])
    )
  )
    return
  injectStyles()
  document.querySelectorAll("a[href]").forEach(enhance)
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ["href", "title", "download"]
  })
}

void chrome.storage.local
  .get(SETTINGS_STORAGE_KEY)
  .then((result) => configure(result[SETTINGS_STORAGE_KEY]))
chrome.storage.onChanged.addListener((changes, area) => {
  const change = changes[SETTINGS_STORAGE_KEY]
  if (
    area === "local" &&
    change &&
    (change.newValue?.locale !== change.oldValue?.locale ||
      JSON.stringify(change.newValue?.eyeExcludeSites) !==
        JSON.stringify(change.oldValue?.eyeExcludeSites))
  )
    configure(change.newValue)
})
