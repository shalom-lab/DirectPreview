# DirectPreview store listing

## Normal releases

Push a new stable version tag. GitHub Actions builds the extension, publishes a GitHub Release and automatically submits the same ZIP to Google for review. The extension name and short description come from the packaged locales.

The separate listing job captures six screens from the built extension with sample documents, validates the PNGs and includes the ten localized descriptions from [copy-paste](copy-paste/). Download the versioned listing artifact from Actions. A normal tag push leaves dashboard-only fields unchanged. The [Chrome Web Store API](https://developer.chrome.com/docs/webstore/api/reference/rest) has no endpoint to edit those fields.

## Include dashboard changes in a future release

Use this optional workflow on a trusted computer with Chrome installed. Review the text in the ten .txt files. Run `npm run version:sync -- 1.6.1` with the intended **new** version, commit the changes and push master. After checks pass, run the command below **instead of tagging separately**.

```sh
npm run release:with-listing
```

The command checks the repository and version, builds and tests the extension, then captures fresh English and Chinese screenshots. The first run or an expired session requires signing in to the publisher account in a separate local Chrome profile. Keep that profile on this computer. Never export browser credentials to Actions.

The helper saves a draft with the ten descriptions, three Chinese screenshots and three global screenshots. It verifies the fields after a reload and pushes the annotated tag. Only GitHub Actions submits the package. This path is blocked for 1.6.0 and earlier.

The helper expects the Chinese developer dashboard and three existing images per group. It adds and checks an image before removing the corresponding old one. If Google changes the controls, the order differs, or a check fails, inspect the draft before retrying. Some changes may already be saved. If a tag push alone failed, push that local tag again without editing the draft.

## Local checks

```sh
npm run test:store
node chrome-web-store/scripts/capture.mjs build/chrome-mv3-prod build/store-preview
node chrome-web-store/scripts/listing.mjs build/store-preview
```

The dashboard test uses an offline fixture. It never accesses a Google account. The original 1.6.0 images remain in [en](1.6.0/en/) and [zh_CN](1.6.0/zh_CN/). They show PDF link preview, Excel filtering, then Word search and favorites at 1280 × 800 pixels.
