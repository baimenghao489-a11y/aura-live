# 构建与发布指南

> 灵犀 · Aura Live — 构建打包和版本发布说明

## 环境要求

| 依赖 | 版本要求 |
|------|---------|
| Node.js | >= 20 LTS |
| pnpm | >= 10 |
| Git | 任意版本 |

> 本项目使用 `pnpm` 作为包管理器，请勿使用 `npm` 或 `yarn` 安装依赖。

---

## 本地开发

```bash
# 安装依赖
pnpm install

# 启动开发模式（含热更新）
pnpm dev
```

开发模式下，Vite 启动前端开发服务器（默认 http://127.0.0.1:7777），Electron 加载该地址。

---

## 本地构建

### 构建生产版本

```bash
pnpm build
```

此命令依次执行：

1. **tsc** — TypeScript 类型检查
2. **vite build** — 构建前端（`dist/`）和 Electron 主进程（`dist-electron/`）
3. **electron-builder** — 打包为安装程序（`release/${version}/`）

### 构建产物

构建完成后输出到 `release/${version}/` 目录：

| 平台 | 输出文件 |
|------|---------|
| Windows | `aura-live_{version}_windows_x64.exe` (NSIS 安装包) |
| Windows | `aura-live_{version}_windows_x64.exe.blockmap` (增量更新映射) |
| macOS | `aura-live_{version}_macos_{arch}.dmg` |
| macOS | `aura-live_{version}_macos_{arch}.dmg.blockmap` |
| 通用 | `latest.yml` / `latest-mac.yml` (更新元数据) |

### 常见问题

#### rcedit 中文元数据报错

如果在 Windows 构建时遇到 `Fatal error: Unable to commit changes`，是由于 `rcedit` 对中文元数据支持不佳。

**解决方案：** 在 `electron-builder.json` 的 `win` 部分添加：

```json
"signAndEditExecutable": false
```

#### better-sqlite3 原生模块编译失败

确保已安装 C++ 构建工具：

```bash
# Windows: 安装 Visual Studio Build Tools 或
pnpm add -g windows-build-tools
```

#### 网络问题

如果下载 Electron 或依赖时遇到网络问题，在项目根目录 `.npmrc` 中配置镜像源：

```
electron_mirror=https://npmmirror.com/mirrors/electron/
```

---

## 版本发布流程

### 1. 更新版本号

使用 bump 命令自动更新版本号并生成 changelog：

```bash
pnpm bump
```

这会执行：
- `bumpp` — 交互式选择版本号升级（patch/minor/major）
- `changelogen` — 从 git commit 生成 `CHANGELOG.md`

### 2. 提交并打标签

```bash
# 手动方式
git add CHANGELOG.md package.json
git commit -m "chore: release v1.x.x"
git tag -a v1.x.x -m "chore: release v1.x.x"
git push --follow-tags

# 或使用自动化脚本
pnpm release
```

脚本（`scripts/release.js`）自动执行：
1. `git add CHANGELOG.md package.json`
2. `git commit -m "chore: release v1.x.x"`
3. `git tag -a v1.x.x`
4. `git push --follow-tags`

### 3. GitHub Actions 自动构建发布

推送 tag 后，`.github/workflows/release.yml` 自动触发：

1. 在 Windows 和 macOS 上并行构建
2. 通过 `scripts/extract-changelog.js` 提取当前版本的 changelog
3. 创建 GitHub Release，上传构建产物（`.exe`、`.dmg`、`.blockmap`、`latest*.yml`）

> **注意：** Release 触发条件为推送 `v*` 格式的 tag。

### 4. 应用内更新

应用内置 `electron-updater` 自动更新机制：

- **发布包更新源：** 从 GitHub Releases 自动检测更新
- **开发测试：** 可在 `dev-app-update.yml` 中配置本地更新服务器地址

---

## 构建配置说明

### electron-builder.json

核心构建配置位于项目根目录 [`electron-builder.json`](file:///d:/ai/code/aura-live/electron-builder.json)：

```json
{
  "appId": "com.auralive.app",
  "asar": true,
  "directories": {
    "output": "release/${version}"
  },
  "files": ["dist-electron", "dist"],
  "extraResources": [
    {
      "from": "resources/",
      "to": "resources/",
      "filter": ["ffmpeg/**", "playwright/**"]
    }
  ],
  "win": {
    "target": [{ "target": "nsis", "arch": ["x64"] }],
    "icon": "public/favicon.png",
    "signAndEditExecutable": false
  },
  "mac": {
    "target": [{ "target": "dmg", "arch": ["x64", "arm64"] }],
    "icon": "public/favicon.png"
  },
  "nsis": {
    "oneClick": false,
    "perMachine": false,
    "allowToChangeInstallationDirectory": true,
    "deleteAppDataOnUninstall": false
  }
}
```

关键说明：

| 配置项 | 说明 |
|--------|------|
| `files` | 只打包 `dist-electron/` 和 `dist/` 目录，需先执行 `vite build` |
| `extraResources` | `resources/ffmpeg/` 和 `resources/playwright/` 作为额外资源打包 |
| `asar` | 开启 asar 打包保护源码 |
| `signAndEditExecutable` | 设为 `false` 可跳过 rcedit 资源编辑（解决中文元数据问题） |

### package.json 构建脚本

```json
{
  "main": "dist-electron/main/index.js",
  "scripts": {
    "build": "tsc && vite build && electron-builder --publish never",
    "dev": "chcp 65001 > nul && vite",
    "release": "node ./scripts/release",
    "bump": "bumpp --no-commit --no-tag --no-push && changelogen --output"
  }
}
```

---

## 目录结构（构建相关）

```
aura-live/
├── electron/
│   ├── main/          # Electron 主进程源码
│   └── preload/       # preload 脚本
├── src/               # 前端 React 源码
├── dist/              # 前端构建产物（vite build 生成）
├── dist-electron/     # 主进程构建产物（vite build 生成）
├── release/           # 打包输出目录（electron-builder 生成）
├── resources/         # 额外资源（ffmpeg、playwright）
│   ├── ffmpeg/
│   └── playwright/
├── public/            # 静态资源
├── electron-builder.json    # 构建配置
├── dev-app-update.yml       # 开发环境更新配置
└── package.json             # 项目配置与脚本
```

---

## CI/CD

### GitHub Actions

项目提供两个工作流：

| 工作流 | 触发条件 | 行为 |
|--------|---------|------|
| [build.yml](file:///d:/ai/code/aura-live/.github/workflows/build.yml) | push 到 main 分支 | 构建并上传产物（保留 7 天） |
| [release.yml](file:///d:/ai/code/aura-live/.github/workflows/release.yml) | 推送 `v*` tag | 构建并创建 GitHub Release |

> **注意：** CI 环境使用 `pnpm`，请确保本地开发也使用 pnpm 以保持一致性。

---

## 更新策略

应用使用 `electron-updater` 实现自动更新：

1. **发布包检查更新源** — `https://gitee.com/today122/aura-live/releases`
2. **更新机制** — 全量替换（非增量），下载新版本安装包覆盖安装
3. **更新配置** 由 UpdateManager 管理，用户可在设置页面查看更新

---

## 常见打包问题排查

| 错误 | 原因 | 解决 |
|------|------|------|
| `Cannot find module 'typescript/bin/tsc'` | node_modules 不完整 | 删除 node_modules 重新 `pnpm install` |
| `Fatal error: Unable to commit changes` | rcedit 中文编码问题 | 设置 `signAndEditExecutable: false` |
| `signing with signtool.exe` 失败 | 需要代码签名证书 | 设置 `"certificateFile": ""` 跳过签名 |
| `Playwright browsers not found` | 缺少浏览器引擎 | 执行 `npx playwright install chromium` |
