import React, { useState } from "react"

import { DocViewer } from "~components/DocViewer"
import { DocxViewer } from "~components/DocxViewer"

interface WordViewerProps {
  blob: Blob
  /** Some older downloads use .doc for OOXML files. */
  declaredType?: "doc" | "docx"
}

export function WordViewer({ blob, declaredType }: WordViewerProps) {
  const [failedBlob, setFailedBlob] = useState<Blob | null>(null)

  if (declaredType === "docx") return <DocxViewer blob={blob} />
  if (failedBlob === blob) {
    return <DocViewer blob={blob} />
  }

  return <DocxViewer blob={blob} onError={() => setFailedBlob(blob)} />
}
