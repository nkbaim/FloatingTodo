# FloatingTodo

_悬浮待办、AI 任务拆解、今日计划、苹果提醒事项同步与番茄专注，一处完成。_

[![Platform](https://img.shields.io/badge/platform-macOS%2013%2B-111827)](https://www.apple.com/macos/) [![Architecture](https://img.shields.io/badge/architecture-Apple%20Silicon%20%7C%20Intel-7c3aed)](#-从源码构建) [![Release](https://img.shields.io/github/v/release/nkbaim/FloatingTodo?color=2563eb)](https://github.com/nkbaim/FloatingTodo/releases/latest) [![License](https://img.shields.io/badge/license-MIT-16a34a)](LICENSE)

---

FloatingTodo 把任务、重点、专注、日历和灵感放进一个随叫随到的桌面悬浮面板。它不需要账号，不依赖 Electron，日常数据保存在本机；只有在你主动使用 AI 功能时，所需的任务内容才会发送给 DeepSeek。

![FloatingTodo 主任务面板，展示工作、个人任务与最重要的事](docs/images/floatingtodo-main.png)
_Figure 1: 悬浮主面板，演示数据均为虚构任务。_

## ✨ 一眼看懂 FloatingTodo

- **一句话创建任务**：输入“周五下午 3 点前提交项目报告”，AI 自动提炼标题、判断工作/个人分类并识别截止时间。
- **AI 拆分子任务**：把模糊的大任务拆成 3–7 个有顺序、可执行的步骤；保存前可以逐条修改、删除或补充。
- **AI 今日计划**：综合截止时间、逾期状态、重点标记、完成进度和剩余子任务，在 180 分钟容量内做出取舍。
- **苹果提醒事项双向同步**：同步所有提醒事项列表中的标题、日期、完成和删除状态，不导入会议等普通日历事件。
- **任务与专注连在一起**：番茄钟可以关联具体任务，自动记录今日专注分钟数和历史完成情况。
- **始终在手边**：悬浮入口、菜单栏、全局快捷键和开机自启，不必反复切换完整窗口。

## ⬇️ 下载

前往 [GitHub Releases](https://github.com/nkbaim/FloatingTodo/releases/latest) 下载对应机型的公开版：

- Apple Silicon：`FloatingTodo-mac-arm64-public.zip`
- Intel Mac：`FloatingTodo-mac-x86-public.zip`

下载包使用 ad-hoc 签名，首次运行时 macOS 可能要求在“系统设置 → 隐私与安全性”中确认。

## 🎯 产品理念

很多任务工具需要打开完整窗口，容易打断当前工作。FloatingTodo 的思路是让“查看下一件事”和“开始一次专注”都变成几秒内完成的操作。

- **随叫随到**：桌面悬浮按钮与全局快捷键快速展开面板
- **一个任务体系**：“最重要的事”是普通任务的重点标记，与统计、日历、AI 和番茄记录共享数据
- **先取舍再执行**：AI 今日计划以 180 分钟为容量，不会把长期待办全部堆到今天
- **本地优先**：无账号、无自建服务器，支持 JSON 导入、导出和可选自动备份

## 📋 核心功能

| 模块 | 能力 |
| --- | --- |
| **任务管理** | 工作/个人分类、完成状态、进度、截止时间、拖拽排序、子任务 |
| **最重要的事** | 使用 `★` 标记重点任务，顶部聚合展示且不产生重复数据 |
| **DeepSeek AI** | 自然语言识别任务与时间、拆解子任务、生成今日工作计划 |
| **番茄时钟** | 5–120 分钟可调、关联任务、专注统计、三种内置环境音 |
| **日历与统计** | 月/周/日视图、类别筛选、完成度、跨日续办记录 |
| **苹果日历同步** | 与所有苹果提醒事项列表双向同步标题、日期、完成和删除状态 |
| **灵感库** | 想法/产品/生活/其他标签、搜索、编辑、复制和 JSON 导出 |
| **桌面集成** | 始终置顶、菜单栏运行、可拖动悬浮入口、全局快捷键、开机自启 |
| **个性化** | 深色、浅色与 Dracula 主题，可自定义全局快捷键 |

## 🤖 AI：把任务变成下一步行动

FloatingTodo 的 AI 不是聊天窗口，而是嵌入任务流程的三个具体工具。所有结果都会先显示预览，只有确认后才会写入任务数据。

### AI 识别任务

在任务输入框写下自然语言，点击 `✦`：

> 明天下午 4 点前整理 FFPE 项目汇报

AI 会分别返回简洁任务标题、工作/个人分类和截止时间，避免手动填写多个字段。没有明确日期或时间时，不会擅自添加截止时间。

### AI 拆分子任务

点击任务右侧的 `✦`，AI 会根据主任务和已有子任务生成一组按先后顺序排列的可执行步骤。生成结果不是直接写入：你可以在预览中修改文字、删除不合适的步骤，或手动补充一项，再统一确认。

例如“准备基金申请书”可以进一步拆成：

1. 确认申报指南与资格要求
2. 整理研究目标和核心假设
3. 起草研究方案与技术路线
4. 汇总预算及附件材料
5. 完成内部审核与最终提交

### AI 今日计划

AI 会从未来一周内需要处理的任务中做取舍，而不是简单罗列全部待办。它会参考：

- 是否逾期、今天到期或临近截止
- 是否被标记为“最重要的事”
- 当前进度及已完成/未完成子任务
- 任务能否在今天推进到一个明确阶段

计划通常选择 2–4 项、最多 5 项，总专注时间不超过 180 分钟，并为每项任务给出建议投入时间和入选原因。

### 今日计划的约束

AI 会结合截止时间、逾期状态、重点标记、当前进度和剩余子任务做出安排：

1. 先排除截止时间达到或超过未来 7 天的任务
2. 在 180 分钟专注容量内通常选择 2–4 项，最多 5 项
3. 优先安排逾期、今日到期、用户标记为重点以及能够当日收尾的任务
4. 大任务只分配今日可执行的时间片段，不伪装能在一天内全部完成
5. 生成结果先进入预览，用户确认后才写入今日计划

### 跨日续办是什么

每天首次运行时，前一天未完成的任务会保留一条历史记录，并在当天生成可继续处理的新记录。日历中会使用“跨日续办”标记区分，历史记录不会被错算为已完成。

## 📚 专注与日历

| 番茄时钟 | 日历视图 |
| :---: | :---: |
| ![番茄时钟中的任务选择、时长调节、专注统计和环境音](docs/images/floatingtodo-pomodoro.png) | ![FloatingTodo 月历视图，以颜色区分工作与个人任务](docs/images/floatingtodo-calendar.png) |
| 5–120 分钟、关联任务与专注记录 | 月/周/日切换与跨日续办标记 |

公开版内置的“午夜森林”、“节奏雨声”和“雷雨声”为项目自行程序化合成的环境音，可通过 `scripts/generate-ambient-audio.sh` 重新生成。私有版可从不纳入 Git 的 `data/private-audio-backup/` 读取本机音频。

## 🚀 从源码构建

### 环境要求

| 要求 | 说明 |
| --- | --- |
| **macOS** | 13.0 或更高版本 |
| **Command Line Tools** | 包含 Clang 和 macOS SDK |
| **SVG 转换器** | `rsvg-convert` 或 ImageMagick，用于生成应用图标 |

如果本机尚未安装 SVG 转换器，可选择其中一种：

```bash
brew install librsvg
# 或
brew install imagemagick
```

### 构建与启动

```bash
git clone https://github.com/nkbaim/FloatingTodo.git
cd FloatingTodo
./scripts/build-app.sh
```

若本机存在 `data/private-audio-backup/forest.m4a`、`rain.m4a` 和 `thunder.m4a`，构建脚本会生成：

- `dist/FloatingTodo-mac-arm64-public.app` 和对应 `.zip`
- `dist/FloatingTodo-mac-x86-public.app` 和对应 `.zip`
- `dist/FloatingTodo-mac-arm64-private.app` 和对应 `.zip`
- `dist/FloatingTodo-mac-x86-private.app` 和对应 `.zip`

公开版使用仓库内的合成环境音；私有版使用 `data/private-audio-backup/` 中的本机音频。全新克隆若没有私有音频，只生成两个公开版。

按机型启动对应版本：

```bash
open dist/FloatingTodo-mac-arm64-public.app
# Intel Mac 使用：open dist/FloatingTodo-mac-x86-public.app
```

只构建一种架构：

```bash
FLOATINGTODO_ARCHES=arm64 ./scripts/build-app.sh
# 或 FLOATINGTODO_ARCHES=x86_64 ./scripts/build-app.sh
```

只构建指定渠道，或指定其他私有音频目录：

```bash
FLOATINGTODO_CHANNELS=public ./scripts/build-app.sh
FLOATINGTODO_CHANNELS=private FLOATINGTODO_PRIVATE_AUDIO_DIR=/path/to/audio ./scripts/build-app.sh
```

> ⚠️ **提示：** 当前使用 ad-hoc 签名，不是 Apple Developer ID 签名与公证版本。在其他 Mac 上首次运行时可能需要在“系统设置 → 隐私与安全性”中确认。

## ⚙️ 配置与快捷键

| 项目 | 默认值 |
| --- | --- |
| 展开/收起面板 | `⌘⇧Space` |
| 打开/关闭灵感库 | `⌘⇧I` |
| 番茄时长 | 25 分钟 |
| 今日 AI 计划容量 | 180 分钟 |
| 主题 | 深色 |

两个全局快捷键均可在设置中重新录制。开机自启、已完成统计范围、自动备份目录与主题也可在同一处调整。

### 同步苹果日历中的提醒事项

1. 打开“设置 → 功能”，启用“苹果日历提醒事项”
2. 在系统权限提示中允许 FloatingTodo 访问提醒事项
3. 应用会读取所有提醒事项列表，并创建或复用名为“FloatingTodo”的列表存放新任务

所有提醒事项列表中的标题、截止时间、完成状态和删除状态会与 FloatingTodo 双向同步；已有提醒会保留在原列表，FloatingTodo 新建的任务写入专属列表。普通会议和日历事件不会导入。跨日续办产生的自动归档记录和往日的“制定今日工作计划”只保留在 FloatingTodo 历史中，不会在系统提醒事项里重复出现。没有截止时间的新任务会先以创建日期作为全天提醒，确保它能出现在系统日历中。在 macOS 15 Sequoia 或更高版本中，还需要在日历侧栏勾选“计划提醒事项”；macOS 13–14 可与“提醒事项”应用同步，但系统日历不会显示提醒事项。

关闭同步不会删除系统中已经创建的提醒事项。若曾拒绝授权，可前往“系统设置 → 隐私与安全性 → 提醒事项”重新允许访问。

### 配置 DeepSeek

1. 打开“设置 → AI”
2. 输入自己的 DeepSeek API Key
3. 点击“保存”

AI 功能包括任务识别、子任务拆解和今日计划。所有 AI 结果都需要预览确认后才会改动任务数据。

## 🔐 数据与隐私

- 任务、灵感、番茄记录和偏好保存在本机 WebKit 存储中
- 苹果提醒事项同步为可选功能，仅在获得系统授权后通过 EventKit 读写所有提醒事项列表；若列表位于 iCloud，其跨设备传输由苹果账户负责
- DeepSeek API Key 保存在本机应用的 WebKit 存储中，不会进入任务导出或自动备份
- 调用 AI 功能时，必要的任务文本和提示词会发送到 DeepSeek API
- 自动备份只有在用户主动选择目录后才会启用
- 项目本身不提供账号、自建云服务或远程数据库

> 💡 **建议：** 在提交 Issue 或截图前，请确认没有包含私人任务、本地路径或 API Key。

## 🏗️ 技术架构

FloatingTodo 使用原生 AppKit 管理窗口、菜单栏、全局快捷键和文件操作，使用 WKWebView 承载 HTML/CSS/JavaScript 界面。两者通过一层轻量消息桥接交互。

```mermaid
flowchart LR
    accTitle: FloatingTodo 本地架构
    accDescr: 用户通过 AppKit 悬浮窗口使用 WKWebView 界面，数据保存在本地，只有显式请求 AI 时才会访问 DeepSeek

    user(["👤 用户"]) --> appkit["🖥️ AppKit 悬浮窗口"]
    appkit --> webview["🌐 WKWebView 交互界面"]
    webview --> local_store[("💾 WebKit 本地存储")]
    webview --> native_bridge["🔌 原生消息桥接"]
    native_bridge --> files["📦 JSON 导入、导出与备份"]
    native_bridge --> reminders["✅ EventKit 提醒事项"]
    native_bridge --> deepseek["🧠 DeepSeek API"]

    classDef primary fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a5f
    classDef data fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef external fill:#fef9c3,stroke:#ca8a04,stroke-width:2px,color:#713f12

    class appkit,webview,native_bridge primary
    class local_store,files,reminders data
    class deepseek external
```

| 路径 | 职责 |
| --- | --- |
| `Sources/FloatingTodo/main.m` | macOS 应用生命周期、窗口、菜单栏、快捷键、EventKit 与原生桥接 |
| `Sources/FloatingTodo/Resources/app.js` | 任务、AI、番茄钟、日历、灵感和设置的交互逻辑 |
| `Sources/FloatingTodo/Resources/index.html` | 界面语义结构与弹窗容器 |
| `Sources/FloatingTodo/Resources/styles.css` | 主题、悬浮面板和各功能视图的样式 |
| `Sources/FloatingTodo/Resources/native-bridge.js` | JavaScript 与 AppKit 的消息适配层 |
| `scripts/build-app.sh` | Apple Silicon/Intel、公开/私有四版本构建、签名与打包 |

## 🤝 参与贡献

欢迎提交 Issue 和 Pull Request。开始之前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题请遵循 [SECURITY.md](SECURITY.md) 中的私密报告流程。

最小验证流程：

```bash
node --check Sources/FloatingTodo/Resources/app.js
./scripts/build-app.sh
codesign --verify --deep --strict dist/FloatingTodo-mac-arm64-public.app
codesign --verify --deep --strict dist/FloatingTodo-mac-x86-public.app
codesign --verify --deep --strict dist/FloatingTodo-mac-arm64-private.app
codesign --verify --deep --strict dist/FloatingTodo-mac-x86-private.app
```

## 🔗 许可证与声明

本项目以 [MIT License](LICENSE) 开源。

FloatingTodo 是一个独立实现的实验性桌面工具，与任何同名产品或第三方服务不存在官方隶属关系。DeepSeek 是可选的外部 API 提供方，使用时需遵守其服务条款和计费规则。[^1]

[^1]: [DeepSeek API Platform](https://platform.deepseek.com/)

---

_Last updated: 2026-07-28 · Maintained by the FloatingTodo contributors_
