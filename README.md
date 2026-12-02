# Skills Manager

Skills Manager 是一个可视化桌面端 Agent 技能管理应用。

技术栈：Electron 38 + electron-vite 2 + React 18 + Vite 5，Markdown 渲染使用 marked + DOMPurify，技能元信息解析使用 yaml。


## 下载地址

[https://github.com/humyue/skills-desktop/releases/latest](https://github.com/humyue/skills-desktop/releases/latest)

*当前只构建了 Windows 端安装包，其他平台可以通过 clone 源码构建。*


## 运行界面

### 首页（浅色 · 清新绿）

<img src="./asserts/首页.png" width="800" />


### 首页（深色 · Everforest）

<img src="./asserts/深色首页.png" width="800" />


### 技能预览

<img src="./asserts/预览.png" width="800" />


### 搜索安装技能

<img src="./asserts/搜索安装技能.png" width="800" />


## 功能

- **两级作用域**：左侧固定「全局」与「项目」两个入口，左右两栏均支持手动拖拽调整宽度并自动记忆。
- **物理目录总览条 & 去重技能列表**：无论全局还是工作区，顶部均展示实际落盘的物理目录卡片（标注多 Agent 共用的共享目录，如 `.agents/skills`），点击卡片可按目录筛选；下方以去重列表展示技能，使用 6 色系色块区分不同目录与 Agent。
- **跨项目 / 跨 Agent 复制技能**：右侧档案卡内嵌「复制到其他项目 / Agent」面板，已跟踪（`tracked`）技能可按原仓库来源重新安装到全局或其他工作区（支持现场选择新项目目录），保留后续更新能力，并实时预览将写入的物理目录。
- **工作区管理**：记录选择过的项目目录，显示名称、路径与技能数；顺序按记录时间固定，切换不会置顶；目录缺失时标记「缺失」并禁止安装/卸载，移除只删记录、不动磁盘文件。
- **SKILL.md 预览**：档案卡点「预览 SKILL.md」，弹窗展示 frontmatter 与渲染后的正文。
- **安装技能**：
  - 「搜索 skills.sh」页签（默认）：在线搜索 [skills.sh](https://skills.sh) 并一键预览安装；
  - 「GitHub 仓库」页签：输入 `owner/repo` 或 GitHub 地址，先预览仓库内全部技能再勾选安装；
  - 目标 Agent 默认勾选本机检测到的，右侧同时显示当前作用域的目标路径；
  - 安装方式为复制到各 Agent 目录（兼容 Windows 非开发者模式）。
- **卸载与更新**：右侧档案卡按物理目录聚合展示落盘位置，支持逐目录「打开」或「移除」（多个 Agent 共用同一目录时会明确提示并同步移除）；「全部卸载」清理该技能在当前作用域下的全部副本。有仓库来源（`tracked`）的技能可点「更新」从原仓库拉取最新版本，本地导入的技能没有更新源，按钮置灰。
- **Agent 检测**：判断依据是 Agent 自己的用户目录（如 `~/.claude`、`~/.pi`、`~/.trae-cn`），而不是共享技能池 `~/.agents/skills`，避免共用目录的 Agent 被误判为已安装。
- **深浅主题 & 设置**：支持浅色（清新绿 Fresh Sage）与深色（Everforest Dark Medium）切换；内置运行环境检测（HTTP 连通性 / git 可用性 / CLI 就绪状态）、内置 CLI 版本与路径展示，以及新版本自动检测提示。


## 快速开始

```powershell
# 1. 进入项目目录
cd skills-desktop

# 2. 安装依赖（国内网络建议加镜像）
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install

# 3. 启动开发模式（自动打开应用窗口）
npm run dev
```

### 构建与打包

```powershell
npm run build   # 仅构建到 out/
npm run start   # 以生产模式预览构建结果
npm run dist    # 生成 Windows 安装包，输出到 release/
```


## 使用说明

1. **首次使用**：打开「设置」，点「检测网络与依赖」，确认 `HTTP 可达`、`git 可用`、`CLI 就绪` 三项均为正常。
   - 应用会自动沿用系统代理，若 `git` 检测失败，先确认系统代理已开启（浏览器能打开 github.com 不代表 git 能连）。
2. **记录工作区**：在左侧「项目」区域点「+ 记录」选择项目目录。首次安装时工作区列表是空的，只包含你之后主动选择的目录。
3. **按目录筛选与查看技能**：点左侧「全局」或某个工作区，顶部目录总览条可按物理目录筛选技能；点任意技能行，右侧档案卡按物理目录展示落盘路径、共享 Agent、来源与状态。
4. **跨项目 / Agent 复制技能**：选中任意有仓库来源（`tracked`）的技能，在右侧下方「复制到其他项目 / Agent」面板选择目标作用域与目标 Agent，确认写入路径后点「立即复制安装」。
5. **安装技能**：点右上角「安装技能」。
   - 「搜索 skills.sh」页签：输入关键词（至少 2 个字符）→ 点搜索结果预览；
   - 「GitHub 仓库」页签：填入来源 → 预览技能 → 勾选要装的技能；
   - 在右侧确认目标 Agent 与作用域后点「开始安装」。
6. **卸载 / 更新**：档案卡单条目录右侧「移除」只删除该物理目录副本（共享目录会同步影响共用它的 Agent）；「全部卸载」删除该技能在当前作用域下的所有副本；「更新」仅对 `tracked` 技能可用。
