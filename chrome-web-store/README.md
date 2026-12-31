# DirectPreview store assets

Use the plain text files in [copy-paste](copy-paste/) for the description field. The title and summary come from the packaged locales. Keep headings, tables and dashboard instructions out of the public description.

Use [1.6.0/en](1.6.0/en/) for global screenshots and [1.6.0/zh_CN](1.6.0/zh_CN/) for Simplified Chinese. The order is PDF link preview, Excel filtering, then Word search and favorites. All six files are 1280 × 800 RGB PNGs.

Recreate the screenshots with `node chrome-web-store/scripts/capture.mjs build/cws-160` after extracting the release ZIP to that folder. The script runs in an isolated test profile with synthetic files. Previous mockups remain in index.html for reference.

After changing the icon, regenerate:

```bash
python chrome-web-store/scripts/gen-icon-data.py
```

No local server. No batch ZIP. Skill: `chrome-web-store-assets`.
