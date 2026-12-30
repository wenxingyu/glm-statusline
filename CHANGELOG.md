# 更新日志

按版本记录用户可见的变化、适用场景和升级提示。历史条目根据对应 Git 标签与提交补录，日期使用北京时间。
1.0.0、1.0.1 为 Git 标签版本，正式 npm 发布从 1.0.2 开始。

升级并更新 Claude Code 中实际运行的文件：

```bash
npx --yes @wenxingyu/glm-statusline@latest --setup
```

Windows PowerShell 可使用 `npx.cmd`。升级后，当前会话下次刷新状态栏时生效。
从旧版首次升级至 1.0.9 时，会先备份旧状态栏配置，再整体替换为新默认配置。
替换 Claude 状态栏命令前仍会备份原设置。

## 1.1.2 - 2026-12-30

- 新增 `contextDisplay` 选项，默认值为 `"remaining"`，`ctx` 继续显示上下文剩余比例。设为 `"used"` 可查看占用率。例如剩余 31% 时，默认显示 `ctx 31%`，切换后显示 `ctx 69%`。历史估算遵循同一设置，保留 `~` 标记。
- 手动运行 `--setup` 或自动升级后首次刷新状态栏时，会一次性补齐缺失的 `contextDisplay`。修改前备份原配置，已有的值保持不变。
- 颜色阈值保持不变，占用达到 60% 时变黄，达到 85% 时变红。套餐额度仍显示剩余比例。

**升级提示**

无需修改配置。发布到 npm 后，使用默认配置的 1.1.x 用户可等待后台自动升级，也可运行 `npx --yes @wenxingyu/glm-statusline@1.1.2 --setup` 立即升级。

## 1.1.1 - 2026-12-21

- 自动安装补丁成功后，状态栏末尾会以绿色显示实际版本号，例如 `✓ 已更新至 v1.1.1`。每次升级从首次显示起保留 10 分钟，支持中英文。将 `autoUpdate.notify` 设为 `false` 可关闭提示，自动安装仍会继续。
- 使用 `--setup` 升级时，会先备份用户配置，再一次性补齐 `glm-statusline.json` 中缺少的 `autoUpdate` 字段，保留已有设置。
- 安装完成提示已更新，说明当前会话下次刷新状态栏时即可使用新版。

**升级提示**

使用默认配置的 1.1.0 用户可等待后台自动升级。1.0.x 用户、希望立即升级或补齐配置字段的用户可运行 `npx --yes @wenxingyu/glm-statusline@1.1.1 --setup`。

## 1.1.0 - 2026-12-21

- 新增自动更新。默认每 24 小时在后台检查 npm 的 `latest` 版本，多个会话共用检查结果。若最新版是同一主版本和次版本下的补丁，状态栏会静默安装，下次渲染时生效。
- 遇到新的次版本或主版本时，状态栏末尾会提示手动升级。连续 3 次检查或安装失败也会提示。提示支持中英文，每天首次显示后保留 10 分钟。
- 版本检查和安装包下载复用额度查询的代理配置，支持代理认证和 `NO_PROXY`。安装前校验 SHA-512 摘要，在独立目录核对版本并试运行。失败时继续使用当前版本。

**升级提示**

1.0.x 用户需要手动运行一次 `npx --yes @wenxingyu/glm-statusline@1.1.0 --setup`，再开启新的 Claude Code 会话。自动安装补丁需要系统提供 `tar` 命令。

在 `~/.claude/glm-statusline.json` 中将 `autoUpdate.channel` 设为 `"notify"` 可改为仅提醒，将 `autoUpdate.enabled` 设为 `false` 可关闭更新检查。

## 1.0.22 - 2026-12-21

- 修复 Node.js 24 下通过代理查询 HTTPS 接口时偶发的 `socket hang up`。现在会在代理隧道内完成 TLS 握手后再发送请求，避免额度和余额查询意外中断。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.22 --setup` 更新运行文件，再开启新的 Claude Code 会话。使用 HTTP 或 HTTPS 代理的用户可直接升级。

## 1.0.21 - 2026-12-21

- GLM、DeepSeek 和 MiniMax 在额度或余额到期时继续显示上次成功查询的数值，并在后台刷新。仅当查询失败且继续显示旧值时，状态栏才标记「缓存」。
- `--query` 输出新增 `fallback` 字段，表示是否因查询失败而沿用旧值。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.21 --setup` 更新运行文件，再开启新的 Claude Code 会话。

## 1.0.20 - 2026-12-08

- `tok` 的缓存占比保留两位小数，例如 `c99.54%`。当实际占比不足 100% 且四舍五入会进到 100.00% 时，显示 `c>99.99%`。只有缓存占满总用量才显示 `c100.00%`。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.20 --setup` 更新运行文件，再开启新的 Claude Code 会话。已启用 `tok` 的配置会自动使用两位小数。

## 1.0.19 - 2026-12-08

- `tok` 默认以小写 `c` 显示缓存占比，例如 `c94%`。按缓存读取与创建合计占会话总 token 的比例四舍五入到整数。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.19 --setup` 更新运行文件，再开启新的 Claude Code 会话。已启用 `tok` 的配置会自动使用新格式。

## 1.0.18 - 2026-12-01

- `tok` 默认合计当前会话的主、子 Agent 用量。跨日志的重复响应只计一次，DeepSeek 费用估算纳入可计价的子 Agent 用量。
- 缓存读写用量改用单列字符 `C` 标记，例如 `tok 1.8M ↑27k ↓15k C1.76M`，避免闪电图标在不同终端占用不同宽度。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.18 --setup` 更新运行文件，再开启新的 Claude Code 会话。

## 1.0.17 - 2026-12-01

- 恢复 1.0.15 的 `tok` 显示样式。输入、输出和缓存用量之间留有空格，费用用 ` · ` 与明细分隔，例如 `tok 231.0M ↑530.3k ↓556.8k ⚡230.0M · ¥13.1299`。
- 用量缩写恢复一位小数，DeepSeek 会话费用恢复四位小数。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.17 --setup` 更新运行文件，再开启新的 Claude Code 会话。

## 1.0.16 - 2026-12-01

- 收紧 `tok` 段的显示。用 `↑`、`↓`、`⚡` 分隔各项，省略用量缩写末尾的 `.0`，例如 `tok 231M ↑530.3k↓556.8k⚡230M`。
- DeepSeek 会话费用紧跟 token 明细，显示三位小数，例如 `⚡230M·¥13.130`。低于 ¥0.001 的费用显示为 `<¥0.001`。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.16 --setup` 更新运行文件，再开启新的 Claude Code 会话。

## 1.0.15 - 2026-12-01

- DeepSeek 会话费用随 `tok` 分段显示，例如 `⚡11.7M · ¥0.7175`。可将 `deepseek.showCost` 设为 `false` 单独隐藏费用。
- 升级时会备份包含旧版 `cost` 分段的配置并打印路径。迁移保留已有 `tok` 的位置，缺少 `tok` 时沿用旧版 `cost` 的位置。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.15 --setup` 更新运行文件和默认位置的用户配置，再开启新的 Claude Code 会话。

## 1.0.14 - 2026-12-01

- 新增 `cost` 分段。直连 DeepSeek 官方 API 时，按响应模型、缓存用量和北京时间峰谷价估算当前主会话的人民币费用，支持 Flash 和 V4 Pro。
- 恢复会话时继续累计可计价的历史用量。`cost` 与 `tok` 和 `speed` 共用增量扫描及缓存，金额只覆盖部分已识别用量时显示「部分」。
- 新安装默认将 `cost` 放在 `tok` 后面，可在 `segments` 中独立排序或隐藏。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.14 --setup` 更新运行文件，再开启新的 Claude Code 会话。已有配置可在 `segments` 中添加 `"cost"`。

## 1.0.13 - 2026-11-28

- `tok` 和 `speed` 在会话记录未变化时只读取缓存摘要。长扫描减少完整去重表的写入次数，仍可从检查点继续。
- 额度缓存过期但旧值仍可用时，状态栏先显示旧值并后台刷新。同一缓存的并发刷新共用一个进程锁。
- 按需加载服务商和统计模块，并行读取配置及会话输入。缺少实时上下文时，`ctx` 从尾部逐段倒序扫描，每段只读一次。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.13 --setup` 更新运行文件，再开启新的 Claude Code 会话。已有配置会保留，旧的会话缓存会自动补建摘要。

## 1.0.12 - 2026-11-27

- Git worktree 使用分支名前的 `🌳` 图标标识，不再重复显示 worktree 名称；主工作树不显示图标。
- 终端未提供有效背景色信息时，目录名默认使用亮蓝色，提高深色背景下的可读性。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.12 --setup` 更新状态栏运行文件，再开启新的 Claude Code 会话。保留 `git` 分段即可显示 worktree 图标。

## 1.0.11 - 2026-11-26

- Git 分段会显示当前分支和 worktree 名称，例如 `feature/login · login-review`。支持 Claude Code 的 worktree 会话和通过 `git worktree add` 创建的工作树。
- 从 worktree 的子目录打开会话时仍可识别工作树。主工作树中只显示分支名。

**升级提示**

运行 `npx --yes @wenxingyu/glm-statusline@1.0.11 --setup` 更新状态栏运行文件，再开启新的 Claude Code 会话。配置中的 `segments` 包含 `git` 即可显示 worktree。

## 1.0.10 - 2026-11-15

- 修复 Claude Code 通过 `--settings` 切换 DeepSeek 和 GLM 时的查询 Key 冲突。`auto` 按当前会话的接口地址识别服务商和地区，并优先使用该会话的通用 Key。
- 切换服务商或国内外平台时，状态栏会跳过属于其他平台或服务商的全局通用 Key。配置了专用 Key 时，查询优先使用它。

**升级提示**：运行 `npx --yes @wenxingyu/glm-statusline@1.0.10 --setup` 更新状态栏运行文件，再开启新的 Claude Code 会话。每份 `--settings` 配置的 `env` 中应同时填写对应的 `ANTHROPIC_BASE_URL` 和 Key。

## 1.0.9 - 2026-10-16

- 单家服务商默认精简显示档位或余额，多家同时启用时自动加服务商名称；MiniMax 未显示档位及异常提示保留名称，按 `auto` 解析并去重后的服务商数量判断。
- MiniMax 档位名称使用最新官方 M Plan 的 Go / Explore / Build，不区分极速版；额度接口未提供档位时不猜测、不使用旧总额映射。可用 `minimax.level` 手动设置标签，`minimax.showLevel` 控制显示。额度百分比计算不变。
- 修复 MiniMax 国内接口 `minimax.cn` 及其子域未被识别的问题：`auto` 正常显示额度，通用 Claude Key 不再被误判为服务商不匹配，额度仍通过国内查询接口获取。
- 新安装默认启用 `tok` 会话累计用量和 `speed` 估算生成速度，顺序为 `model`、`dir`、`git`、`ctx`、`tok`、`speed`、`auto`。
- 首次升级时完整备份并整体替换旧状态栏配置，自动启用 `tok`、`speed`、`auto`；备份失败时中止替换。
- 迁移仅执行一次，后续重复安装保留用户修改；安装输出备份路径，可复制备份恢复原配置。Claude 的 API Key 等其他设置保留。

**升级提示：** 运行 `--setup` 更新运行文件。本次首次迁移会备份并重置状态栏配置，自动启用 `tok`、`speed`、`auto`；如需恢复自定义配置，可将安装输出的 `glm-statusline.json.backup-*` 备份复制回原路径。MiniMax 档位可在迁移后按订阅设置 `minimax.level` 为 `go`、`explore` 或 `build`；默认仅显示额度，不猜测档位。

## 1.0.8 - 2026-10-16

- 状态栏各分段及 `--query` 的多服务商查询并发执行，保留配置顺序；DeepSeek / MiniMax 共用缓存流程并兼容原缓存格式。新增离线性能测量脚本。
- 新增默认 `auto` 段：按 `ANTHROPIC_BASE_URL` 主机名自动选择 GLM、DeepSeek 或 MiniMax；未识别时隐藏该段且不请求，支持 `--query` 和与手动分段去重。
- 新增可选 `minimax` 段：MiniMax Token Plan 的 5 小时 / 每周剩余额度，支持国内与国际平台、专用 Key、缓存兜底和 `--query`。
- 新增可选 `tok` 段：主会话累计 token，按响应去重、增量读取并保存断点。
- 新增可选 `speed` 段：按 transcript 时间戳估算速度，最近 5 次响应加权平均，支持 `speedSamples`。
- 新增可选 `deepseek` 段：查询官方余额，支持缓存兜底与服务商 Key 错配提示。
- 深色终端的目录、分支与告警色自适应 256 色或亮色 16 色。
- 安装器与 npm 包包含全部新增模块，新安装默认使用 `auto` 分段，已有用户配置保留。

**升级提示：** 重新运行 `--setup` 更新运行文件；已有配置会保留。将用户配置 `segments` 中固定的服务商分段替换为 `auto`，即可按接口地址自动识别；未知网关可保留手动分段并配置专用 Key。按需添加 `tok`、`speed`、`deepseek` 或 `minimax`。

## 1.0.7 - 2026-10-14

### 新增

- 新增 `lang: "auto"`，新安装默认按终端区域设置或系统默认区域语言选择中英文；中文显示「周」，其他语言显示「wk」。
- 缓存、刷新中、查询失败等状态提示随语言一起切换；无法识别区域语言时使用英文。
- 保留 `lang: "zh"` / `"en"` 的手动选择，重新安装不会覆盖已有用户配置。

**升级提示：** 希望自动跟随语言的用户，在更新运行文件后，将 `~/.claude/glm-statusline.json` 中的 `lang` 改为 `"auto"`。
修改系统或终端区域语言后需重新启动终端与 Claude Code。已有的中文或英文设置会继续生效。

## 1.0.6 - 2026-10-14

### 更新内容

- 在 npm 首页的 README 增加最近版本摘要、适用人群及升级指引。
- 补齐 1.0.0 至 1.0.5 的历史更新记录，完整 `CHANGELOG.md` 随 npm 包一起分发。
- 发布前检查对应版本的更新说明，npm 发布成功后自动创建 GitHub Release。
- CI 使用 Node.js 24 运行时的 GitHub Actions，消除 Action 自身的 Node.js 20 弃用警告。

**升级提示：** 本版本更新文档和发布流程，状态栏功能与 1.0.5 相同；已正常使用 1.0.5 的用户可按需升级。
仍使用 1.0.4 或更早版本的 Windows 用户，建议升级并重新运行 `--setup`，应用 1.0.5 的命令修复。

## 1.0.5 - 2026-10-14

### 修复

- 修复 Windows 未安装 Git Bash、Claude Code 通过 PowerShell 执行命令时，状态栏无法启动的问题。
- Windows 安装命令改为使用 `PATH` 中的 `node`，保留脚本路径引号，兼容带空格的用户目录。
- 增加 Windows PowerShell 5.1、PowerShell 7 及打包后状态栏命令的回归验证。

**升级提示：** 遇到“手动运行脚本正常，但 Claude Code 状态栏不显示”的 Windows 用户建议升级。
必须重新运行 `--setup` 更新旧的 `statusLine.command`，并确认启动 Claude Code 的终端中 `node --version` 可用。

## 1.0.4 - 2026-10-12

### 新增与修复

- 额度与余额查询支持 HTTP / HTTPS 代理、Basic 代理认证和 `NO_PROXY` 直连规则。
- 同时读取进程环境与 Claude Code `settings.json` 中的代理配置，状态栏和 `--query` 使用相同规则。
- 增加代理连接、TLS、重定向和超时验证，并在全部跨平台测试通过后通过标签触发 npm 发布。

**升级提示：** 需要经代理访问智谱或 Z.ai 的用户建议升级并重新运行 `--setup`。
请配置 `HTTPS_PROXY` 等变量；仅开启系统代理不会自动生效，SOCKS 用户需使用代理软件提供的 HTTP 或 mixed 端口。

## 1.0.3 - 2026-10-11

### 修复

- 修复恢复 Claude Code 会话时，上下文剩余比例显示不准确的问题，优先使用 Claude Code 上报的实时百分比。
- 实时数据缺失时，从会话记录估算用量并显示 `~`；无法可靠估算时显示 `ctx --`。
- 遇到上下文压缩边界时不复用压缩前的用量，避免将未知数据当作 0%。

**升级提示：** 使用会话恢复、关注上下文剩余比例的用户建议升级并重新运行 `--setup`。
`ctx ~87%` 表示估算值；收到新 API 响应后会切换回实时值。

## 1.0.2 - 2026-10-11

### 发布与安装

- 首次以公开包 `@wenxingyu/glm-statusline` 发布到 npm，可通过 npm / npx 安装，无需 Git 或 GitHub 账号。
- 采用 MIT 许可证，并在安装的运行文件中包含许可证。
- 更新公开 npm 包的安装、升级和镜像源说明。

**升级提示：** 从 Git URL 安装的用户可以改用公开 npm 包，再运行 `--setup` 更新固定安装目录。
请使用完整包名 `@wenxingyu/glm-statusline`。

## 1.0.1 - 2026-10-11

### 修复与验证

- 修复 Windows 8.3 短路径及目录大小写差异导致 CLI 入口无法正确识别的问题。
- 增加 Windows、Linux、macOS 跨平台 CI，验证 npm 安装、带空格路径、标准输入及 Shell 执行。

**升级提示：** 此版本通过 Git 标签提供，未发布到 npm。遇到 Windows 安装后无输出的用户可升级到当前 npm 版本并运行 `--setup`。

## 1.0.0 - 2026-10-11

### 初始版本

- 显示 GLM Coding Plan 的 5 小时与每周剩余额度、重置倒计时及国内按量付费余额。
- 显示模型、目录、Git 分支和上下文剩余比例，支持按需配置分段。
- 按账号和平台隔离缓存，支持失败时限时使用旧数据、多进程刷新协调和请求超时。
- 提供 `--setup` 自动部署与配置备份，以及 `--demo`、`--query`、`--version` 等命令。

**安装提示：** 此版本通过 Git 标签提供，未发布到 npm。新用户请安装当前 npm 版本，要求 Node.js 18.17 或更高版本。
