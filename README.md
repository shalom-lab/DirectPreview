# DirectPreview

<div align="center">

<img src="logo.svg" width="96" alt="DirectPreview" />

**网页 Office / PDF 免下载即时预览**

[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-2563EB?logo=google-chrome&logoColor=white)](https://github.com/shalom-lab/DirectPreview/releases)
[![Release](https://img.shields.io/github/v/release/shalom-lab/DirectPreview?style=flat&label=Release&color=2563EB)](https://github.com/shalom-lab/DirectPreview/releases)
[![Stars](https://img.shields.io/github/stars/shalom-lab/DirectPreview?style=flat&logo=github&color=2563EB)](https://github.com/shalom-lab/DirectPreview)
[![English](https://img.shields.io/badge/English-README-2563EB?style=flat)](README.en.md)

**仓库：** [github.com/shalom-lab/DirectPreview](https://github.com/shalom-lab/DirectPreview)

</div>

## ✨ 功能特性

### 👁 旁注预览
- **眼睛按钮**：自动识别文档下载链接并注入预览按钮
- **不拦截下载**：原链接照常下载，预览与下载互不影响

### 📄 多格式支持
- **四类文档**：`xlsx` · `docx` · `doc` · `pdf`
- **自动识别**：`.doc` / `.docx` 按真实格式分流预览

### 🗂 本地归档
- **最近文件与收藏**：按名称、分类、格式筛选，按时间、名称或大小排序。历史最多 200 条，收藏也受此上限约束。
- **批量导出**：内存直出下载，或从原网址重新下载

### 📊 Excel 增强
- 在同一预览页切回最近的工作表时，可恢复搜索、列筛选、排序和滚动位置。缓存最多保留 6 张工作表，按估算合计不超过 32 MiB。刷新后重新解析。
- 搜索结果在屏幕外时会自动横向定位首条命中。按 Esc 或点击关闭按钮收起单元格全文。
- **搜索与筛选**：全局搜索、列筛选、排序
- **大表阅读**：后台解析，按视口显示行列。点击单元格看全文，按住 Shift 点击列标可多列排序。

### 📄 PDF 阅读
- **页码跳转**：输入页码后回车，分页和连续滚动均可用。
- **连续滚动**：可切换为一页接一页往下浏览

### 🎨 护眼与语言
- **护眼主题**：默认 / 护眼绿 / 暖黄 / 淡蓝 + 点阵画布
- **10 种语言**：中 · 英 · 日 · 西 · 法 · 德 · 韩 · 葡 · 俄 · 意

## 🚀 快速开始

### 安装扩展

1. 从 [**Releases**](https://github.com/shalom-lab/DirectPreview/releases) 下载 `DirectPreview-{version}.zip`
2. 解压后打开 `chrome://extensions/`
3. 开启 **开发者模式** → **加载已解压的扩展程序**
4. 选择解压目录（根目录须有 `manifest.json`）

### 开始使用

1. 点击工具栏扩展图标 → 打开**主控台**
2. 在网页链接旁点眼睛 → **即时预览**；或拖拽 / `+` 导入本地文件
3. 侧边栏齿轮 → 切换**语言**与**主题**

## 📖 使用指南

### 网页旁注预览

1. 打开包含文档下载链接的页面
2. 链接旁出现眼睛按钮时点击它
3. 在主控台中查看预览，文件会写入本地历史

### 本地文件预览

1. 打开主控台
2. 拖拽文件到预览区，或点 `+` 选择文件
3. 支持 `xlsx` / `docx` / `doc` / `pdf`

### 历史与导出

1. 点击文件名旁的星标收藏，点击分类菜单可新建分类。双击顶部文件名可重命名，扩展名保持原样。
2. 悬停文件图标可勾选。全选只作用于当前结果，切换筛选会清空选择。批量删除需要确认，超过 3 个文件自动打包为 ZIP。
3. 点击左上方侧栏按钮扩大阅读区。设置在当前页内打开，刷新后可重新打开当前历史文件。

### 快捷键

- Ctrl / ⌘ + O 打开本地文件
- Ctrl / ⌘ + K 搜索历史
- Ctrl / ⌘ + F 在当前文档或工作表中搜索
- Enter / Shift + Enter 在 Word、PDF 搜索结果中前后跳转

## 🛠️ 开发

详见 [**DEVELOP.md**](DEVELOP.md)（版本号规则、发布流程、Workflow 说明）。

```bash
npm install
npm run dev      # 加载 build/chrome-mv3-dev
npm run build    # 产物 build/chrome-mv3-prod
npm run package  # 生成 DirectPreview-{version}.zip
```

## 🔧 技术栈

- **Manifest V3** + **Plasmo**
- **React** + **Tailwind CSS**
- **Dexie**（IndexedDB）
- **pdf.js** / **docx-preview** / **xlsx** / **word-extractor**

## 🏷 发版

```bash
git tag v1.0.0
git push origin v1.0.0
```

推送 `v*` 标签后，GitHub Actions 自动构建 Release，并将 `manifest` 版本与 tag 同步；同时可触发商店发布流程（需配置 Secrets）。

## ⚠️ 注意事项

1. **仅本地存储**：预览文件与历史保存在本机 IndexedDB，不会上传到开发者服务器
2. **链接识别**：仅对识别为文档下载的链接注入眼睛按钮；复杂跳转页可能需本地导入
3. **大型 PDF**：连续滚动模式会按可见区域懒渲染，超大文档首次滑动可能短暂加载

## 🤝 贡献

欢迎提交 Issue 与 Pull Request：  
https://github.com/shalom-lab/DirectPreview

## 🙏 致谢

感谢所有使用者与反馈者。

---

<div align="center">

**如果这个项目对您有帮助，请给个 ⭐ Star！**

Made with ❤️ by Shaolong Ren

</div>
