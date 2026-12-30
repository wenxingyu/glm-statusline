# glm-statusline

[![CI](https://img.shields.io/github/actions/workflow/status/wenxingyu/glm-statusline/test.yml?branch=main&label=CI&logo=github)](https://github.com/wenxingyu/glm-statusline/actions/workflows/test.yml) [![Latest tag](https://img.shields.io/github/v/tag/wenxingyu/glm-statusline?sort=date&label=tag)](https://github.com/wenxingyu/glm-statusline/tags) [![npm version](https://img.shields.io/npm/v/@wenxingyu/glm-statusline?logo=npm)](https://www.npmjs.com/package/@wenxingyu/glm-statusline) [![npm downloads](https://img.shields.io/npm/dw/@wenxingyu/glm-statusline)](https://www.npmjs.com/package/@wenxingyu/glm-statusline) [![Node.js version](https://img.shields.io/node/v/@wenxingyu/glm-statusline?logo=nodedotjs)](https://nodejs.org/) [![License: MIT](https://img.shields.io/npm/l/@wenxingyu/glm-statusline)](LICENSE)

Claude Code 底部状态栏插件：显示智谱 GLM / MiniMax 额度、DeepSeek 余额、会话累计 token 和估算生成速度。

支持 Windows、Linux 和 macOS；纯 Node.js 实现，无原生扩展。

```
GLM-4.6 | glm-statusline | main | ctx 87% | PRO 5h 62% (2h12m) · 周 88% (3d4h) · ¥46.2
```

- `5h 62%` — Coding Plan 5 小时窗口**剩余**百分比，`(2h12m)` 为重置倒计时
- `周 88%` — 每周窗口剩余（老套餐无此项，自动隐藏）
- `¥46.2` — 按量付费账户可用余额（仅国内版；套餐用户可关闭）
- `ctx 87%` — 上下文窗口**剩余** 87%。可用 `contextDisplay` 切换为占用率。`ctx ~87%` 为历史估算，`ctx --` 表示暂无可靠数据
- 上下文占用达到 60% 时变黄，达到 85% 时变红。套餐剩余额度降至 40% 时变黄，降至 15% 时变红。其余情况显示绿色
- 额度查询结果缓存 60 秒。正常过期后先显示上次查到的额度并在后台刷新；首次查询或旧值已超过兜底期限时等待接口，超时默认 5 秒。
- 同一账号并发刷新时只发起一组请求，其他调用显示有效缓存或「GLM 刷新中」
- 仅当查询失败且状态栏继续使用旧值时，显示「缓存」。超过兜底期限后停止显示旧值。

默认启用会话用量与估算生成速度，显示示例（配置见下方）：

```text
deepseek-flash[1m] | glm-statusline | ctx ~82% | tok 11.9M ↑104.7k ↓94.5k c98.33% · ¥0.7175 | 150 tok/s | ¥97.81
```

- `tok` 显示主 Agent 和子 Agent 的会话累计用量。`↑` 为输入，`↓` 为输出，`c` 为缓存读取与创建合计占总 token 的百分比，保留两位小数。实际不足 100% 但四舍五入会进到 100.00% 时显示 `c>99.99%`。直连 DeepSeek 官方 API 时末尾显示人民币费用估算。
- `speed`：最近 5 次响应的估算生成速度，可用 `speedSamples` 调整到 1–20。
- `deepseek`：DeepSeek 可用余额，支持人民币和美元；断网时可显示带「缓存」标记的旧余额。
- `minimax`：MiniMax M Plan 的 5 小时及每周剩余额度，支持国内与国际平台。
- 深色终端按 `COLORFGBG` 的背景色选择亮色；支持 256 色时使用更清晰的蓝、紫、红色。

## 版本更新

| 版本 | 主要变化 | 哪些用户建议升级 |
|---|---|---|
| **1.1.2** · 2026-12-30 | `ctx` 默认仍显示剩余比例，升级时自动补齐缺失的 `contextDisplay`，保留已有设置 | 希望切换上下文显示方式的用户 |
| **1.1.1** · 2026-12-21 | 自动升级成功后显示新版版本号 10 分钟。`--setup` 补齐更新配置并说明生效时机 | 1.1.0 用户默认自动升级，需补齐配置字段时运行 `--setup` |
| **1.1.0** · 2026-12-21 | [自动更新](#自动更新)默认静默安装补丁版，次版本和主版本在状态栏提醒。检查和下载复用代理配置 | 1.0.x 用户需手动升级一次 |
| **1.0.22** · 2026-12-21 | 修复 Node.js 24 下通过代理查询 HTTPS 接口时偶发的连接中断 | 使用 HTTP 或 HTTPS 代理的用户 |
| **1.0.21** · 2026-12-21 | 额度或余额正常后台刷新时照常显示，查询失败且沿用旧值时才标记「缓存」 | 使用 GLM、DeepSeek 或 MiniMax 额度与余额分段的用户 |
| **1.0.20** · 2026-12-08 | 缓存占比保留两位小数，例如 `c99.54%`，只有占满总用量才显示 `c100.00%` | 使用 `tok` 分段的用户 |
| **1.0.19** · 2026-12-08 | `tok` 默认显示缓存占比，例如 `c94%` | 使用 `tok` 分段的用户，升级后自动生效 |
| **1.0.18** · 2026-12-01 | `tok` 合并主、子 Agent 用量，缓存标记改为 `C` | 使用子 Agent 或遇到缓存图标宽度不一致的用户 |
| **1.0.17** · 2026-12-01 | 恢复 1.0.15 的 token 明细间距和四位小数费用 | 希望用量和费用更易扫读的用户 |
| **1.0.16** · 2026-12-01 | 收紧 token 用量显示，DeepSeek 会话费用显示三位小数 | 使用 `tok` 分段的用户 |
| **1.0.15** · 2026-12-01 | DeepSeek 会话费用合并到 `tok`，支持单独关闭；升级时备份并迁移旧分段配置 | 使用 DeepSeek 的用户 |
| **1.0.14** · 2026-12-01 | 新增可配置的 `cost` 分段，按 DeepSeek 官方峰谷价估算会话 token 费用 | 直连 DeepSeek 官方 API 的用户，已有配置可添加 `cost` |
| **1.0.13** · 2026-11-28 | 加快长会话统计、启动和历史上下文扫描，过期额度可在后台刷新 | 所有用户，尤其是长会话或接口延迟较高的用户 |
| **1.0.12** · 2026-11-27 | Git worktree 改用 `🌳` 图标，终端背景未知时目录名使用亮蓝色 | 使用 worktree 或深色终端的用户 |
| **1.0.11** · 2026-11-26 | Git 分段显示当前 worktree 名称，例如 `feature/login · login-review` | 使用 Claude Code worktree 会话或手动管理 Git worktree 的用户 |
| **1.0.10** · 2026-11-15 | 修复 Claude Code `--settings` 切换 DeepSeek 和 GLM 时的状态栏查询 Key 冲突 | 通过 `--settings` 切换服务商或国内外平台的用户 |
| **1.0.9** · 2026-10-16 | 默认显示 token 和速度；首次升级备份并重置配置；修复 MiniMax 国内域名识别，统一精简显示 | 所有用户；升级需运行 `--setup`，原状态栏自定义配置会先备份再重置 |
| **1.0.8** · 2026-10-16 | 自动识别 GLM / DeepSeek / MiniMax，新增会话 token 和估算速度，多服务商并发查询 | 使用多家服务商或关注会话用量的用户；已有配置需将服务商分段改为 `auto` |
| **1.0.7** · 2026-10-14 | 新安装默认自动选择中英文标签和状态提示，可固定为中文或英文 | 希望跟随系统语言的用户；已有配置需将 `lang` 改为 `auto` |
| **1.0.6** · 2026-10-14 | 补齐历史更新日志，npm 首页展示版本摘要，发布后自动生成 GitHub Release | 文档与发布流程更新；状态栏功能与 1.0.5 相同，已有 1.0.5 用户可按需升级 |
| **1.0.5** · 2026-10-14 | 修复 Windows 无 Git Bash 时 PowerShell 无法启动状态栏；支持带空格路径 | Windows 状态栏不显示的用户，升级后必须重新运行 `--setup` |
| **1.0.4** · 2026-10-12 | 支持 HTTP / HTTPS 代理、代理认证和 `NO_PROXY` | 需要经代理查询额度或余额的用户 |
| **1.0.3** · 2026-10-11 | 修复恢复会话后的上下文比例；估算值标记 `~`，未知值显示 `--` | 使用恢复会话、关注上下文剩余比例的用户 |

查看[完整更新日志（含早期版本）](https://github.com/wenxingyu/glm-statusline/blob/main/CHANGELOG.md)
或 [GitHub Releases](https://github.com/wenxingyu/glm-statusline/releases)。

**升级到 1.1.2**

发布到 npm 后，使用默认配置的 1.1.x 用户会在下次后台检查时自动升级。1.0.x 用户或希望立即升级的用户可运行下方命令，当前会话下次刷新状态栏时生效。

```bash
npx --yes @wenxingyu/glm-statusline@latest --setup
```

Windows PowerShell 可将 `npx` 换成 `npx.cmd`。
升级到 1.1.2 时，若 `~/.claude/glm-statusline.json` 缺少 `contextDisplay`，会先备份原文件，再补入 `"contextDisplay": "remaining"`。已设置的值会保留。手动升级时由 `--setup` 执行，自动升级时在新版首次刷新状态栏时执行。
用 `--setup` 升级到 1.0.15 时，如果配置里有旧版 `cost` 分段，会先备份用户配置，再自动迁移。
从早于 1.0.9 的版本首次升级时，`--setup` 会先备份旧状态栏配置，再整体替换为新默认配置，自动启用 `tok`、`speed`、`auto`。
每次迁移各执行一次，重复安装保留用户修改。仅升级全局 npm 包不会更新已部署的运行文件。

## 安装

需要 Node.js 18.17 或更高版本及 npm，无第三方运行依赖。从源码安装时才需要 Git。

| 系统 | 安装终端 | 默认用户配置 |
|---|---|---|
| Windows | PowerShell、CMD 或 Git Bash | `%USERPROFILE%\.claude\glm-statusline.json` |
| Linux | Bash 等终端 | `~/.claude/glm-statusline.json` |
| macOS | Zsh 或 Bash | `~/.claude/glm-statusline.json` |

下方安装命令三端通用。Windows PowerShell 若限制 `npm.ps1` 执行，可使用
`npm.cmd` / `npx.cmd` / `glm-statusline.cmd`。使用 WSL 时，请在 WSL 内安装 Node.js
并运行安装命令，使配置和运行文件位于 WSL 用户目录。

包公开发布到 npm，无需 npm 或 GitHub 账号即可安装。

### 方式一：npx 一键配置（推荐）

```bash
npx --yes @wenxingyu/glm-statusline@latest --setup
```

### 方式二：npm 全局安装

```bash
npm install -g @wenxingyu/glm-statusline@latest
glm-statusline --setup
```

请使用完整包名 `@wenxingyu/glm-statusline`，安装后的命令名为 `glm-statusline`。
若镜像源尚未同步新版本，可在 npm/npx 命令中添加 `--registry=https://registry.npmjs.org/`。

`--setup` 会：

1. 将运行文件保存到 `~/.claude/glm-statusline/`，状态栏从本地启动。
2. 创建或迁移用户配置 `~/.claude/glm-statusline.json`。迁移需要修改已有配置时，先生成
   `glm-statusline.json.backup-时间戳-唯一标识`。
3. 更新 `~/.claude/settings.json` 中的 `statusLine`，保留其他设置。
   如需替换已有设置，会先生成 `settings.json.backup-*` 备份。

升级到 1.0.15 时，有 `tok` 的配置会移除旧版 `cost` 项。配置里缺少 `tok` 时，`tok` 会接替旧版 `cost` 的位置。其余选项会保留。
早于 1.0.9 的版本首次升级时仍使用一次性的默认配置迁移。Claude `settings.json` 中的 API Key、代理和权限等其他设置会保留。
旧状态栏配置按原始内容完整备份，安装完成会打印备份路径。备份失败时中止写入。
如需恢复，将该备份复制回 `~/.claude/glm-statusline.json` 即可。
迁移记录保存于 `~/.claude/glm-statusline/setup-state.json`，后续重复运行 `--setup`
保留用户修改及手动恢复的配置，无需修改该记录。

升级时重新执行上方带 `@latest` 的安装命令，再运行 `--setup` 更新固定目录中的运行文件。
全局包本身升级不会自动覆盖已部署的运行文件。Linux/macOS 使用 Node.js 绝对路径，
若其安装路径发生变化，请重新运行 `--setup`；Windows 使用 `PATH` 中的 `node`。

### 从源码运行

```bash
git clone https://github.com/wenxingyu/glm-statusline.git
cd glm-statusline
node statusline.mjs --setup
```

当前会话下次刷新状态栏时生效。默认根据 `ANTHROPIC_BASE_URL` 自动识别
GLM、DeepSeek 或 MiniMax，复用对应的 Claude Code API Key，也支持各家的专用 Key。

### Windows 状态栏不显示

Claude Code 在 Windows 上有 Git Bash 时使用 Git Bash，没有时使用 PowerShell
（见[官方说明](https://code.claude.com/docs/en/statusline#windows-configuration)）。
旧版安装器生成的 `"C:/Program Files/nodejs/node.exe" "脚本路径"` 不能在 PowerShell
中直接执行，因此即使手动运行脚本正常，状态栏也可能完全不显示。

当前安装器在 Windows 上生成以下形式，兼容 PowerShell、CMD 和 Git Bash：

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"C:/Users/你的用户名/.claude/glm-statusline/statusline.mjs\""
  }
}
```

脚本路径的引号需要保留，以支持带空格的用户目录；路径使用正斜杠。
旧配置可重新运行修复后的 `--setup` 自动更新并备份，也可按上例仅修改 `statusLine.command`。
请确认启动 Claude Code 的终端中 `node --version` 可用；若刚安装或修改 Node.js 的 `PATH`，
关闭并重新打开终端，再启动 Claude Code。

## 自动更新

运行 `--setup` 升级时会一次性补齐用户配置中缺少的 `autoUpdate` 字段，保留已有设置并在修改前备份。

从 1.1.0 起，运行 `--setup` 后，状态栏默认每 24 小时在后台检查 npm 官方仓库的 `latest` 版本。首次检查在安装满 24 小时后显示状态栏时触发。多个会话共用检查结果。

版本检查和安装包下载与额度查询共用代理设置。进程环境优先于 Claude Code 的 `settings.json` 中的 `env`，支持 `HTTPS_PROXY`、`HTTP_PROXY`、`ALL_PROXY` 和 `NO_PROXY`。内网需要通过代理访问 `registry.npmjs.org` 时，请确认该域名未被 `NO_PROXY` 排除。

同一主版本和次版本内的补丁自动安装。新版本生效后，状态栏末尾以绿色显示 `✓ 已更新至 v1.1.1`，从首次显示起保留 10 分钟，每次升级只提示一次。设为 `autoUpdate.notify: false` 可关闭提示并继续自动安装。

更新程序校验 npm 提供的 SHA-512 摘要，使用系统 `tar` 在独立目录准备运行文件，核对版本并试运行后才切换。检查或安装失败时继续使用原版本，按检查间隔重试。

遇到新的次版本或主版本时，状态栏末尾会显示 `↑ v1.2.0 可更新`。连续 3 次失败会显示「自动更新失败」。提示每天从首次显示起保留 10 分钟，随状态栏重新渲染消失。手动升级可运行 `npx --yes @wenxingyu/glm-statusline@latest --setup`。

如果只想接收提醒，可在 `~/.claude/glm-statusline.json` 中加入以下字段。要完全关闭更新检查，将 `enabled` 设为 `false`。

```json
{
  "autoUpdate": { "enabled": true, "channel": "notify" }
}
```

## 配置

编辑 `~/.claude/glm-statusline.json`。配置优先级为：
`GLM_STATUSLINE_CONFIG` 指定的文件 → 用户配置 → 包内 `config.json` → 内置默认值。
仅在文件不存在时继续查找；文件存在但 JSON 无效时使用内置默认值。

| 字段 | 默认 | 说明 |
|---|---|---|
| `segments` | `["model","dir","git","ctx","tok","speed","auto"]` | 分段及顺序。`tok` 显示会话用量，`speed` 显示估算生成速度。`auto` 按接口域名选择服务商，也可用 `glm`、`deepseek`、`minimax` 固定服务商 |
| `deepseek.showCost` | `true` | 直连 DeepSeek 官方 API 时，在 `tok` 段末尾显示会话费用估算 |
| `lang` | `auto` | 自动选择标签和状态提示语言；`zh` 固定中文（周），`en` 固定英文（wk） |
| `autoUpdate.enabled` | `true` | 设为 `false` 关闭检查、自动安装和提示 |
| `autoUpdate.channel` | `patch` | `patch` 自动安装补丁版，`notify` 只提示有新版本 |
| `autoUpdate.notify` | `true` | 设为 `false` 隐藏更新和失败提示 |
| `autoUpdate.intervalHours` | `24` | 后台检查间隔，至少 1 小时 |
| `glm.platform` | `auto` | `cn`（open.bigmodel.cn）/ `en`（api.z.ai）/ `auto`（按 `ANTHROPIC_BASE_URL` 判断） |
| `glm.showBalance` | `true` | 是否查询并显示按量付费余额 |
| `glm.showLevel` | `true` | 是否显示套餐等级（LITE/PRO/MAX） |
| `cacheTtlSeconds` | `60` | 额度查询缓存时间 |
| `staleSeconds` | `1800` | 查询失败或后台刷新时，旧数据距最后成功查询的最大秒数；`0` 禁用这两种用法 |
| `timeoutMs` | `5000` | 单次请求超时 |
| `contextLimit` | `0` | 上下文窗口大小，`0` = 优先使用 Claude Code 上报值，缺失时按模型自动（200k / 1M） |
| `contextDisplay` | `"remaining"` | `"remaining"` 显示上下文剩余比例，`"used"` 显示占用率。两种模式均按占用率着色 |
| `speedSamples` | `5` | 速度使用的最近响应数，范围 1–20，取整数 |
| `minimax.platform` | `auto` | `cn` 国内 / `en` 国际 / `auto` 按 `ANTHROPIC_BASE_URL` 识别，未识别时使用国内平台 |
| `minimax.model` | `auto` | 额度池名称；自动优先选择 `general`，仅有一项时选该项；多项且无 `general` 时需显式填写接口的 `model_name` |
| `minimax.level` | `auto` | `go` / `explore` / `build` 手动指定官方档位名称；`auto` 不猜测，当前额度接口未提供档位时隐藏 |
| `minimax.showLevel` | `true` | 是否显示已配置的 MiniMax 档位名称 |

### Git worktree 显示

默认启用的 `git` 分段会在 linked worktree 的分支名前显示 `🌳` 图标，例如 `🌳 feature/login`，不再重复显示 worktree 名称。
支持 Claude Code 的 worktree 会话和手动通过 `git worktree add` 创建的工作树。在主工作树中，`git` 分段只显示分支，不显示图标。仅有 worktree 信息而无法读取分支时，只显示 `🌳`。

### 自动识别服务商（默认）

```json
{
  "segments": ["model", "dir", "git", "ctx", "tok", "speed", "auto"]
}
```

`auto` 每次运行根据 `ANTHROPIC_BASE_URL` 的主机名选择额度或余额分段：

| 接口主机名 | 自动显示 |
|---|---|
| `bigmodel.cn`、`z.ai` 及其子域 | GLM 额度及可选余额 |
| `api.deepseek.com` | DeepSeek 余额 |
| `minimaxi.com`、`minimax.cn`、`minimax.io`、`minimax.chat` 及其子域 | MiniMax 额度 |

服务商及国内/国际平台优先使用当前会话的 `ANTHROPIC_BASE_URL`，缺失时读取全局
`settings.json`。复用的通用 Key 优先取当前会话的值，全局通用 Key 仅用于同一服务商和平台。
各服务商的专用 Key 仍优先用于该服务商的额度或余额查询。

**URL 缺失、无效或不属于这三家时，自动隐藏该分段，不发起额度/余额请求**，
其他分段照常显示。不会根据模型名称、Key 字符串或已有专用 Key 猜测服务商。
设置 `GLM_STATUSLINE_DEBUG=1` 可在 stderr 查看跳过原因；手动运行 `--query`
且没有可查询的服务商时，会给出原因并以非零状态退出。

使用自定义网关时，可手动配置 `glm`、`deepseek` 或 `minimax` 分段及对应专用 Key，
查询仍使用该服务商的官方接口。`auto` 可与手动分段并用，解析后相同服务商只保留首次出现的位置，
只查询和显示一次。`--demo` 中的 `auto` 固定展示 GLM 假数据。

### 用 Claude Code `--settings` 切换服务商

在每个服务商的 JSON 文件中，将对应的 `ANTHROPIC_BASE_URL` 和 `ANTHROPIC_AUTH_TOKEN`
（或 `ANTHROPIC_API_KEY`）一起放进 `env`，再启动各自的会话。

```bash
claude --settings ./deepseek.json
claude --settings ./glm.json
```

默认的 `auto` 分段会随会话切换，两个会话可以同时查询各自的额度或余额。
各文件使用同一种认证变量名可避免 Claude Code 同时检测到两种通用 Key 的提示。
在终端独立运行 `glm-statusline --query` 时，查询使用该进程的环境和全局设置。

直连 DeepSeek 官方 API 时，`tok` 默认在用量后显示费用。将 `deepseek.showCost` 设为 `false` 即可隐藏费用。

### MiniMax

在用户配置中添加 `minimax` 段：

```json
{
  "segments": ["model", "dir", "ctx", "tok", "speed", "minimax"],
  "minimax": { "platform": "auto", "model": "auto" },
  "speedSamples": 5
}
```

显示示例：`MiniMax 5h 62% (2h12m) · 周 88% (3d4h)`。
档位名称使用最新官方 [M Plan](https://platform.minimax.cn/docs/m-plan/intro) 的
Go / Explore / Build，不区分极速版。
[官方 CLI 的额度响应定义](https://github.com/MiniMax-AI/cli/blob/main/src/types/api.ts)
没有档位字段，官方也没有公布旧 `total_count` 数值与新档位的固定映射，因此默认不推断档位。
如果需要显示，可按自己的订阅设置 `"minimax": { "level": "go" }`，
单家显示为 `Go 5h 62% · 周 88%`；`minimax.showLevel: false` 可关闭档位显示。
手动配置只改变档位标签，不改变查询账号、额度池或百分比。
`--query` 的 `level` 为手动配置的档位，默认 `null`；旧缓存中的推断档位会被忽略。

额度和余额默认精简显示：单家服务商时，GLM 显示 `PRO · 5h 62% · 周 88%`，
MiniMax 有已配置的档位时显示 `Go 5h 62% · 周 88%`，DeepSeek 显示 `¥97.81`。
同时启用多家时自动加上 `GLM`、`MiniMax`、`DeepSeek` 名称，仍按配置顺序显示。
MiniMax 没有显示档位时保留 `MiniMax` 名称。未配置 Key、查询失败等状态始终保留服务商名。
服务商数量在 `auto` 解析并去重后计算，`auto` 与同一家手动分段并用不会重复显示或增加前缀。

将订阅 Key 放入进程环境或 Claude `settings.json` 的
`env.MINIMAX_API_KEY`（进程环境优先）。也可复用现有 `ANTHROPIC_AUTH_TOKEN` /
`ANTHROPIC_API_KEY`，其 `ANTHROPIC_BASE_URL` 必须是 MiniMax 域名：
`minimaxi.com` / `minimax.cn` / `minimax.io` / 旧 `minimax.chat` 及其子域；其他服务商的 Key 会提示不匹配。
国际平台 URL（例如 `https://api.minimax.io/anthropic`）自动选择 `en`，
国内 URL（例如 `https://api.minimaxi.com/anthropic` 或 `https://api.minimax.cn/anthropic`）选择 `cn`。
仅设置专用 Key 而没有 MiniMax base URL 时，国际账号请显式配置 `"platform": "en"`。

本段查询 MiniMax 官方额度接口（参见 [M Plan 用量说明](https://platform.minimax.cn/docs/m-plan/usage-rules)），
显示套餐剩余比例与重置倒计时，不包含按量付费账户的现金余额。
优先使用 `general` 额度池，不将多个模型的共享额度相加。剩余比例读取
`current_interval_remaining_percent` / `current_weekly_remaining_percent`；
只有计数字段、缺少有效百分比时提示查询失败，避免误读不同接口的 `usage_count` 语义。
响应字段参考[官方仓库中的原始响应报告](https://github.com/MiniMax-AI/MiniMax-M2.7/issues/48)，
未使用真实账号验证本地接入。`remains_time` 仅用于重置倒计时，不作为额度比例。
缓存、重试间隔、超时及代理复用现有配置，缓存按平台、账号和额度池分别隔离。
可同时启用 `glm`、`deepseek`、`minimax`，分别配置各自专用 Key。

### DeepSeek、会话用量与生成速度

在用户配置中启用所需分段，例如：

```json
{
  "segments": ["model", "dir", "ctx", "tok", "speed", "deepseek"],
  "lang": "auto",
  "speedSamples": 5
}
```

`glm` 始终查询智谱，`deepseek` 始终查询 DeepSeek。各自优先读取进程环境或
Claude settings.env 中的 `GLM_API_KEY` / `DEEPSEEK_API_KEY`，进程环境优先。
也可复用 Claude 的 `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_API_KEY`：根据对应
`ANTHROPIC_BASE_URL` 的主机名判定服务商（DeepSeek 为 `api.deepseek.com`，
智谱为 `bigmodel.cn` / `z.ai` 及其子域）。服务商不匹配会直接提示，跳过请求。
自定义网关无法识别服务商时，请显式设置对应的专用 Key；仅凭 Key 字符串无法可靠识别服务商。
未设置 base URL 时沿用旧版 GLM Key 读取方式。两个服务商可以同时显示，各用自己的专用 Key。
`--query` 查询配置中启用的服务商（包括 `auto` 识别结果）；只有一项时直接返回该项 JSON，多项时按段名返回对象。

会话用量从 stdin 的 `transcript_path` 和当前会话的 `<sessionId>/subagents/agent-*.jsonl` 日志读取。
主、子日志中重复的 `message.id` 只累计一次，后续 usage 增长只补差额。缺少 message ID 时使用记录 UUID 去重。
总量包含输入、输出、缓存读取与缓存创建，不是当前上下文大小，`/compact` 不清零。
没有读到有效用量时显示 `tok --`。

直连 `api.deepseek.com` 时，`tok` 按每次响应记录的模型、缓存命中输入、未命中输入与输出累计人民币费用。
峰谷价按响应首条可计价记录的北京时间判断，工作日 9:00–12:00、14:00–18:00 为高峰，周末及法定节假日按空闲价。
内置 V4.1 Flash（含旧 Flash 名）与 V4 Pro 的现行费率，以及 2026–2027 年法定节假日。[DeepSeek 官网价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)
费用包含主、子 Agent 日志中可计价的 DeepSeek 用量。超出价格或节假日表覆盖范围的用量会跳过，已估算其中一部分时在费用后标注「部分」。

各日志按字节增量读取，每次刷新每个文件最多扫描 32 MiB，长扫描约每 8 MiB 保存断点，每次扫描结束也保存进度。
日志尚未扫完或暂时无法读取时，总量前标 `~`。未以换行结束的记录等待写完再计入。超过 8 MiB 的单行会跳过。
缓存保存偏移、累计值、响应 ID 哈希及最近 20 个速度样本，不保存消息内容；
写入使用原子替换和进程锁，支持文件截断、替换及损坏缓存后的重建。

速度样本使用“响应首条记录时间 − 此前主会话最大时间戳”估算耗时，
展示最近 `speedSamples` 个有效样本的总输出 token / 总秒数，避免直接平均单次速度。
该时间间隔可能包含网络、工具等待或用户停顿，属于估算吞吐量，不能视为精确的模型解码速度。
没有可靠时间戳或有效输出时显示 `-- tok/s`。单独启用 `speed` 时只扫描主会话日志。

深色背景由 `COLORFGBG` 最后一项识别；256 色能力由 `TERM` / `COLORTERM` 判断。
深色终端分别使用蓝 75、紫 177、红 203；无 256 色时退回亮色 16 色，浅色背景使用原标准色。
未设置 `COLORFGBG` 或背景信息无效时，目录名也使用亮蓝色（支持 256 色时使用蓝 75），提高可读性；其余颜色保留标准色。可在终端环境中显式设置背景（例如深色为 `15;0`）。

`lang: "auto"` 优先读取运行环境中有效的 `LC_ALL`、`LC_MESSAGES`、`LANG`，
没有有效值时使用 Node.js `Intl` 提供的系统默认区域语言。中文区域（包括简体、繁体）使用中文，
其他语言、`C` / `POSIX` 区域或识别失败时使用英文。周额度以及缓存、刷新中、查询失败等状态提示一起切换。
这里跟随的是进程可见的区域语言，不读取 Claude Code 的界面语言设置。
修改系统或终端语言后，请重新打开终端并启动 Claude Code，使新的区域设置传入状态栏进程。

新安装和本次配置迁移默认使用 `auto`。原有的 `"lang": "zh"` 或 `"lang": "en"` 会随旧配置备份；
迁移后仍可在 `~/.claude/glm-statusline.json` 中手动指定语言，后续重复安装保留该设置。
显式指定 `zh` / `en` 时不受系统或终端语言影响。

可以用环境变量 `GLM_STATUSLINE_CONFIG` 指定其他配置文件。字段类型或范围无效时，
该字段使用默认值；`segments` 中的未知项会被忽略，重复项去重，空数组表示不显示任何分段。
`timeoutMs` 必须为正数；缓存时间与上下文窗口必须为非负数。

例如，上下文已用 69% 时，默认显示 `ctx 31%`。在用户配置的顶层设置 `"contextDisplay": "used"` 后，
下次刷新会显示 `ctx 69%`。历史估算也遵循此设置。

`ctx` 优先使用 Claude Code 上报的 `context_window.used_percentage`，仅有 `remaining_percentage` 时将其换算为占用率。
两者都缺失时，由 `current_usage` 的输入与缓存 token 计算，不计输出 token。显式设置 `contextLimit` 时按该窗口重算。
恢复会话时，当前进程尚未收到 API 响应，实时用量可能为 `null`，此时从 transcript 尾部最近的主会话
assistant 用量估算，并以 `~` 标记。最多检查尾部 4 MiB；没有可靠记录或遇到 `/compact` 边界时显示 `ctx --`，
不把未知数据当作 0%。历史记录不代表精确的实时用量，收到新的 API 响应后自动切换回实时值。
字段含义见 [Claude Code 官方文档](https://code.claude.com/docs/en/statusline#context-window-fields)。

### 代理

套餐和余额查询支持 HTTP / HTTPS 代理（CONNECT 隧道），无需额外依赖，兼容 Node.js 18.17。
代理变量可以设置在进程环境或 `~/.claude/settings.json` 的 `env` 中，状态栏与 `--query` 均会读取：

```json
{
  "env": {
    "HTTPS_PROXY": "http://127.0.0.1:7890",
    "NO_PROXY": "localhost,127.0.0.1"
  }
}
```

在已有 `env` 对象中添加这些字段即可。HTTPS 接口优先使用 `HTTPS_PROXY`，未设置时依次使用
`HTTP_PROXY`、`ALL_PROXY`；支持对应小写变量，同一来源中小写优先。进程环境覆盖配置文件中的同名变量。
代理地址支持 `http://`、`https://`，以及 `http://用户名:密码@主机:端口` 的 Basic 认证；
用户名或密码中的特殊字符需要 URL 编码。使用 SOCKS 代理时，请填写代理软件提供的 HTTP 或 mixed 端口。

`NO_PROXY` 为逗号或空白分隔的直连列表：支持精确主机名、IP、`.bigmodel.cn` / `*.bigmodel.cn`
域名及其子域、`主机:端口` 和 `*`（全部直连）。例如设置 `NO_PROXY=.bigmodel.cn` 可让国内接口直连。
仅开启系统代理而未设置上述变量时，脚本不会自动读取系统代理。`timeoutMs` 覆盖代理连接、TLS 握手及响应读取。

修改代码或升级包后，需要重新运行 `--setup` 更新已部署的运行文件。

## 调试

```bash
glm-statusline --help     # 查看命令选项
glm-statusline --version  # 查看版本
glm-statusline --query    # 真实查询一次，打印解析后的额度 JSON（强制绕过缓存）
glm-statusline --demo     # 用假数据预览状态栏样式
echo '{"model":{"display_name":"GLM-4.6"}}' | glm-statusline
```

上述命令适用于 npm 全局安装。仅使用 npx 配置时，可以运行：

```bash
npx --yes @wenxingyu/glm-statusline@latest --demo
```

排错时设 `GLM_STATUSLINE_DEBUG=1` 可看完整报错。

## 测试

```bash
npm test
npm run test:install
npm pack --dry-run
```

测试使用模拟接口和独立临时目录，覆盖缓存隔离、过期兜底、余额开关、异常数据、
配置校验、深层目录分支查找、多进程并发刷新和自动安装，不需要真实 API Key。
代理测试使用本地 HTTP / HTTPS 代理与 TLS 模拟接口，覆盖代理认证、NO_PROXY、
证书域名校验、重定向、各阶段超时，以及安装后的代理配置读取。

GitHub Actions 在 Windows、Ubuntu 和 macOS 上分别使用 Node.js 18.17.0 与 24
运行回归测试和安装测试。安装测试实际执行打包、全局安装、npm exec（npx 的执行机制）、
隔离用户目录下的 `--setup`，并通过系统 Shell 执行生成的状态栏命令。
Unix 还验证符号链接入口与特殊字符路径；macOS 额外验证 Zsh，Windows 验证 CMD 和
Windows PowerShell，检测到 PowerShell 7 或 Git Bash 时也会验证。
查看 [跨平台测试结果](https://github.com/wenxingyu/glm-statusline/actions/workflows/test.yml)。

### 性能检查

源码目录运行 `node scripts/benchmark.mjs`，可离线测量 Node 启动、仅显示模型的完整 CLI 启动、
三家模拟接口并发查询，以及合成会话中的首次扫描、缓存命中、追加单条响应和 `ctx` 历史回退。
脚本使用独立临时目录和模拟 Key，不访问真实账户或网络；耗时受系统、磁盘、Node 版本影响。

状态栏各分段独立执行 I/O，多个服务商并发查询，输出仍按 `segments` 顺序；
`tok` 和 `speed` 共用一次会话扫描。额度缓存达到 TTL 后，如果即将刷新的各项都有 `staleSeconds` 内的旧值，状态栏先显示缓存，再由独立进程刷新。
首次查询、没有可用旧值或 `cacheTtlSeconds` 为 `0` 时仍等待接口，慢接口可能等待到 `timeoutMs`。
`auto` 只选择一家服务商，因此多服务商并发主要改善手动启用多家时的刷新速度。

会话记录按偏移增量扫描。文件未变化时，`tok` 和 `speed` 读取同一份摘要。有新增记录时才加载完整去重表。
长会话追加记录仍有缓存解析和写入成本。`ctx` 仅在缺少实时上下文数据时倒序读取历史，每段最多读取一次，最多追溯 4 MiB。

## 自动发布到 npm

`.github/workflows/publish.yml` 在推送 `v*` tag（例如 `v1.0.6`）时运行。
先执行 Windows、Ubuntu、macOS 的测试和安装验证，全部成功后才发布。
tag 必须与 `package.json` 的版本一致，`package-lock.json` 的版本也必须同步。
正式版本发布到 npm 的 `latest`，预发布版本（如 `v1.1.0-beta.0`）发布到 `next`。
发布前必须在 `CHANGELOG.md` 中添加 `## 版本号 - YYYY-MM-DD` 条目，写明变化和升级提示，
并更新 README 的版本摘要。缺少对应版本的更新说明会阻止发布。
npm 发布成功后，流水线从更新日志中提取该版本说明并创建 GitHub Release；预发布版本标记为 prerelease。

发布使用 [npm Trusted Publishing（OIDC）](https://docs.npmjs.com/trusted-publishers/)，
无需在 GitHub Secrets 中保存 `NPM_TOKEN`。首次启用时，登录 npm，打开
[`@wenxingyu/glm-statusline`](https://www.npmjs.com/package/@wenxingyu/glm-statusline)
的 Settings → Trusted publishing，添加 GitHub Actions：

| 字段 | 值 |
|---|---|
| Organization or user | `wenxingyu` |
| Repository | `glm-statusline` |
| Workflow filename | `publish.yml`（只填文件名） |
| Environment name | 留空（工作流没有使用 GitHub Environment） |
| Allowed actions | 开启 **Allow npm publish**（直接发布权限） |

先提交并推送工作流及待发布的代码，再在干净的工作区运行：

```bash
npm version patch
git push origin main --follow-tags
```

`npm version patch` 会更新两个版本文件、创建版本提交和 `v` 前缀的 tag；
例如从 `1.0.6` 升到 `1.0.7`。也可以使用 `npm version minor` 或 `npm version major`。
已有版本提交时，在 GitHub 创建指向该提交的同名新 tag 也会触发发布，
仅创建本地 tag 尚不会触发；工作流文件必须存在于 tag 指向的提交中。
相同 npm 版本不能重复发布，发布失败时在 GitHub Actions 中查看日志。
如果 npm 已发布成功、仅 GitHub Release 步骤失败，选择 **Re-run failed jobs** 重试发布说明任务即可。

## 接口说明

| 数据 | 接口 | 认证 |
|---|---|---|
| 套餐额度 | `GET {base}/api/monitor/usage/quota/limit` | `Authorization: <key>`（无 Bearer 前缀） |
| 账户余额 | `GET https://bigmodel.cn/api/biz/account/query-customer-account-report` | `Authorization: Bearer <key>` |
| DeepSeek 余额 | `GET https://api.deepseek.com/user/balance` | `Authorization: Bearer <key>` |
| MiniMax Token Plan | `GET https://www.minimaxi.com/v1/token_plan/remains`（国内）或 `https://www.minimax.io/v1/token_plan/remains`（国际） | `Authorization: Bearer <订阅 Key>` |

DeepSeek 接口字段参照[官方余额文档](https://api-docs.deepseek.com/zh-cn/api/get-user-balance/)，
读取各币种的 `total_balance`，不跨币种相加。缓存按服务商和 Key 哈希隔离，并复用同一套代理设置。
会话扫描缓存位于系统临时目录 `glm-statusline-tokens-v1/`，余额缓存位于 `glm-statusline-v2/`。

- `{base}`：国内版 `https://open.bigmodel.cn`，国际版 `https://api.z.ai`
- 接口为智谱未公开文档的内部接口，参考 [cc-switch](https://github.com/farion1231/cc-switch) 与
  [cc-toolkit](https://github.com/5-seasons/cc-toolkit) 的实现；若上游变更字段，改 `glm.mjs` 的
  `parsePlan` / `parseBalance` 即可
- 额度缓存写在系统临时目录的 `glm-statusline-v2/` 下，文件名按平台与 API Key 的
  SHA-256 哈希隔离，不保存明文 Key。旧版 `glm-statusline-cache.json` 不再读取。
- 套餐和余额分别记录最后成功时间；失败重试遵守缓存 TTL，但不会延长旧数据的有效期。
  关闭余额时不查询、不显示余额，国际版也不会尝试余额接口。
- `--query` 绕过 TTL；若另一个进程正在刷新则返回有效缓存或刷新中状态。
  JSON 中 `age` 表示展示数据中最旧一项的年龄（毫秒），无数据时为 `-1`，
  `stale` 表示正在使用旧数据，`fallback` 表示其中有数据因查询失败而沿用旧值，`partialError` 表示部分请求失败。

## 许可证

本项目采用 [MIT License](LICENSE)。
