# DirectPreview publishing notes

Use only the text in [en-US.txt](en-US.txt) or [zh-CN.txt](zh-CN.txt) as the public description. See the [asset guide](../README.md) for screenshots. The rest of this file is for the developer dashboard's separate privacy fields.

## Privacy practices

### Single purpose

The single purpose of this extension is to let users **preview supported Office/PDF documents** (via an explicit eye-button click, dashboard open, or local file import) and **keep a local history** on the device. It does not provide ads, tracking, mining, or unrelated page modification.

### Host permission (`<all_urls>`)

Required so the content script can find document download links on pages the user visits and inject the eye preview control next to those links. Document bytes are fetched only when the user clicks preview (or imports a file). Pages are not scraped in the background for unrelated data.

### downloads justification

Used so the user can save a previewed file to disk or re-download from the original URL when they choose a download / export action in the dashboard. Not used to silently download files.

### storage justification

Stores user settings (theme, language) and IndexedDB document history / blobs **on the local device only**, so previews and preferences persist across sessions. Not synced to developer servers.

### tabs justification

Opens the extension dashboard / preview UI in a tab and coordinates messaging with the content script for user-initiated preview. Not used for browsing-history analytics or cross-site tracking.

### Remote code

**Answer: No** — all JavaScript is bundled in the extension package. No remote executable scripts.

### Data use

- No user documents sent to developer servers
- History kept locally (IndexedDB)
- No ads, data sale, or credit scoring
