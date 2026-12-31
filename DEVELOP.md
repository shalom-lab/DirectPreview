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

主分支和拉取请求执行构建、包校验和浏览器测试。推送与 package.json 一致的 vX.Y.Z 标签后，Release 工作流创建 GitHub Release 并回读校验下载文件。

1.6.0 已通过 Chrome 开发者后台送审。GitHub 发布直接复用 releases/1.6.0 下的原始 ZIP，并固定校验其 SHA-256。该版本禁止重复上传和送审。
