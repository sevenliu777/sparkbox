<div align="center">

# SparkBox (闪念箱)

**A warm, local-first iOS inspiration inbox & persistent reminders app built with React Native (Expo) + TypeScript.**

[English](#english) · [简体中文](#简体中文) · [Changelog](./CHANGELOG.md) · [Releases](https://github.com/sevenliu777/sparkbox/releases)

![Platform](https://img.shields.io/badge/Platform-iOS%20%7C%20Android%20%7C%20Web-B55828)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-2B2318)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6)
![License](https://img.shields.io/badge/License-MIT-4A7C59)

</div>

---

<a id="english"></a>

## English

### Why SparkBox?

Most note apps bury quick thoughts under folders, while most reminder apps lose the original context once you check a box. **SparkBox** combines a frictionless, chat-style inspiration inbox with persistent reminders—wrapped in a calm, warm book-page aesthetic.

- **Local-First & Private**: Everything lives in an on-device SQLite database (`expo-sqlite`). Works 100% offline with zero account required.
- **No Mac Required to Build iOS `.ipa`**: Includes a ready-to-run GitHub Actions macOS workflow that compiles an unsigned `.ipa` (complete with Home/Lock Screen widgets and offline speech recognition) for free sideloading or personal signing.

### Key Features

- **Warm Book-Page Design & Full Bilingual UI (EN / 简体中文)**:
  - Warm ivory book-page day theme (`#F6EEDB`) and warm lamp-lit night theme (`#191611`), with custom book-page icon and splash screen.
  - Built-in **English & Simplified Chinese** support (`Follow System`, `English`, `简体中文`), dynamically switching UI, dates, notifications, iOS pickers, widgets, and speech recognition language.
- **Persistent Follow-Up Reminders ("Nag Until Done")**:
  - One-time and recurring schedules (`Daily`, `Weekdays`, `Weekly`, `Monthly`) with customizable `Tonight` / `Tomorrow AM` presets and native wheel date-time picker.
  - **Every-20-Minute Follow-Ups** (configurable `5 / 10 / 15 / 20 / 30 / 60m` or off): when a reminder fires and isn't marked complete, iOS keeps reminding you even if the app is completely closed—smartly budgeted within iOS's 64-notification system cap (pre-schedules up to 12 hours in the background and switches to infinite repeating alerts once overdue).
  - **Interactive Long-Press Notification Actions**: long-press any reminder banner to **Mark Complete** (immediately cancelling all remaining follow-ups and clearing stacked banners) or **Snooze 15m**.
- **Frictionless Bottom Chat-Style Composer + Offline iOS Voice Capture**:
  - Always-ready two-tier composer at the bottom of the Inbox with touch-friendly `# Tag`, `Remind`, and `Photo` trays.
  - **Long-press the capture button** to dictate via Apple's on-device `SFSpeechRecognizer`—streaming live text completely offline with zero API keys.
- **Native iOS Home Screen & Lock Screen Widgets**:
  - SwiftUI WidgetKit extension (`expo-widgets` + `@expo/ui`) with Small & Medium Home Screen cards plus Circular, Rectangular, and Inline Lock Screen **Quick Capture** widgets (`sparkbox://quick-capture`).
- **Flexible Organization & Drag-to-Reorder**:
  - Inline `#tag` highlighting, full-text search, and dedicated Tag Management with smooth **0.2s long-press drag-to-reorder** and tombstone-safe deletion.
  - Global **Time / Manual Sort** (`⇅`) toggle with variable-height drag-to-reorder cards persisted via fractional ordering.
  - Attach up to 4 local images (photo library or camera) with fullscreen lightbox + automatic rich web bookmark preview cards.
  - 30-day **Trash** with instant Undo toast, plus one-tap **Markdown (`.md`)** and **JSON (`.json`)** backup export.
- **Optional Free Supabase Cloud Sync**:
  - Bring your own free Supabase project for automatic two-way LWW sync of notes, manual sort order, tags, reminders, and image attachments across devices (SQL setup script in [`supabase/schema.sql`](./supabase/schema.sql)).

### Quick Start (Local Preview)

```bash
git clone https://github.com/sevenliu777/sparkbox.git
cd sparkbox
npm install
npm start
```

- Scan the QR code with **Expo Go** on iPhone for instant UI preview, or run `npm run web` to preview in your browser.
- Native iOS widgets and on-device speech recognition require a standalone iOS build (see below).

### Build a Free Standalone iOS `.ipa` (No Mac Needed)

1. **Fork** this repository to your GitHub account.
2. Open **Actions → Build Unsigned iOS IPA → Run workflow**.
   - Optionally supply your own `bundle_id`, `app_group_id`, `supabase_url`, `supabase_key`, or `eas_project_id` (or store them in **Settings → Secrets and variables → Actions**).
3. Download the `SparkBox-iOS-Unsigned-IPA` artifact once the build finishes (~15 minutes on `macos-26`).
4. Sign and install `SparkBox-unsigned.ipa` onto your iPhone using **SideStore** (free Apple ID, supports App Group & Wi-Fi auto-refresh), **Sideloadly**, or a personal UDID signing tool.

### Optional Environment Configuration

Copy [`.env.example`](./.env.example) to `.env.local` (gitignored) to customize local builds, Supabase defaults, or EAS Update OTA:

```env
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SPARKBOX_BUNDLE_ID=com.sparkbox.app
SPARKBOX_APP_GROUP_ID=group.com.sparkbox.app
SPARKBOX_EAS_PROJECT_ID=
SPARKBOX_EAS_OWNER=
```

### Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | React Native `0.88` · Expo SDK `58` · Expo Router · TypeScript |
| Local Storage | `expo-sqlite` (WAL mode) · `AsyncStorage` · `expo-file-system` |
| Gestures & Motion | `react-native-gesture-handler` v3 · `react-native-reanimated` v4 |
| iOS Native | `expo-notifications` · `expo-speech-recognition` · `expo-widgets` (`@expo/ui`) |
| Optional Sync & OTA | `@supabase/supabase-js` (RLS + Storage) · `expo-updates` (EAS Update) |

### Version History

See [`CHANGELOG.md`](./CHANGELOG.md) or the [GitHub Releases](https://github.com/sevenliu777/sparkbox/releases) page for detailed release notes from `v1.0.0` to `v2.4.0`.

### License

Released under the [MIT License](./LICENSE).

---

<a id="简体中文"></a>

## 简体中文

### 项目简介

**闪念箱（SparkBox）** 是一款基于 **React Native（Expo SDK 58）+ TypeScript** 构建的 iOS 灵感碎片收集箱与持续提醒事项 App。融合温暖淡黄书页质感、聊天式底部速记栏与强提醒行动流，**本地优先、离线可用、隐私完全属于你**。

### 核心功能（V2.4）

- **温暖淡黄书本页质感 + 中英双语切换**：
  - 日间采用暖黄纸页配色（`#F6EEDB`）与书卷衬线风格，夜间自动适配暖灯夜读深色主题；内置专属书页风 iOS App 图标与深浅双色启动页。
  - 原生内置 **简体中文 / English / 跟随系统** 语言切换，界面、日期、通知横幅与长按按钮、iOS 时间滚轮、小组件及语音识别语言同步切换。
- **未完成持续提醒（默认每隔 20 分钟催办，直到点完成）**：
  - 支持单次及周期性重复提醒（每天 / 工作日 / 每周 / 每月），支持自定义「明早 / 今晚」快捷时刻与自定义日期时间。
  - **到点未点「完成」时自动每隔 20 分钟再次推送**（可在设置中自由开关，或在 `5 / 10 / 15 / 20 / 30 / 60 分钟` 间调整）。即使 App 彻底关闭，后台单次最多自动预排 12 小时追提醒，打开 App 后自动切换系统级无限循环催办；内置全局 60 条智能配额算法，严格遵守 iOS 64 条系统通知上限。
  - **通知长按快捷操作**：长按或下拉通知横幅即可直接点 **「标记完成」**（立刻停掉后续所有追提醒并清理旧横幅）或 **「推迟 15 分钟」**。
- **底部常驻聊天式输入栏 + iOS 端侧离线语音识别**：
  - 双层宽大输入卡片，`# 标签` / `提醒` / `图片` 按钮触控舒适；长按右侧按钮即可调用 iPhone 本地 `SFSpeechRecognizer` 端侧语音引擎实时流式转文字（零 API Key、断网可用，自动匹配中英文）。
- **原生 iOS 桌面小组件 + 锁屏一键记录**：
  - 基于 `expo-widgets` + `@expo/ui` 构建原生 SwiftUI WidgetKit 扩展，支持主屏小号 / 中号双卡片与锁屏圆形 / 矩形 / 顶部内联快捷入口，点击直达底部输入框自动弹出键盘。
- **按时间 / 手动拖动排序 + 长按拖动标签管理**：
  - 首页支持一键在「按时间（含置顶）」与「手动排序」间切换，手动模式下长按卡片 0.2 秒即可丝滑上下拖动调序，并通过分数序同步云端。
  - 正文输入 `#标签` 自动高亮归类，独立标签管理页支持新建、长按拖动排序、重命名与带墓碑机制的无损删除（同步后不会复活）。
- **图片 / 拍照 / 网页书签 + 30 天回收站 + 备份导出**：
  - 每条灵感支持最多 4 张本地持久化图片（点击全屏查看）与网页链接自动抓取标题摘要卡片。
  - 误删灵感先进入 30 天回收站并支持 Toast 一键「撤销」；支持一键导出 Markdown（`.md`）和 JSON（`.json`）备份。
- **可选免费 Supabase 云端同步 & EAS 热更新**：
  - 平时零登录离线秒开本地 SQLite，也可绑定自己的免费 Supabase 项目实现多设备自动双向增量同步（建表脚本见 [`supabase/schema.sql`](./supabase/schema.sql)）。

### 本地预览（Windows / macOS / Linux）

```bash
git clone https://github.com/sevenliu777/sparkbox.git
cd sparkbox
npm install
npm start
```

- 在 iPhone 上用 **Expo Go** 扫码即可快速预览界面，或运行 `npm run web` 在浏览器查看。
- 桌面/锁屏小组件与 iOS 端侧离线语音识别包含原生代码，需打包独立 `.ipa` 后生效。

### 免费云端构建独立 iOS `.ipa`（无需 Mac / 无需付费开发者账号）

1. **Fork** 本仓库到你的 GitHub 账号。
2. 进入仓库 **Actions → Build Unsigned iOS IPA → Run workflow**，可按需填入自定义的 `bundle_id`、`app_group_id`、`supabase_url`、`supabase_key` 或 `eas_project_id`（也可配置在仓库 Secrets 中）。
3. 等待约 15 分钟编译完成后，下载产物 `SparkBox-iOS-Unsigned-IPA` 里的 `SparkBox-unsigned.ipa`。
4. 使用 **SideStore**（免费 Apple ID，支持 App Group 和 Wi-Fi 自动续签）、**Sideloadly** 或个人签名工具签名安装到 iPhone。

### 环境变量配置（可选）

将 [`.env.example`](./.env.example) 复制为本地 `.env.local`（已被 `.gitignore` 忽略，不会上传仓库），即可配置你自己的 Supabase、Bundle ID 或 EAS Update 参数。

### 版本更新记录

完整版本演进记录请查看 [`CHANGELOG.md`](./CHANGELOG.md) 或 [GitHub Releases](https://github.com/sevenliu777/sparkbox/releases)。

### 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
