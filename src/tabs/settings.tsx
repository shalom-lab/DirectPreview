import React from "react"

import { SettingsContent } from "~components/SettingsContent"
import { AppSettingsProvider } from "~providers/AppSettingsProvider"

import "~style.css"
import "~workspace.css"

function SettingsPage() {
  return (
    <AppSettingsProvider>
      <SettingsContent />
    </AppSettingsProvider>
  )
}

export default SettingsPage
