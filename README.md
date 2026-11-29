# RideSync — A Simple Cycling FIT Transfer App

RideSync 是一款专为 Android 骑行用户打造的 FIT 文件同步应用，主要用于将**顽鹿运动（Onelap）**导出的 `.fit` 骑行文件快速解析并上传到 **Strava**。

> **核心理念**：不采集账号密码、不提取/伪造 Strava Cookie、不调用 Strava 非公开接口、不自动代点提交；通过 Android 原生 `WebChromeClient.onShowFileChooser()` 拦截 Strava 官方上传页的文件选择请求，直接填入 RideSync 中已备好的 FIT 文件 URI，由用户亲自点击 Upload / Save 完成上传。

---

## 核心功能

1. **FIT 文件接收与去重**
   - Android 系统分享菜单接收（`ACTION_SEND` / `ACTION_VIEW`）。
   - 本地文件选择（Android SAF `ACTION_OPEN_DOCUMENT` / 浏览器文件选择）。
   - 授权目录自动扫描（Android SAF `ACTION_OPEN_DOCUMENT_TREE`）。
   - 计算 **SHA-256** 文件指纹自动去重，原样保存 FIT 二进制文件到应用私有目录（`filesDir/fit_vault/`），绝不修改原始文件内容。
2. **标准 Garmin FIT 二进制协议解析**
   - 纯 TypeScript 二进制解析器，支持 FIT Header、Definition/Data Message 与压缩时间戳。
   - 提取：骑行时间、距离、运动时长、平均/最大速度、平均/最大心率、平均/最大功率、踏频、海拔爬升、GPS 轨迹。
   - 缺失字段严格留空（显示 `—`），绝不伪造数据。
3. **本地 SQLite 数据管理**
   - 使用 SQLite 持久化记录文件名、URI、SHA-256、骑行时间、距离、运动时长、导入时间及 5 态本地同步状态。
   - 支持删除本地 SQLite 索引记录，绝不擅自删除手机中的原始外部 FIT 文件。
4. **Smart Web Upload（Android 原生 WebView）**
   - `RideSyncWebView.kt` 打开官方地址 `https://www.strava.com/upload/select` 并自然保留 WebView 登录态。
   - `SmartFileChooser.kt` 重写 `WebChromeClient.onShowFileChooser()`，点击网页 **Choose Files** 时直接回调已选 FIT 文件的 `FileProvider` `Content URI`，不弹出系统文件管理器。

---

## 项目结构

```text
src/
  components/         # BottomNav, GpsTrackMap, RideDetailSheet
  pages/              # DashboardPage, ActivitiesPage, UploadPage, SettingsPage
  hooks/              # useRideSync (SQLite + FIT + Capacitor 桥接状态流)
  services/
    fit/              # fitParser.ts (二进制解析), sampleFitGenerator.ts
    storage/          # fitFileStore.ts (私有原始文件存储)
    sync/             # rideSyncBridge.ts (Capacitor Plugin 桥接)
  database/           # sqliteDb.ts (sql.js SQLite + IndexedDB 持久化)
  types/              # ride.ts
  utils/              # hash.ts (SHA-256), format.ts

android/
  app/src/main/
    AndroidManifest.xml
    res/xml/file_paths.xml
    java/com/ridesync/app/
      MainActivity.kt
      RideSyncPlugin.kt
      ShareIntentHandler.kt
      RideSyncWebView.kt
      SmartFileChooser.kt
```

---

## 本地运行与开发环境

### 1. 安装依赖

```bash
npm install
```

### 2. 启动网页端开发预览

```bash
npm run dev
```

默认运行在 `http://localhost:3000`。在浏览器预览环境中，您可以：
- 导入本地 `.fit` 文件或点击「生成标准二进制测试 .FIT」测试二进制 FIT 解析、GPS 轨迹渲染与 SHA-256 去重；
- 查看 SQLite 索引管理与状态流；
- 注意：由于浏览器安全沙箱限制，网页端无法直接拦截第三方网站的文件选择弹窗；完整的 `WebChromeClient.onShowFileChooser()` 拦截体验请在 Android 真机 APK 中运行。

### 3. 构建生产静态资源

```bash
npm run build
```

---

## 打包 Android APK 步骤

### 前置环境
- Node.js 20+
- JDK 17
- Android Studio（含 Android SDK Platform 34 & Build-Tools）

### 步骤

1. **构建 Web 产物并同步到 Capacitor Android 工程**
   ```bash
   npm run build
   npx cap sync android
   ```
   > 提示：如果尚未初始化完整的 Gradle Wrapper，可先运行 `npx cap add android`（若需要保留当前仓库提供的 `android/app/src/main/java/com/ridesync/app/*.kt` 与 `AndroidManifest.xml`，请确保先备份或直接将它们合并到生成的 `android/` 工程中）。

2. **打开 Android Studio**
   ```bash
   npx cap open android
   ```

3. **配置签名或直接构建 Debug APK**
   - 在 Android Studio 中选择 **Build → Build Bundle(s) / APK(s) → Build APK(s)**；
   - 或使用命令行构建 Debug APK：
     ```bash
     cd android
     ./gradlew assembleDebug
     ```
   - 生成的 APK 位于：
     `android/app/build/outputs/apk/debug/app-debug.apk`

4. **真机测试完整流程**
   - 将 `app-debug.apk` 安装到 Android 手机；
   - 打开 **顽鹿运动** → 进入任意骑行记录 → 右上角导出 **FIT** → 分享选择 **RideSync**；
   - RideSync 自动接收并解析完成后，点击 **上传到 Strava**；
   - 在打开的 Strava 官方上传页中点击 **Choose Files**，系统将自动填入刚才准备好的 `.fit` 文件，无需再进入系统文件夹寻找；
   - 确认网页显示文件名后，点击 Strava 网页上的 **Upload / Save** 完成上传。
