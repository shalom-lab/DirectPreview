# 开发指南

本文介绍 DirectPreview 的本地开发、版本号规则，以及通过 Git Tag 触发自动发布的流程。

---

## 本地回归与性能对比

先运行 `npm ci` 和 `npm run build`。自动化使用临时 Chromium 配置，不读取日常浏览器里的文件。首次运行可以用 `npx playwright-core install chromium` 安装测试浏览器，或将 `CHROMIUM_PATH` 指向支持加载未打包扩展的 Chromium 可执行文件。

```bash
npm test
npm run benchmark
npm run benchmark:switch -- build/chrome-mv3-prod 10000 5
node scripts/benchmark-links.mjs
```

三个基准脚本都可接收旧版解压目录作为参数。切换测试还可指定行数和奇数轮次。它同时导入两份不同内容的工作簿，单独记录第一次打开大表的时间。之后每轮从小表切回大表，再搜索最后一行并点击清除筛选。从浏览器可信点击事件起计时，检查目标单元格在视口中且没有遮挡，下一帧再次确认，取各轮中位数。此口径与下述导入和输入测试分开比较。

请在同一台机器上依次测试两个版本。Excel 用例在 1280 × 800 下导入一万行、八列的表格，计时至目标内容出现后再经过两帧，记录三次打开和筛选耗时的中位数。行数包含占位行，入口体积仅含 HTML 直接引用的 JS。链接测试用本地 HTTP 页面，测量从 DOMContentLoaded 到两千个链接全部出现预览按钮后的两帧。结果与截图存入 build 目录。

## 本地开发

```bash
npm install
npm run dev
```

1. 打开 `chrome://extensions/`，开启 **开发者模式**
2. **加载已解压的扩展程序** → 选择 `build/chrome-mv3-dev`
3. 修改代码后 Plasmo 会自动热重载

本地构建生产包（不发布）：

```bash
npm run build    # 产物：build/chrome-mv3-prod/
npm run package  # 打包：build/DirectPreview-{version}.zip
```

### 本地同步版本号（可选）

若想在本地手动把 `package.json` 改成指定版本再构建：

```bash
npm run version:sync 1.2.3
npm run build
```

脚本路径：`scripts/sync-version.mjs`

---

## 发布流程

日常开发推送 master 或创建拉取请求只执行检查。发布时在已验证的提交上推送一个新的版本标签即可，CI 自动同步包版本、打包、测试、创建 GitHub Release，再把同一份 ZIP 上传至 Chrome Web Store 并提交审核。审核由 Google 完成，默认通过后自动发布。

以将来发布 1.6.1 为例，只在确实需要发版时运行以下命令。

```bash
git tag -a v1.6.1 -m "DirectPreview v1.6.1"
git push origin refs/tags/v1.6.1
```

- 标签必须是 vX.Y.Z，数字范围 0 到 65535，不允许前导零、预发布后缀或构建元数据。
- 1.6.0 已经从开发者后台提交。该标签仅发布 GitHub Release，原包存于 releases/1.6.0，校验 SHA-256 后再发布。不要重打旧标签或重跑旧版商店工作流。
- 发布任务使用 Chrome Web Store API v2。仓库已有 CHROME_EXTENSION_ID、CHROME_CLIENT_ID、CHROME_CLIENT_SECRET、CHROME_REFRESH_TOKEN 四项密钥。只读工作流 Chrome Web Store status 可以检查 OAuth、线上版本与待审版本，不会发起送审。
- 如有待审版本、警告、上传超时或校验失败，先看状态再处理。相同或更新的线上版本不会重复上传。出现网络错误时不自动重试写入。
- 扩展名和短介绍随 ZIP 更新。需要连同长介绍和截图一起修改时，可以在已登录专用 Chrome 配置的本机执行 `npm run release:with-listing`，该命令保存并检查草稿后自动推标签。普通标签发布保持原样。商店长介绍与截图由 listing 任务单独生成，在 Actions 的 DirectPreview-listing 下载，详见 [商店素材](chrome-web-store/README.md)。该任务不会阻塞扩展送审。
