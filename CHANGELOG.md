# Changelog / 版本更新记录

All notable changes to **SparkBox (闪念箱)** are documented in this file.

---

## [v2.4.2] - 2027-01-02

### English
- **Swipe-Left "Done" Action on Inbox Cards**:
  - Added a quick green **Done** (or **Reopen** for completed reminders) action right next to **Delete** when swiping left on any Inbox note card with a reminder.
- **Silent Background Notification Actions**:
  - Switched notification quick actions (**Mark Complete** & **Snooze 15m**) to `opensAppToForeground: false` so tapping them from the Lock Screen or Notification Center completes/snoozes the reminder silently in the background without opening the app.
  - Made notification completion idempotent (`completeReminder`) and moved cloud session check off the critical startup path so background launches finish in milliseconds.

### 简体中文
- **首页卡片左滑新增「已完成」**：
  - 在收集箱中，对带有提醒的卡片左滑即可在「删除」旁看到绿色 **「已完成 / 完成本次」**（已完成则显示「取消完成」），一键标记完成并立刻停掉后续追提醒。
- **通知栏后台静默完成（无需跳回 App）**：
  - 将系统通知长按快捷操作（**标记完成** / **推迟 15 分钟**）改为后台静默执行（`opensAppToForeground: false`），锁屏或下拉通知栏点选后直接在后台完成、取消后续 20 分钟追提醒并刷新角标与小组件，不再强制跳转打开 App。
  - 优化冷启动路径（不再阻塞等待云端网络校验）并改用幂等完成接口，提升后台静默响应速度与可靠性。

---

## [v2.4.1] - 2026-12-30

### English
- **Fixed iOS System Language Detection (`System` mode)**:
  - Updated `i18n/index.ts` to read `Settings.get('AppleLanguages')` via React Native 0.88's TurboModule `Settings` API first (instead of legacy `NativeModules.SettingsManager.settings`), preventing Chinese iOS devices from falling back to English when `Language` is set to `System`.
  - Added `CFBundleLocalizations: ["en", "zh-Hans"]` to `app.json` for future native iOS builds.

### 简体中文
- **修复 iOS「跟随系统」语言误判为英文的问题**：
  - 适配 React Native 0.88 新架构（Bridgeless），改为优先通过 TurboModule `Settings.get('AppleLanguages')` 读取 iPhone 真实系统首选语言，修复中文系统在「跟随系统」模式下回落为英文的 Bug。
  - 在 `app.json` 补充 `CFBundleLocalizations: ["en", "zh-Hans"]`，方便后续原生打包自动匹配双语系统控件。

---

## [v2.4.0] - 2026-12-29

### English
- **Full Bilingual Support (English & Simplified Chinese)**:
  - Added a language switcher in **Settings** (`System`, `简体中文`, `English`) with automatic system locale detection and zero extra native dependencies.
  - Localized all screens, navigation headers, tabs, modals, toasts, date/time formatters, repeat rules, notification banners & long-press action buttons, Markdown export, Supabase auth error messages, and iOS Home/Lock Screen widgets.
  - Automatically switches iOS `DateTimePicker` wheel locale and on-device `SFSpeechRecognizer` dictation language (`en-US` / `zh-CN`) to match the active language.
- **Open-Source Privacy & Configuration Hardening**:
  - Replaced personal bundle/group/EAS identifiers in `app.json` and GitHub Actions with clean open-source defaults (`com.sparkbox.app`) and dynamic environment overrides via `app.config.js` + `.env.example`.
  - Synced in-app Supabase setup SQL script with the full `supabase/schema.sql` (`sort_order`, tag tombstones, RLS policies, and media bucket).
  - Rewrote README with English on top and Chinese below, plus MIT license update and full release changelog.

### 简体中文
- **全应用双语支持（English / 简体中文）**：
  - 设置页新增语言切换（`跟随系统`、`简体中文`、`English`），零额外原生依赖，支持现有安装包直接热更新生效。
  - 完成全部页面、导航栏、输入栏、弹窗、日期格式、通知标题与长按按钮、导出备份、云同步提示及桌面/锁屏小组件的双语适配。
  - 自动联动切换 iOS 时间选择器语言和端侧离线语音识别语种（`zh-CN` / `en-US`）。
- **开源公开隐私整理与通用配置**：
  - 将 `app.json` 与 GitHub Actions 中的个人配置抽离至本地 `.env.local`（通过 `app.config.js` 动态读取），仓库默认配置完全通用干净，并补充 `.env.example`。
  - 同步更新应用内一键复制的 Supabase 建表脚本，对齐最新完整表结构；主页 `README.md` 升级为英文置顶的双语文档并补充完整版本更新记录。

---

## [v2.3.0] - 2026-12-28

### English
- **Persistent Follow-Up Reminders ("Nag Until Done")**:
  - Reminders that are not marked complete after firing now automatically re-alert every **20 minutes** (configurable `5 / 10 / 15 / 20 / 30 / 60m` or toggleable off in **Settings → Reminders & Notifications**).
  - Added a pure deterministic global scheduler (`services/reminderSchedulePlanner.ts`) that stays strictly within iOS's 64-notification hard cap (60-slot budget), pre-schedules up to 12 hours of follow-ups while the app is closed, and upgrades overdue reminders to infinite native repeating intervals once opened.
  - Marking complete, snoozing, clearing, or deleting immediately cancels all scheduled follow-ups and dismisses stacked banners in Notification Center.
  - Fixed notification response deduplication to include delivery timestamp so repeating alerts can be acted on multiple times.

### 简体中文
- **未完成持续提醒（每隔 20 分钟自动催办）**：
  - 提醒到点后若未点「完成」，将自动每隔 **20 分钟**再次提醒直到标记完成为止（可在设置页开关或切换 `5 / 10 / 15 / 20 / 30 / 60 分钟` 间隔）。
  - 新增全局确定性调度引擎，在严格不超过 iOS 64 条系统通知上限的前提下，彻底关闭 App 也能自动预排最长 12 小时追提醒，打开 App 后自动切换为无限循环催办；标记完成、推迟、清除或删除会立即取消所有追提醒并清理通知中心旧横幅。
  - 修复重复通知点击/长按操作的去重键，确保多次触发的重复提醒每次都能正常响应快捷操作。

---

## [v2.2.0] - 2026-12-27

### English
- **Global Time / Manual Sort Toggle**:
  - Added a compact `⇅` sort mode toggle in the Inbox header to switch between **Chronological (Pinned First)** and **Manual Sort**.
  - Built a variable-height drag-to-reorder list (`ManualSortNoteList`) using `react-native-gesture-handler` v3 + Reanimated 4 (0.2s long-press to lift and drag smoothly without disrupting timestamps).
  - Persisted custom order with fractional `sort_order` in SQLite, Web storage, and Supabase cloud sync.

### 简体中文
- **全局「按时间 / 手动排序」切换与长按拖动**：
  - 首页顶部新增 `⇅` 排序切换按钮，支持在不打乱原始时间线的前提下自由切换至手动排序模式。
  - 实现适配不定高卡片的长按 0.2 秒丝滑拖动排序组件，并通过分数序 `sort_order` 持久化至本地 SQLite 与 Supabase 云端。

---

## [v2.1.1 – v2.1.4] - 2026-12-27

### English
- **Performance & Battery Optimizations (`v2.1.1`)**:
  - WidgetKit snapshot JSON deduplication, local image existence cache + automatic orphan image sweep, streaming 32KB cutoff / 1.5MB cap for web link previews, 500ms debounced draft saving, 1s voice timer interval, split `ToastStateContext` to prevent full-tree re-renders, foreground refresh/sync/trash cooldowns, memoized `NoteCard` + `FlatList` virtualization, and transactional SQL tag updates.
- **Drag-to-Reorder Tags (`v2.1.2 – v2.1.3`)**:
  - Replaced arrow buttons in Tag Management with 0.2s long-press drag-to-reorder using zero-`setState` Reanimated shared values and memoized RNGH v3 exclusive gestures.
- **Compact Home Layout (`v2.1.4`)**:
  - Removed the oversized Home header title and tightened top header & bottom tab bar spacing for ~70pt more reading space.

### 简体中文
- **性能与省电专项优化（`v2.1.1`）**：
  - 优化小组件快照去重、图片存在性缓存与孤立图片自动清理、链接预览流式截断防内存峰值、草稿防抖保存、拆分 Toast 上下文减少全页重绘、前台刷新与同步冷却节流、列表卡片 memo 与事务型 SQL 更新。
- **标签长按拖动排序（`v2.1.2 – v2.1.3`）**：
  - 标签管理页改用 0.2 秒长按浮起拖动排序，并通过零 `setState` 手势配置修复 iOS 拖动中途回弹问题。
- **首页更紧凑排版（`v2.1.4`）**：
  - 移除首页大号标题并收紧顶部与底部导航栏留白，释放约 70pt 垂直浏览空间。

---

## [v2.1.0] - 2026-12-27

### English
- Integrated **EAS Update** (`expo-updates`) with an in-app **Check for Updates** flow in Settings.
- Fixed deleted built-in tags reappearing after sync by introducing tag `sort_order`, `updated_at`, and `deleted_at` LWW tombstones across SQLite, Web storage, and Supabase.
- Redesigned the bottom composer into a spacious two-tier card with clean empty input and larger touch targets (`# Tag`, `Remind`, `Photo`, 44×44 Send/Voice button).
- Simplified swipe gestures on note cards (removed redundant right-swipe Reschedule; kept right-swipe Delete and left-swipe Pin).

### 简体中文
- 接入 **EAS Update** 在线热更新，设置页支持一键检查更新并重启生效。
- 为标签增加排序字段与删除墓碑机制（`deleted_at` + LWW），彻底修复自带标签删除后同步复活的问题。
- 重构底部输入栏为双层宽大卡片：去掉过长占位提示语，放大标签/提醒/图片/发送语音按钮更易点击；精简卡片右划菜单，移除冗余改期按钮。

---

## [v2.0.0] - 2026-12-27

### English
- **Bespoke Warm Book-Page App Icon & Splash Screen** (light & dark variants).
- **Native iOS Home Screen & Lock Screen Widgets** (`expo-widgets` + `@expo/ui`) with `sparkbox://quick-capture` deep link.
- **On-Device Offline iOS Speech Recognition** (`expo-speech-recognition`) integrated directly into long-press on the send button—zero API keys, works completely offline.
- **Optional Supabase Cloud Sync** (offline-first local SQLite + two-way incremental sync for notes, tags, reminders, and image attachments with per-user RLS).
- **GitHub Actions Unsigned iOS `.ipa` Workflow** (`macos-26` / Xcode 26) for zero-cost cloud compilation with embedded WidgetKit extension.

### 简体中文
- 设计并内置温暖淡黄书页风专属 iOS 图标与深浅双色启动图。
- 新增原生 iOS 桌面小组件（小/中号）与锁屏一键速记组件（圆形/矩形/顶部），轻点直达底部输入框。
- 长按发送键融合 iPhone 端侧离线语音识别，断网可用、零 API Key、实时流式出字。
- 新增可选 Supabase 免费云端双向同步与图片存储桶（严格 RLS 用户隔离），并内置 GitHub Actions `macos-26` 免费云端 `.ipa` 编译工作流。

---

## [v1.1.0] - 2026-12-27

### English
- Added custom date & time picker modal directly inside the bottom composer reminder tray.
- Added dedicated **Tag Management** screen (create, rename, non-destructive delete).
- Added **Photo / Camera attachments** (up to 4 images per note with fullscreen lightbox) and **automatic web link bookmark preview cards**.
- Added **30-day Trash** with instant Undo Toast, interactive iOS long-press notification actions (`Mark Complete` / `Snooze 15m`), and **Markdown / JSON export**.

### 简体中文
- 底部输入栏提醒托盘新增「自定义时间」选择器；新增独立「标签管理」页面。
- 支持每条灵感附带最多 4 张图片/拍照附件（点击全屏预览）与粘贴链接自动生成网页书签卡片。
- 新增 30 天回收站与 Toast 一键撤销、通知长按快捷操作（标记完成 / 推迟 15 分钟）以及 Markdown / JSON 导出备份。

---

## [v1.0.0] - 2026-12-27

### English
- Initial release of **SparkBox**: warm pale-yellow book-page aesthetic (light & dark themes), persistent bottom chat-style composer, inline `#tag` parsing & filter bar, full-text search, pinning, local SQLite storage, and one-time / recurring local reminders (`Daily`, `Weekdays`, `Weekly`, `Monthly`) with dedicated Reminders tab.

### 简体中文
- **闪念箱（SparkBox）** 首个版本发布：温暖淡黄书本页日夜双色主题、底部常驻聊天式速记栏、内联 `#标签` 识别与筛选、全文搜索、置顶、本地 SQLite 离线存储，以及单次与周期性重复提醒事项视图。
