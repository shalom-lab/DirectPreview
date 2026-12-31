import { useLiveQuery } from "dexie-react-hooks"
import React, { useEffect, useState } from "react"

import { Eye, Star, X } from "~components/icons"
import { db, syncFileCategoriesAfterSettingsChange } from "~db"
import {
  openDashboardPage,
  useAppSettings,
  type ThemeId
} from "~providers/AppSettingsProvider"
import { diffCategories, normalizeCategories } from "~utils/categories"
import { normalizeExcludeSites } from "~utils/exclude-sites"
import { GITHUB_REPO_URL } from "~utils/github"
import { LOCALE_OPTIONS } from "~utils/locales"
import type { LocaleId } from "~utils/settings"
import { THEMES } from "~utils/settings"

const THEME_OPTIONS: ThemeId[] = [
  "default",
  "eye-green",
  "eye-yellow",
  "eye-blue"
]

const THEME_LABEL_KEYS: Record<ThemeId, string> = {
  default: "settings_theme_default",
  "eye-green": "settings_theme_eye_green",
  "eye-yellow": "settings_theme_eye_yellow",
  "eye-blue": "settings_theme_eye_blue"
}

type SettingsTab = "general" | "categories" | "eye" | "data"

const TAB_DEFS: { id: SettingsTab; labelKey: string }[] = [
  { id: "general", labelKey: "settings_tab_general" },
  { id: "categories", labelKey: "settings_tab_categories" },
  { id: "eye", labelKey: "settings_tab_eye" },
  { id: "data", labelKey: "settings_tab_data" }
]

const cardStyle = {
  backgroundColor: "var(--dp-sidebar-bg)",
  borderColor: "var(--dp-border)"
} as const

function SettingsCard({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-xl border p-5 shadow-sm" style={cardStyle}>
      <h2
        className="text-sm font-semibold mb-4"
        style={{ color: "var(--dp-text)" }}>
        {title}
      </h2>
      {children}
    </section>
  )
}

export function SettingsContent({
  onClose = openDashboardPage
}: {
  onClose?: () => void
}) {
  const { settings, ready, updateSettings, t } = useAppSettings()
  const [activeTab, setActiveTab] = useState<SettingsTab>("general")
  const [categoriesDraft, setCategoriesDraft] = useState("")
  const [categoriesSaving, setCategoriesSaving] = useState(false)
  const [excludeDraft, setExcludeDraft] = useState("")
  const [excludeSaving, setExcludeSaving] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [clearMessage, setClearMessage] = useState<string | null>(null)

  const historyCount = useLiveQuery(() => db.files.count(), []) ?? 0

  useEffect(() => {
    if (!ready) return
    setCategoriesDraft(settings.categories.join("\n"))
  }, [ready, settings.categories])

  useEffect(() => {
    if (!ready) return
    setExcludeDraft(settings.eyeExcludeSites.join("\n"))
  }, [ready, settings.eyeExcludeSites])

  const saveCategories = async () => {
    const previous = settings.categories
    const next = normalizeCategories(categoriesDraft)
    setCategoriesDraft(next.join("\n"))

    if (
      previous.length === next.length &&
      previous.every((name, i) => name === next[i])
    ) {
      return
    }

    setCategoriesSaving(true)
    try {
      const { renames, deleted } = diffCategories(previous, next)
      await updateSettings({ categories: next })
      await syncFileCategoriesAfterSettingsChange(renames, deleted)
    } catch {
      setClearMessage(t("library_saveFailed"))
    } finally {
      setCategoriesSaving(false)
    }
  }

  const saveExcludeSites = async () => {
    const previous = settings.eyeExcludeSites
    const next = normalizeExcludeSites(excludeDraft)
    setExcludeDraft(next.join("\n"))

    if (
      previous.length === next.length &&
      previous.every((name, i) => name === next[i])
    ) {
      return
    }

    setExcludeSaving(true)
    try {
      await updateSettings({ eyeExcludeSites: next })
    } catch {
      setClearMessage(t("library_saveFailed"))
    } finally {
      setExcludeSaving(false)
    }
  }

  const switchTab = (tab: SettingsTab) => {
    if (tab === activeTab) return

    setActiveTab(tab)
  }

  const executeClearAll = async () => {
    setClearing(true)
    setClearMessage(null)
    try {
      await db.files.clear()
      setClearConfirmOpen(false)
      setClearMessage(t("settings_clearAll_done"))
    } catch {
      setClearMessage(t("error_deleteFailed"))
    } finally {
      setClearing(false)
    }
  }

  if (!ready) {
    return (
      <div className="dp-themed p-5 flex items-center justify-center dp-text-muted">
        ...
      </div>
    )
  }

  return (
    <div
      className="dp-themed settings-panel"
      style={{ color: "var(--dp-text)" }}>
      <header
        className="border-b px-6 py-3.5 flex items-center gap-3"
        style={{
          backgroundColor: "var(--dp-header-bg)",
          borderColor: "var(--dp-border)"
        }}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="logo">
            <Eye size={20} />
          </span>
          <h1 className="text-base font-semibold truncate">
            {t("settings_title")}
          </h1>
        </div>
        <a
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto flex items-center gap-1 text-xs dp-text-muted hover:text-blue-600"
          href={GITHUB_REPO_URL}
          title={t("settings_star_cta")}>
          <Star size={15} /> GitHub
        </a>
        <button
          type="button"
          className="dp-icon"
          title={t("settings_back")}
          onClick={onClose}>
          <X />
        </button>
      </header>

      <main className="max-w-xl mx-auto w-full px-5 py-6 space-y-4">
        <nav
          className="flex flex-wrap gap-1 p-1 rounded-xl"
          style={{ backgroundColor: "var(--dp-surface-muted)" }}
          aria-label={t("settings_title")}>
          {TAB_DEFS.map((tab) => {
            const selected = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`flex-1 min-w-[4.5rem] px-3 py-2 text-sm rounded-lg transition-colors ${
                  selected ? "font-medium shadow-sm" : "hover:opacity-90"
                }`}
                style={
                  selected
                    ? {
                        backgroundColor: "var(--dp-doc-bg)",
                        color: "var(--dp-text)"
                      }
                    : {
                        backgroundColor: "transparent",
                        color: "var(--dp-text-muted)"
                      }
                }
                aria-current={selected ? "page" : undefined}>
                {t(tab.labelKey)}
              </button>
            )
          })}
        </nav>

        {activeTab === "general" && (
          <div className="space-y-4">
            <SettingsCard title={t("settings_language")}>
              <select
                id="locale-select"
                value={settings.locale}
                onChange={(e) =>
                  updateSettings({ locale: e.target.value as LocaleId }).catch(
                    () => setClearMessage(t("library_saveFailed"))
                  )
                }
                className="w-full px-3 py-2.5 text-sm rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-200 dp-viewer-input">
                <option value="auto">{t("settings_language_auto")}</option>
                {LOCALE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {t(option.labelKey)}
                  </option>
                ))}
              </select>
            </SettingsCard>

            <SettingsCard title={t("settings_theme")}>
              <div className="grid grid-cols-2 gap-3">
                {THEME_OPTIONS.map((themeId) => {
                  const tokens = THEMES[themeId]
                  const selected = settings.theme === themeId
                  return (
                    <button
                      key={themeId}
                      type="button"
                      onClick={() =>
                        updateSettings({ theme: themeId }).catch(() =>
                          setClearMessage(t("library_saveFailed"))
                        )
                      }
                      className={`rounded-lg border-2 p-3 text-left transition-all ${
                        selected
                          ? "border-blue-500 ring-2 ring-blue-200/80"
                          : "border-transparent hover:opacity-90"
                      }`}
                      style={{ backgroundColor: tokens.previewBg }}>
                      <div
                        className="h-10 rounded-md border mb-2 dp-dot-grid-surface"
                        style={
                          {
                            borderColor: tokens.border,
                            backgroundColor: tokens.docBg,
                            "--dp-dot-color": tokens.dotColor
                          } as React.CSSProperties
                        }
                      />
                      <span
                        className="text-sm font-medium"
                        style={{ color: tokens.text }}>
                        {t(THEME_LABEL_KEYS[themeId])}
                      </span>
                    </button>
                  )
                })}
              </div>
            </SettingsCard>
          </div>
        )}

        {activeTab === "categories" && (
          <SettingsCard title={t("settings_categories")}>
            <p className="text-xs dp-text-muted mb-3 leading-relaxed">
              {t("settings_categories_hint")}
            </p>
            <textarea
              value={categoriesDraft}
              onChange={(e) => setCategoriesDraft(e.target.value)}
              onBlur={() => {
                void saveCategories()
              }}
              rows={12}
              placeholder={t("settings_categories_placeholder")}
              className="w-full px-3 py-2.5 text-sm rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-200 dp-viewer-input resize-y min-h-[14rem] font-mono leading-relaxed"
            />
            {categoriesSaving && (
              <p className="text-xs dp-text-muted mt-2">
                {t("settings_categories_saving")}
              </p>
            )}
          </SettingsCard>
        )}

        {activeTab === "eye" && (
          <SettingsCard title={t("settings_eye_exclude")}>
            <p className="text-xs dp-text-muted mb-3 leading-relaxed">
              {t("settings_eye_exclude_hint")}
            </p>
            <textarea
              value={excludeDraft}
              onChange={(e) => setExcludeDraft(e.target.value)}
              onBlur={() => {
                void saveExcludeSites()
              }}
              rows={10}
              placeholder={t("settings_eye_exclude_placeholder")}
              className="w-full px-3 py-2.5 text-sm rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-200 dp-viewer-input resize-y min-h-[12rem] font-mono leading-relaxed"
            />
            {excludeSaving && (
              <p className="text-xs dp-text-muted mt-2">
                {t("settings_eye_exclude_saving")}
              </p>
            )}
          </SettingsCard>
        )}

        {activeTab === "data" && (
          <SettingsCard title={t("settings_data")}>
            <p className="text-xs dp-text-muted mb-3 leading-relaxed">
              {t("settings_clearAll_hint")}
            </p>
            <button
              type="button"
              onClick={() => setClearConfirmOpen(true)}
              disabled={historyCount === 0 || clearing}
              className="px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
              {t("settings_clearAll_btn")}
              {historyCount > 0 ? ` (${historyCount})` : ""}
            </button>
          </SettingsCard>
        )}
        {clearMessage && <p role="status">{clearMessage}</p>}
      </main>

      {clearConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={() => !clearing && setClearConfirmOpen(false)}>
          <div
            className="rounded-xl shadow-xl border w-full max-w-md mx-4 p-6"
            style={{
              backgroundColor: "var(--dp-doc-bg)",
              borderColor: "var(--dp-border)",
              color: "var(--dp-text)"
            }}
            onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">
              {t("preview_confirmDeleteTitle")}
            </h3>
            <p className="mt-3 text-sm dp-text-muted leading-relaxed">
              {t("preview_confirmDeleteAll", String(historyCount))}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setClearConfirmOpen(false)}
                className="px-4 py-2 text-sm font-medium rounded-lg border transition-colors"
                style={{
                  backgroundColor: "var(--dp-surface-muted)",
                  borderColor: "var(--dp-border)"
                }}>
                {t("preview_cancel")}
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={() => {
                  void executeClearAll()
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors disabled:opacity-50">
                {t("preview_confirmDeleteBtn")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
