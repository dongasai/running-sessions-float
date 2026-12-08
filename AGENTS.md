# AGENTS.md

给在这个仓库里干活的 agent 看的：命令、硬约束、改动连带项。面向用户的用法在 [README.md](README.md)，
设计取舍在 [IMPLEMENTATION.md](IMPLEMENTATION.md)。与代码冲突时以代码为准。

**仓库根就是插件包**：`package.json`、`index.js`、`client.js`、`cordis.patch.yml`、`locale/`、`icon.svg`
都在根目录，装哪个 profile 都指到仓库根，没有子目录、没有 monorepo。文档（README / IMPLEMENTATION /
本文件）与 `test/`、`.agents/` 也放在根，靠 `package.json` 的 `files` 白名单挡在包外。

## 变更记录 (Changelog)

| 日期 | 变更 |
|---|---|
| 2026-10-20 | 初始化架构文档体系：补「模块结构」图与「模块索引」，新增模块级 `running-sessions-float/AGENTS.md`（2026-10-25 已并入本文件）与 [.agents/index.json](.agents/index.json)。下方原有命令、硬约束、连带项一字未改。 |
| 2026-10-20 | 发版一致性核对：「改动连带项」的版本行补「未发版期间允许无 tag，README 必须写明」；`.agents/index.json` 改记 `versionSource` 而非版本值，避免多出第 4 处副本。 |
| 2026-10-20 | 版本号纠偏：首版按阶梯定为 `0.1.0`（原 `1.0.1` 与仓库实际阶段不符）；`package.json`、README 版本行、README 预期输出三处同步；tag 当时未创建，README 暂写明「尚未打 git tag」。 |
| 2026-10-20 | 发布 `0.1`：提交并打附注 tag `0.1`（指向首个正式版本），推送 main 与 tag；README 版本段从「尚未打 tag」改为钉版本示例。 |
| 2026-10-20 | README 对齐 `note/readme-spec.md`：补「不提供」清单、装法四条坑（含 tag 钉版本与 git 直装限制）、`--dump-config` 期望输出、扩展点表的 priority / patterns 列与「不占槽位」、排错补到 12 行、验证拆分写明 15 + 6 = 21。 |
| 2026-10-20 | README 安装章节按 `readme-spec` §2.3 重写：Web / git 源（本仓库不可用）/ link 三法 + 让 Agent 装；钉版本改为「克隆 + checkout tag」；装完确认给本机实测的 `--dump-config` 三行输出；四条坑含「清空 bundles 后装配为空」的实测证据；删掉「确认它真的在工作」里重复的装配块，改为指回本章。 |
| 2026-10-20 | 修正上述安装章节：方式二上一版抄漏了 `git+https://` 写法与 `# 或`、`# 钉版本` 三条命令的原有格式；现按 `readme-spec` 原样补齐，并把三条命令的实际结果（依赖名落成 `running-sessions-float#0.1`、版本 `0.0.0`，随后 `cannot resolve profile bundle`）写在命令下方。 |
| 2026-10-20 | 位置修正：坞从 `shell.overlay` 的固定浮层（`left: 10px / bottom: 76px`，会盖住列表）迁到官方 `sidebar.footer.action` 槽位、`order: -10`，成为侧栏底部动作区顶部的一块正常流；56px 窄栏改渲染 36px 计数圆片。同步 `client.js`、smoke（21 → 27 项）、README、IMPLEMENTATION、两份 AGENTS、`.agents/index.json` 与 locale meta。 |
| 2026-10-20 | 共存修正：坞挂载时给 `sidebar.footer.action` 那一行加 `flex-wrap: wrap`（`promoteFooterContainer`，另有等价 `:has()` 规则管首帧），生态里各入口的 `flex: 0 0 100%` 于是各占一行，用量统计 / 会话管理 / 搜索都排在坞下面。坞最高从 `min(46vh, 380px)` 收到 `min(28vh, 200px)`。**`flex-direction: column` 是错的**：列里 100% 按高度算，搜索入口涨成 256×139.95 把别人顶出屏幕（已在无头 Chrome 复现）。同步 `client.js`（368 → 429 行）、smoke（27 → 31 项）、README、IMPLEMENTATION、包内 AGENTS 与 `.agents/index.json`。 |
| 2026-10-21 | 完成未读：把 `useSessionStatus` 的第三个字段 `completionUnread` 纳入坞 —— 在主视图之外跑完的会话不再直接消失，行尾显示灰字「已完成」（与官方 `status.completed` 同词），显示优先级 待处理 > 运行中 > 已完成；坞头状态点在「只剩已完成」时换成静止的 6px 圆点（`rsf-settled`）。同步 `client.js`（429 → 465 行）、smoke（31 → 38 项）、README、IMPLEMENTATION、两份 AGENTS 与 `.agents/index.json`。 |
| 2026-10-21 | 修复点击导航：`uiWorkspace` 早先在 `apply` 时被一次性取值缓存，而它由启动更晚的 `dsh-client-ui-workspace` 提供，缓存到的是 `undefined` —— 于是**所有行点击都静默失效**（用户实测「已完成不能点击跳转」）。改成每次点击现取 + `try/catch`。冒烟补 4 条走 **inject face** 的断言（此前点击断言只测 prop 转发，绕过了插件自己的包装函数），并做过变异验证。`client.js` 465 → 477 行，smoke 38 → 42 项。 |
| 2026-10-23 | 包名改为 `@dongasai/running-sessions-float`（原 `@local/running-sessions-float`），与本机其它自研插件同 scope；版本抬到 `0.2.0`。**四处必须同步**：`package.json` 的 `name`、`cordis.patch.yml` 的 `name`、`client.js` 顶层的 `load({ id })`（smoke 有「client id 与包名一致」断言）、文档。已按「先 remove 旧名 → 再 add 新名」重装本机 profile：依赖名、`dsh.profile.bundles`、`node_modules/@dongasai/running-sessions-float` 软链均换新，`--dump-config` 显示新包名；旧 `node_modules/@local/running-sessions-float` 孤立软链核验目标后删除。旧 tag `0.1` 仍是旧名，README 已注明。 |
| 2026-10-25 | README 顶部加预览截图 [image/1.png](image/1.png)（侧栏底部实拍：坞里一行「运行中」，下面是搜索 / 用量统计 / 会话与工作区 / 设置），同步「结构」树、「相关文件」表与本文件「文件地图」；图是文档资产，不进 `files` 白名单。 |
| 2026-10-25 | **目录结构归位**：删掉多出来的一层 `running-sessions-float/` 子目录，包文件（`package.json` / `index.js` / `client.js` / `cordis.patch.yml` / `locale/` / `icon.svg`）用 `git mv` 移到仓库根，仓库根即安装 target；模块级 AGENTS 内容并入本文件后删除，`.agents/index.json` 从「两个模块」改成单模块。动机：`github:` / `git+` 直装与 `#tag` 钉版本在根目录没有 `package.json` 时全部失败（依赖名落成 `running-sessions-float#0.1 0.0.0`，随后 `cannot resolve profile bundle`）。版本抬到 `0.3.0`、打 tag `0.3`；本机 profile 的 `link:` 改指仓库根。smoke 路径改 `join(here, '..')`，断言数不变（42）。 |
| 2026-10-30 | **修复刷新丢未读**：用户报告坞里一条灰字「已完成」的未读会话，刷新页面后消失。根因在上游：`completionUnread` 是 `dsh-client-ui-session` 里 `UiSession` 的浏览器内存 `Set`，页面重建后只按列表 `running` 填基线，不会把已停下的会话重新标成未读（官方侧栏同一字段，同样丢）。补救放在坞：看到 `completionUnread` 就把会话 id 写进 `localStorage['running-sessions-float:unread']`，刷新后按「已完成」显示；会话进主视图（`retainedBy.mainView > 0`）、重新运行、或从 ready 目录里消失时清除；`completionUnread === false` 在刷新后**不**作为清除信号。**这是提醒缓存，不是第二份真相**：只存 id 数组、不覆盖两个 Hook 的任何事实、不新增 Host 状态。新增 4 个 helper（`unreadStorage` / `readRememberedUnread` / `writeRememberedUnread` / `inMainView` / `sameIds`）、组件里一个 `useState` + 一个 `useEffect`；`client.js` 477 → 601 行。smoke 换成能跑 `useState` / `useEffect` 的最小 hook 运行时（每次 `render()` 是一次页面加载），42 → 53 项，并做两次变异验证（断读取 → 5 项 FAIL；断清除 → 2 项 FAIL）。同步 README、IMPLEMENTATION、本文件。 |
| 2026-11-20 | 发布 `0.4.0`：把 10-30 的刷新未读提醒缓存与 11-20 的子智能体识别一起提交；`package.json` 版本、README 钉版本示例与验证输出三处同步，打附注 tag `0.4`，推送 origin 的 main 与 tag。 |
| 2026-11-20 | **修复「父会话在跑却检测不到」**：用户报 `session-b888c6c6-…`（「梳理进度」）在官方侧栏转圈显示「1 个子智能体运行中」，坞里却没有它。查浏览器内的实时 Hook 快照确认：父会话自身 `running: false` / `completionUnread: false`，活动全部在 `projectionsBySession[父].values.subagentCatalog` 的子会话上（子 id `b7b8b072-…`，`status.running: true`）；官方工作区行用 `runningChildCount` 给父行画转圈点，而坞只看父的 `running` 且把子行按 `origin === 'subagent'` 过滤，于是整条任务消失。照抄官方算法加 `runningChildCount`，父会话有 running 子会话时显示 live 的「子智能体运行中」（新 key `subagent`，zh/en 各 9 个 key）。`client.js` 601 → 644 行；smoke 53 → 59 项（6 条父子回归断言）。同步 README、IMPLEMENTATION、本文件。随 `0.4.0` 发版（与 10-30 那批未提交的提醒缓存改动同批提交）。 |
| 2026-12-01 | **增加 pin 固定会话功能**：坞里每行加 pin 按钮，可把会话固定在坞中；被 pin 的空闲会话仍保留，显示 muted「已固定」，但不伪造 running/pending/done，也不让坞头脉冲。pin 只存在浏览器 `localStorage['running-sessions-float:pinned']`（字符串 id 数组），`list.phase === 'ready'` 后清掉目录里已消失或 blank 的 id。新增 DICTS key `pinned` / `pin` / `unpin`（en/zh 各 12 个 key）。`client.js` 644 → 798 行；smoke 59 → 70 项（62 行为 + 8 契约）。同步 README、IMPLEMENTATION、本文件。 |
| 2026-12-01 | **pin 图标改为两色**：未固定用次级文字色（`--dsw-alias-label-tertiary`），悬停转主文字色，已固定转成功色（`--dsw-alias-state-success-primary`，绿色）；原先激活态用的是 `--dsw-alias-brand-primary`（品牌色，偏蓝）与「绿色」不符。CSS 从 `.rsf-pin[aria-pressed="true"]{color:brand-primary}` 改为绿，并加 `.rsf-pin:hover:not([aria-pressed="true"])` 让绿色不被 hover 覆盖；smoke 加 1 条 pin 两色断言，64 + 8 = 72 项。`client.js` 798 → 800 行。 |
| 2026-12-01 | 替换 README 预览截图为 pin 功能上线后的实拍（坞头「进行中 2」，一行「已完成」一行「运行中」，每行右侧可见 pin 按钮，下面是「用量统计」）；同步 README 图注与「相关文件」表。 |
| 2026-12-02 | **坞头加「显示工作区名字」开关**：用户要求「在进行中旁边加个开关，开启后会话名字改成『工作区』+会话名字」「开启后开关蓝色」。坞头右端（计数右边）加一个 18px 标签按钮，开启后每行标题前多一段 muted 工作区名前缀（`ai 工作区 · 运行中的会话`），关闭时与原来完全一致；行悬停提示同步带上工作区。工作区名来自标准 prop `useWorkspaces` 的 `items[].sessionIds` 归属 + `title`；无归属退回 `summary.cwd` 的 basename（与官方一致）；自动标题 `default-workspace` 换成本地化的 `workspace.defaultName`（取不到用 `DICTS.defaultWorkspace`）。**纯展示**：不动过滤 / 排序 / 状态 / 计数 / 脉冲，空态也保留开关。开关存 `localStorage['running-sessions-float:show-workspace']`（只认字面量 `'1'`）。开启态颜色用 `--dsw-alias-state-business-primary`——`brand-primary` 在这套主题里解析成中性墨色，显不出蓝。新增 DICTS key `workspace` / `showWorkspace` / `hideWorkspace` / `defaultWorkspace`（en/zh 各 16 个 key）。坞头改成「状态点 + 标题 + `margin-left:auto` 的右端容器（计数 + 开关）」，标题成了唯一的伸缩项，坞窄时先省略标题、开关不会被挤出去。`client.js` 800 → 1059 行；smoke 72 → 91 项（83 行为 + 8 契约），并对开关默认值、前缀求值、持久化、空态可见性、蓝色 token 做过变异验证。同步 README、IMPLEMENTATION、本文件、`.agents/index.json`。 |
| 2026-12-02 | **开关改成 16px 滑动开关**：用户要求「16px 的 电源 开关样子」（确认选滑动开关：轨道 + 圆点，开了轨道变蓝）。原来是一个 18px 圆角芯片 + 标签图标，读不出开 / 关；现改成 28×16px 轨道 + 8px 圆点，圆点平移到 3px 起、开启 `translateX(12px)` 滑到右端，轨道开启态 `background` 与 `border-color` 都用 `--dsw-alias-state-business-primary`（整条变蓝），圆点用官方 `--dsw-alias-switch-thumb`（亮色 / 暗色各自跟随）而不是写死白色。按钮不再带子元素（`TagIcon` 与外壳函数一并删除），轨道与圆点全在 CSS，翻转只动 `::after` 的 transform，16px 高不被字形撑开。smoke 去掉「芯片 18px」「关态 `color`」两条旧断言，换成 4 条：16px 轨道尺寸 + 999px 圆角、开启态轨道变蓝（`background` 与 `border-color`，且不含 `brand-primary`）、圆点位移（3px → `translateX(12px)`）、圆点用 switch-thumb token 而非硬编码白；92 项全 PASS，并对位移 / 轨道色 / 高度做了变异验证。`client.js` 1059 → 1056 行；smoke 727 → 741 行。同步 README、IMPLEMENTATION、本文件、`.agents/index.json`。 |
| 2026-12-02 | **再次替换 README 预览截图**：换成「显示工作区名字」开关上线后的侧栏底部实拍（354×179）：坞头「进行中 1」+ 右侧已打开的蓝色滑动开关，下面一行「running-sessions-… · 增加显示工作区名开关 / 运行中」行尾带 pin 按钮，坞上方是工作区行「增加显示工作区名开关 / 4分钟」，下方是「用量统计」。README 图注与「相关文件」表同步；旧图（278×163，坞头「进行中 2」、两行且无开关）是 12-01 pin 版实拍。 |
| 2026-12-02 | **发布 `0.7.0`**：把「开关改成 16px 滑动开关」这批（轨道 + 圆点、开启态整条轨道变蓝、圆点用 `--dsw-alias-switch-thumb`、删除 `TagIcon`）正式发版；`package.json` 版本 `0.6.0` → `0.7.0`，README 的三处 tag 描述（钉版本说明、克隆 + checkout、装法四条坑）与 `--dump-config` 预期输出同步到 `0.7` / `0.7.0`，打附注 tag `0.7`，推送 origin 的 main 与 tag。`0.6` 保留为「18px 圆角芯片样式」那一版。 |
| 2026-12-07 | **坞头加「收起列表」折叠按钮**：用户要求「面板增加折叠功能,可以收起」。坞头最右端（计数与工作区开关之后）加一个 16px 图标按钮，箭头用 `::before` 画（只有上 / 右两条边的 6px 方块旋转 −45°；折叠态转 135°，展开朝上、折叠朝下——保留上 / 左两边会变成 ◀ / ▶，浏览器实测踩过），无 SVG、无子元素。点一下列表整段不渲染（`empty || collapsed ? null : h('ul'...)`），坞只剩坞头一行，`.rsf-dock.rsf-folded { max-height: none }`；状态点 / 计数 / 工作区开关全留，`aria-expanded` 同步。折叠状态存 `localStorage['running-sessions-float:collapsed']`（只写 `'1'`，展开即删），读不到 / 非 `'1'` 一律按展开；空态与 56px 窄栏都不渲染这个按钮。`rows` 的计算完全不变（纯视图）。DICTS 加 `collapse` / `expand`（en / zh 各 18 个 key）。`client.js` 1056 → 1187 行；smoke 92 → 103 项（11 条折叠断言：默认展开 / 折叠后不渲染行但坞头事实都在 / 点击持久化 / 刷新保持 / 展开复原 / 空态无按钮 / 损坏值当展开 / 窄栏无按钮 / CSS 只用 token 且不写 fixed / 箭头保留上·右两边所以朝上·朝下），并对「列表忽略折叠」「初值不读缓存」「不写缓存」「折叠时藏计数」「aria-expanded 写反」做了 5 次变异验证。用户随后反馈「间隔大一点」：坞头右端「计数 / 工作区开关 / 折叠按钮」的 `.rsf-head-end` gap 由 4px 改为 8px（4px 时箭头看着像开关的一部分），浏览器实测三个控件的实际间距均为 8px、坞宽 368px 下标题仍约 253px、无横向溢出；箭头方向另加 1 条断言（92 → 103 项里的「箭头保留上/右两条边」）。同步 README、IMPLEMENTATION、本文件、`.agents/index.json`。 |
| 2026-12-09 | **去掉呼吸灯、减少特效**：用户要求「不要呼吸灯,减少特效」。坞头状态点不再跑 `@keyframes rsf-pulse` 呼吸动画，改为静态：活跃 = 8px 成功绿实心、只剩「已完成」/「已固定」这类非 live 行 = 6px 成功绿、空态 = 6px 灰点；类名仍叫 `rsf-pulse`（历史名，smoke 与文档都引用它），但 DOM 里没有任何动画。同时删掉全部 `transition`：`.rsf-pin` 的悬停变色、`.rsf-wstoggle` 的轨道变色与圆点位移、`.rsf-fold` 的悬停底色与箭头翻转都改成瞬时完成（功能不变，只是不再补间）。`client.js` 1187 → 1188 行；smoke 103 → 104 项，新增 1 条「坞里没有 `@keyframes` / `animation:` / `transition:`」的断言，并做变异验证（把 `animation: rsf-pulse 1.8s ease-in-out infinite` 加回去 → 1 项 FAIL）。同步 README、IMPLEMENTATION、本文件、`.agents/index.json`。 |

## 项目是什么

`@dongasai/running-sessions-float` —— DSH 插件，一个包两半，但 **Host 半边是空的**：

- **Host 半边 [index.js](index.js)**：只有一个空 `apply()`，只给 bundle 一个挂载入口；
  无工具、无路由、无状态、无配置。
- **浏览器半边 [client.js](client.js)**：在 `sidebar.footer.action` 注册一个
  「进行中」坞（侧栏底部动作区顶部，正常流，不浮层），读标准 Hook `useSessions` / `useSessionStatus`，
  筛出 running / 运行中子智能体 / pending / 完成未读（`completionUnread`）的会话，点击走 `uiWorkspace.openSession`。

它不新增数据源、不轮询、不改会话；样式与文案都在 `client.js` 里，无构建、无依赖。落盘只有
`localStorage` 里四份小缓存：`running-sessions-float:unread`（已完成未读提醒，见约束 3/4）、
`running-sessions-float:pinned`（用户钉在坞里的会话 id 列表，见约束 4），以及
`running-sessions-float:show-workspace`（坞头「显示工作区名字」开关的一个 `1`/缺失值，见约束 3），以及
`running-sessions-float:collapsed`（坞头「收起列表」的一个 `1`/缺失值，见约束 3）。

## 命令

| 目的 | 命令 |
|---|---|
| 语法自检（两半） | `node --check index.js && node --check client.js` |
| 冒烟 + 包契约（104 项，先跑这个） | `node test/smoke.mjs` |
| 校验 manifest | `node -e 'const p=require("./package.json");console.log(p.name,p.version,p.dsh)'` |
| 校验 patch | `python3 -c "import yaml;print(yaml.safe_load(open('cordis.patch.yml')))"` |
| 装进 profile（宿主 shell） | `dsh plugin --profile web add "link:$(pwd)"`（在仓库根执行；也可 `dsh plugin --profile web add github:dongasai/running-sessions-float`） |
| 卸载 | `plugin_manager` → `remove_bundle`，target `@dongasai/running-sessions-float`（旧装法用过 `@local/running-sessions-float`，见 README「包名与旧版本」） |
| 看装配结果（宿主 shell） | `dsh --profile web --dump-config \| grep -A2 running-sessions-float` |

⚠️ `--dump-config` 装配前会写 profile 根文件 `cordis.yml`；在 `workspace-write` 沙箱里会 EROFS。
沙箱内用只读替代：`grep -n running-sessions-float ~/.dsh/profiles/web/package.json` 与
`ls -l ~/.dsh/profiles/web/node_modules/@dongasai/`（包名 2026-10-23 从 `@local/` 改成 `@dongasai/`，
与本机其它自研插件同一 scope；旧 `@local/` 链接目录要清掉）。

装的是 `link:`：profile 的 `package.json` 记
`"@dongasai/running-sessions-float": "link:<仓库绝对路径>"`（2026-10-25 之前指到 `<仓库>/running-sessions-float`，
那层子目录已删除，旧链接会指向不存在的路径）。

**改哪一半、怎么生效**：

| 改了什么 | 生效方式 |
|---|---|
| `client.js` | 刷新页面；Web 组合的 `client-hmr` 每 500ms 看 bundle 的 mtime / ctime / size，通常一两秒自动换新 |
| `index.js` | 目前为空；若将来写 Host 逻辑，要**重启 dsh**（loader 是裸 `import()`，重装不换模块） |
| `package.json` 的 `dsh.*` / `cordis.patch.yml` | 重新装配（GUI 安装 / 重装，或重启对应 profile） |

## 模块结构

```mermaid
graph TD
    A["(根) 仓库 == 插件包<br/>安装 target 就是仓库根"] --> D["index.js<br/>Host 半边（空 apply）"]
    A --> E["client.js<br/>浏览器半边"]
    A --> F["package.json + cordis.patch.yml<br/>装配声明"]
    A --> G["locale/*.json<br/>插件页 meta"]
    A --> C["test<br/>无 DOM 冒烟 + 包契约"]
    E --> H["sidebar.footer.action 会话坞"]
```

## 文件索引

| 模块 | 路径 | 职责 | 入口 | 文档 |
|---|---|---|---|---|
| 插件包 | `.`（仓库根） | 可安装单元：Host 空、浏览器半边注册坞 | `index.js` / `client.js` | 本文件「对外接口」「数据模型」 |
| 测试 | `test/` | 组件行为 + manifest / patch / 槽位 / 字典契约（104 项） | `test/smoke.mjs` | 本文件「验证规范」、README「怎么验证」 |

模块只有这两个：仓库根本身就是包，不再有「文档编排层 + 子包」两层。

## 文件地图

```text
client.js        浏览器半边（1188 行）：DICTS / 四份本地缓存 / runningChildCount / workspaceNameOf / promoteFooterContainer / CSS / useTranslator / pendingLabel / PinIcon / RunningSessionsDock / apply
index.js         Host 半边：8 行，空 apply()
cordis.patch.yml insert id=running-sessions-float → @dongasai/running-sessions-float
package.json     dsh.bundle.patch + dsh.client { platform: web, immediately: true, inject: [session UI] }
locale/*.json    只有 meta.title / meta.description（插件页）
image/1.png      README 顶部的预览截图（文档资产，不进 npm files）
test/smoke.mjs   vm + 最小 hook 运行时渲染 + 包契约，104 项
.agents/index.json 扫描状态：模块清单 / 覆盖率 / 缺口 / 续扫入口
README.md        怎么用；IMPLEMENTATION.md 为什么；本文件 给 agent
```

（`README.md` / `IMPLEMENTATION.md` / `AGENTS.md` / `test/` / `.agents/` 不在 `package.json` 的 `files`
白名单里，只进 git，不进 npm 包。）

## 代码风格

- 2 空格缩进、单引号、语句带分号；`client.js` 用 `React.createElement`（`h`），不写 JSX。
- CSS 类前缀 `rsf-`；颜色 / 边框 / 背景只用主题 token；阴影是固定 alpha。
- 中文 JSDoc；注释解释**为什么**（尤其过滤、待处理优先级、为什么不再用固定定位），不解释语法。
- 可见文案进 `DICTS`，不要在属性或子元素里写死中文。

## 硬约束（违反即出 bug，11 条）

1. **`client.js` 顶层只允许 `window.__ModuleLoader__.load({...})` 一个调用**；所有常量、函数放 factory 内。
   宿主把所有 client bundle 源码**拼成一个 classic script、不按包隔离作用域**；两个插件各写一个同名顶层
   `const` 会让整条 combo `SyntaxError`、**一个插件都不注册**，而报错完全不提撞名。`node --check` 单看
   本文件查不出来（这是 `dsh_editor` / `dsh_sidebar_terminal` 都踩过的坑）。
2. **只 `require('react')`**。要用别的客户端包，必须同时写进 `package.json` 的 `dsh.client.inject`，
   否则客户端模块解析不到。
3. **数据只走标准 Hook**：`useSessions` / `useSessionStatus` 都是官方快照。不要轮询 `agent/status`，
   不要新增 Host 路由 / 状态 —— 坞是聚合视图，不是第二份真相。唯一例外是四份浏览器本地小缓存，都只存
   极少量视图状态、不存标题/消息/内容、不搬到 Host、也不覆盖两个 Hook 的事实：
   - `running-sessions-float:unread`：已完成未读提醒。官方 `completionUnread` 只在本页内存，坞把看到过的 id
     记下来，让「已完成」行活过刷新；它永远不产生「运行中」「等待审批」。写入/读取见
     `writeRememberedUnread` / `readRememberedUnread`，清除规则见约束 4。
   - `running-sessions-float:pinned`：用户主动钉住的会话。被 pin 的空闲会话仍显示为 muted「已固定」，但
     `live: false`，不伪造 running/pending/done，不让坞头状态点放大成活跃的 8px。写入/读取见 `writeRememberedPinned` /
     `readRememberedPinned`，清理规则见约束 4。
   - `running-sessions-float:show-workspace`：坞头「显示工作区名字」开关。只写 `'1'` 或删除该键，**只改行标签**
     （工作区名前缀），不改过滤、排序、状态归类，也不产生任何会话事实。读取只认字面量 `'1'`（其它值一律按关），
     见 `readShowWorkspace` / `writeShowWorkspace`。
   - `running-sessions-float:collapsed`：坞头「收起列表」折叠按钮。只写 `'1'` 或删除该键，**只决定列表是否渲染**，
     不改过滤、排序、状态、计数，也不产生任何会话事实。读取只认字面量 `'1'`（其它值一律按展开），
     见 `readCollapsed` / `writeCollapsed`。
4. **过滤与优先级是契约**：`blank` 与 `origin === 'subagent'` 的子行不进坞；保留条件是
   `running || 运行中子智能体 || pendingInteraction || completionUnread || 本地未读提醒 || 本地 pin`（子智能体计数照抄官方
   `runningChildCount`，读 `subagentCatalog` + 状态快照）；有 `pendingInteraction` 的行
   **优先显示待处理**（即使 running 为真），其次是运行中、子智能体运行中，再是「已完成」，最后才是仅被 pin
   的空闲会话（muted「已固定」，`live: false`）；排序只看 `updatedAt` 降序。
   `completionUnread` 只从状态快照读、缺字段按 `false`（列表快照里没有这个事实，不许猜）。本地未读提醒只补
   「刷新后那条事实没了」的缺口，清除条件三选一：会话进主视图（`retainedBy.mainView > 0`，也就是打开它）、
   重新运行、或 `list.phase === 'ready'` 后从目录消失；**刷新后 `completionUnread === false` 不算清除信号**
   （那只是「本页不知道」）。本地 pin 是用户意图：pin 的会话即使空闲也留在坞里，但 pin 不产生 live/pending/done
   事实；`list.phase === 'ready'` 后从目录消失或变成 blank 的 id 要清理。改任何一条同时改 `test/smoke.mjs`、
   README「它怎么判断」与 IMPLEMENTATION「过滤规则」「为什么在本地记完成未读」「为什么 pin 是坞内本地状态」。
5. **slot 契约**：`sidebar.footer.action` 是 list 槽（`scope: root`，owner props 只有 `wide`），id
   `running-sessions-float`、order `-10`（负值才排在官方动作之前）；该槽没有 patterns。注册必须走
   `ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register(...))`，等槽位存在再注册。
   坞**必须是文档流里的块**：不要改回 `position: fixed` / `shell.overlay`，那会重新盖住会话列表。
   同时**必须让底部动作行可换行**（`promoteFooterContainer` 设 `flex-wrap: wrap`，另有等价 `:has()`
   规则）：宿主那一行是**不换行**的 row，生态里各入口都写着 `flex: 0 0 100%`，不换行时第一个就把
   别人挤出可视区 —— 实测踩过两次。**不要改成 `flex-direction: column`**：列里 100% 按高度算，
   搜索入口会涨成整块 140px 再把别人顶出屏幕。
6. **locale 两层**：界面文案只在 `client.js` 的 `DICTS`（zh / en 键必须完全一致，每个 `t('key')`
   两本都要有）；`locale/*.json` 只放插件页 `meta`。`test/smoke.mjs` 会双向查这两条。
7. **可选服务不许在 `apply` 时缓存**：`uiWorkspace` 由 `@deepseek-ai/dsh-client-ui-workspace` 提供，
   那个包 inject 了十余个包、在启动顺序里很晚才 `provide`，所以本插件 `apply` 时 `ctx.get('uiWorkspace')`
   通常是 `undefined`。必须在**点击时现取**（并用 `try/catch` 包住，provider 卸载后 `ctx.get` 会抛）。
   踩过：缓存写法让所有行静默点不动，而数据/配色/计数全正常，冒烟全绿 —— 因为探针把 `openSession`
   当 prop 直接传给组件，绕过了插件自己的 inject face。改这块必须同时跑走注入面的断言（smoke 里有 4 条）。
8. **Host 半边保持空**：不要为了「方便」加工具 / 路由 / 状态。那会把纯客户端插件变成 Host 插件，
   生效条件、权限、验证与文档全要重写。
9. **样式只用主题 token**（`--dsw-alias-*`），不写死品牌色；坞在正常流里，已经没有硬编码的坐标与阴影。
   不 import 官方 client 包（如 primitives），控件按宿主样式手写。
10. **无构建、无依赖、无 JSX**：`client.js` 是手写 ESM bundle，用 `React.createElement`（`h`）。
11. **安装 target 就是仓库根**（`link:<仓库绝对路径>` / `github:dongasai/running-sessions-float`）；
    不要再往根下加一层同名子目录 —— 根没有 `package.json` 时 pnpm 会把仓库当空壳，`dsh plugin add`
    随后报 `cannot resolve profile bundle`（2026-10-20 实测，2026-10-25 已把结构改回来）。不要手写
    profile 的 `package.json` / patch 文件；装 / 卸只走插件页或 `plugin_manager`。

## 已知设计（不是 bug）

- 坞挂在侧栏底部动作区（`order: -10`），挂载时用 `closest('[data-slot="sidebar.footer.action"]')`
  找到锚点、给其父元素加 `flex-wrap: wrap`（另有等价 `:has()` 规则管首帧），每个入口各占一行、
  官方入口排在坞下面；宿主改锚点时要
  跟着改，取舍见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。坞最高 `min(28vh, 200px)` —— 底部还有官方
  入口与设置行，侧栏自己没有滚动条，坞太高会把它们顶出视口。
- 56px 窄栏只剩 36px 计数圆片：看不到标题、也点不开行 —— 侧栏展开才看列表。
- 空白会话与 subagent 子会话行不显示 —— 过滤是刻意的；但父会话在有子智能体在跑时显示「子智能体运行中」，一个任务仍只占一行。
- 未知 `pendingInteraction.kind` 落到「等待回答」—— 归类兜底，不是漏了某个分支。
- 「已完成」只覆盖**主视图之外**的结束（官方在会话是主视图时清 `completionUnread`），而且只能靠打开会话清除 ——
  坞不做「全部已读」按钮，那要 Host 或官方接口，越过只读边界。只剩「已完成」/「已固定」这类非 live 行时坞头圆点静止（`rsf-settled`），
  不再放大假装有任务在跑。
- 「已完成」提醒活过刷新靠坞自己的 `localStorage` 缓存：官方 `completionUnread` 是浏览器内存里的 `Set`，
  页面重建即丢（官方侧栏同样丢），所以缓存是补救而不是第二份真相。代价：按浏览器存、不跟账号同步；
  在别的页签打开过该会话，本页那行不会自动消失。取舍见 IMPLEMENTATION「为什么在本地记完成未读」。
- pin 是**坞内本地状态**，不是 DSH 全局 pin：只存在浏览器 `localStorage['running-sessions-float:pinned']`，只存会话 id。被 pin 的空闲会话显示 muted「已固定」、`live: false`，不会让坞头状态点变大；会话重新 running/pending/done 时按真实状态显示，pin 只表示「空闲时也留着」。`list.phase === 'ready'` 后会清理目录里不存在或 blank 的 id。代价：不跨浏览器/设备同步，不影响官方侧栏。取舍见 IMPLEMENTATION「为什么 pin 是坞内本地状态」。
- 点击导航依赖**运行时才存在的** `uiWorkspace`：它在 `apply` 时通常还没挂，所以每次都现取；服务真缺席时点击是
  no-op（不报错）。取舍见 IMPLEMENTATION「服务注入的时机」。
- 空态仍留一行无边框细字 —— 保留固定座位，避免整块消失。
- 坞头有两个视图开关：一个是 28×16px 的滑动开关「显示工作区名字」（轨道 + 圆点，开启态轨道变蓝，只改行标签、不动过滤与排序），存 `localStorage['running-sessions-float:show-workspace']`；另一个是最右端的 16px 折叠按钮「收起列表」（折叠时列表整段不渲染，坞只剩坞头一行，状态点 / 计数 / 开关都留），存 `localStorage['running-sessions-float:collapsed']`。除此之外没有设置项 / 快捷键 / 位置开关 / 自动折叠阈值。

## 入口与启动

| 文件 | 作用 |
|---|---|
| `package.json` | `exports["."] = ./index.js`、`exports["./client"] = ./client.js`；`dsh.bundle.patch` 指 patch，`dsh.client` 声明 web + 启动即加载 + 依赖 session UI 包 |
| `cordis.patch.yml` | `insert` 一行：id `running-sessions-float` → `@dongasai/running-sessions-float` |
| `index.js` | Host 半边，导出空 `apply()`（8 行），只给 bundle 一个挂载入口 |
| `client.js` | 浏览器半边（1188 行）：`DICTS` / 四份本地缓存 / `runningChildCount` / `workspaceNameOf` / `promoteFooterContainer` / `CSS` / `useTranslator` / `pendingLabel` / `PinIcon` / `RunningSessionsDock` / `apply` |

加载路径：`dsh.client.immediately: true` → 启动即加载，不等面板打开；`inject` 里的
`@deepseek-ai/dsh-client-ui-session` 先激活，`useSessions` / `useSessionStatus` 才在渲染前就位。

## 对外接口

| 面 | 契约 |
|---|---|
| slot | `sidebar.footer.action`（list 槽，`scope: root`，owner props 只有 `wide`，无 patterns），id `running-sessions-float`，`order: -10`（负值排在官方动作默认 0 之前）；注册走 `ctx.slots.inject(...)` 等槽存在。挂载时给该行加 `flex-wrap: wrap`（`promoteFooterContainer`），每个入口各占一行、官方入口排在坞下面 |
| locale | 命名空间 `local.runningSessions`；en / zh 各 18 个 key（`title` `running` `workspace` `showWorkspace` `hideWorkspace` `defaultWorkspace` `subagent` `approval` `plan` `answer` `done` `pinned` `pin` `unpin` `empty` `openHint` `collapse` `expand`） |
| inject face | 组件拿到 `{ locale, openSession }`；`openSession` **每次点击现取** `ctx.get('uiWorkspace')`（`try/catch` 包住）再判 `openSession` 是否存在 —— 不许在 `apply` 时缓存，见约束 7 |
| 数据入 | slot 标准 props：`useSessions(select)` / `useSessionStatus(select)` / `useWorkspaces(select)`（第三个只在开关打开时用于行前缀；缺失时用恒空快照替身） |
| 副作用出 | 仅 `uiWorkspace.openSession(sessionId)`（点击行） |
| 降级 | 无 `locale` → 内置 `DICTS.zh`；取不到 `uiWorkspace` → 点击 no-op（不抛）；状态缺该 id → 回落 `summary.running`；无 `useWorkspaces` 或快照为空 → 行没有工作区前缀、开关仍可用；`wide === false` → 36px 计数圆片；折叠值损坏 / `localStorage` 不可用 → 按展开 |

`locale/*.json` 只承载插件页 `meta.title` / `meta.description`，不是坞内文案。

## 关键依赖与配置

- 运行期唯一 `require('react')`（classic bundle，宿主把各 client bundle 拼成一个脚本，**顶层只允许
  一个 `window.__ModuleLoader__.load`**）。
- 无 `dependencies` / `devDependencies`；`private: true`，未发布 registry。
- 样式只用主题 token（`--dsw-alias-*`）；坞在正常流里，没有坐标 / 阴影硬编码。
- 唯一的宿主布局介入（两处同一动作）：坞挂载时的 ref 回调 `promoteFooterContainer` 用
  `closest('[data-slot="sidebar.footer.action"]')` 找到锚点、给其父元素置 `flex-wrap: wrap`，
  卸载时还原；另有一条等价
  `div:has(> [data-slot="sidebar.footer.action"] > .rsf-dock)` 规则管首帧、免闪烁。锚点由渲染器的
  `SlotOutlet` 提供。**不给那一行加 `flex-wrap` 就会把 `用量统计` / `会话管理` 挤出可视区；改成 `column` 更糟**
  （列里 `flex:0 0 100%` 按高度算，`dsh-search-index` 的入口会涨成 256×139.95 把别人顶出屏幕）。
- 坞最高 `min(28vh, 200px)`：底部动作区还有官方入口与设置行，侧栏自己没有滚动条。
- `files` 白名单只含运行文件（`index.js` `client.js` `cordis.patch.yml` `locale/*.json` `icon.svg`），
  文档、`test/`、`.agents/` 都不进包。

## 数据模型

| 来源 | 字段 | 用途 |
|---|---|---|
| `useSessions` | `ids[]`、`byId[id] = { displayTitle, updatedAt, running, blank, origin, retainedBy }`、`projectionsBySession[父].values.subagentCatalog` | 候选集、标题、排序键、过滤、运行中子智能体计数 |
| `useSessionStatus` | `Map<id, { running, pendingInteraction: { kind }, completionUnread }>` | 实时运行态、待办归类、「已完成」提醒（**只在当前页有效**，页面重建即丢） |
| `localStorage` | 键 `running-sessions-float:unread`，值 `string[]`（会话 id，无其它内容） | 提醒缓存：刷新后补回「已完成」行；清除规则见规则 5 |
| `localStorage` | 键 `running-sessions-float:pinned`，值 `string[]`（会话 id，无其它内容） | 坞内 pin：被 pin 的空闲会话仍显示为 muted「已固定」；`ready` 后清理消失/blank 的 id |
| `localStorage` | 键 `running-sessions-float:show-workspace`，值 `'1'` 或不存在 | 坞头开关的视图偏好：只决定行标签是否带工作区前缀 |
| `localStorage` | 键 `running-sessions-float:collapsed`，值 `'1'` 或不存在 | 坞头折叠按钮的视图偏好：只决定列表是否渲染（折叠时 `rows` 照旧算） |
| `useWorkspaces` | `items[].{ title, sessionIds }` | 工作区名来源：`sessionIds` 命中该会话即归属它、`title` 即标签；无归属时退回 `summary.cwd` 的 basename；`default-workspace` 这个自动标题显示成本地化的默认名（`workspace.defaultName`，取不到时用 `DICTS.defaultWorkspace`） |
| 派生 `rows` | `{ id, title, workspace, updatedAt, live, pinned, state: { text, tone } }` | 按 `updatedAt` 降序；`tone` 为 `live` / `warn` / `done` / `muted`；`live` 表示「还在跑或在等你」，仅 pin 的空闲行 `live: false`；`workspace` 是开关打开时的前缀（空串 = 不加） |

规则要点（改任一条要同步 smoke / README / IMPLEMENTATION）：

1. `blank === true` 与 `origin === 'subagent'` 的子行不进坞；
2. 保留条件是 `running || 运行中子智能体 || pendingInteraction || completionUnread || 本地未读提醒 || 本地 pin`；子智能体计数照抄官方 `runningChildCount`：`subagentCatalog` 里子 id 的状态 `running` 优先、缺字段退回 `byId[子id].running`；
3. 显示优先级 待处理 > 运行中 > 子智能体运行中 > 已完成 > 已固定：有 `pendingInteraction` 时**优先显示待处理**，即使 `running` 为真；父会话自己停下但子智能体在跑时显示「子智能体运行中」（`tone: 'live'`）；只有停下且 `completionUnread`/本地未读提醒命中时显示「已完成」（`tone: 'done'`）；仅被 pin 的空闲会话显示「已固定」（`tone: 'muted'`, `live: false`），pin 不伪造 live/pending/done。
4. `kind` 做小写包含匹配：含 `plan` → 计划待审，含 `approval` / `permission` → 等待审批，其余 → 等待回答；
5. `completionUnread` 只从状态快照读，缺字段按 `false`（列表快照里没有这个事实）；`retainedBy` 只用来判「是不是主视图」（决定提醒要不要清），不参与别的判断。本地未读提醒写入 = 状态快照 `completionUnread === true`；清除 = 主视图 / 重新运行 / ready 后从目录消失；刷新后 `completionUnread === false` 不算清除信号。
6. 本地 pin 是用户意图，不是会话事实：存 `running-sessions-float:pinned`（id 数组）；点 pin 按钮切换并持久化；`list.phase === 'ready'` 后清理目录里不存在或 blank 的 id；localStorage 不可用时退化为当前页有效。
7. 坞头状态点看 `rows.some(row => row.live)`：有活跃行是 8px 成功绿实心（**没有任何动画**），只剩「已完成」/「已固定」这类非 live 行时用 `rsf-settled`（6px 成功绿）。
8. 「收起列表」是**纯视图**开关：折叠时 `rows` 的 id / 顺序 / 状态 / 计数仍然照旧算，只是列表不渲染；展开后必须逐行一致。它存 `localStorage` 的 `'1'`，读不到 / 非 `'1'` 一律按展开（缓存坏了不能把行藏起来）；空态与 `wide === false` 时都不渲染折叠按钮。
9. 「显示工作区名字」是**纯展示**开关：`workspace` 只在 `showWorkspace === true` 时由 `workspaceNameOf(useWorkspaces 快照, summary, defaultWorkspaceName)` 求得，没有工作区信息就留空串（不写「未知」）；开关打开前后 `rows` 的 id / 顺序 / 状态 / 计数必须完全一致。它存在 `localStorage` 的 `'1'`，读不到就是关。

## 验证规范

改完至少跑：

```bash
node --check client.js
node --check index.js
node test/smoke.mjs   # 104 项，必须 ALL PASS
```

`test/smoke.mjs` 用 `vm` 加载本包的 `client.js`、最小 hook 运行时（`useState` / `useEffect` / `useMemo` / `useCallback`；每次 `render()` 是一次页面加载）渲染，96 项行为断言 + 8 项包契约 = 104 项：

- 行为：过滤 / 排序 / 状态（运行中、子智能体运行中、等待审批、计划待审、等待回答、已完成、已固定）/ 父子会话回归 / 计数 / 点击转发（含「已完成」行）/ **inject face 的 `openSession` 真能跳转、apply 时不缓存服务、晚到的 `uiWorkspace` 仍可用、缺失时不抛** / 坞头状态点（活跃 8px / 只剩非 live 时 6px / 空态灰点 / 全表无 keyframes·animation·transition）/ 空态 / locale 回落 / 无 openSession / en 字典注册 / 窄栏圆片与计数与静止点 / CSS 无 `position: fixed` / 「已完成」配色只用主题 token / pin 两色（未固定灰、已固定绿、按下不是 brand-primary） / 挂载时给底部动作行加 `flex-wrap: wrap`（锚点是该行唯一子元素时也生效）、卸载时还原 / **提醒缓存**（写入 / 刷新后仍显示 / 主视图或重跑或目录消失时清除 / pending 目录不误删 / 损坏缓存退化）/ **pin**（空闲 pin 保留为 muted「已固定」且不让状态点变大、pin 按钮 aria-pressed/label、pin 活跃会话保持 live 状态、toggle pin/unpin 持久化、点击行仍打开会话、刷新后保留、ready 后清理消失/blank 的 pin、损坏 pin 缓存退化、窄栏计数包含 pinned 空闲会话）/ **折叠**（按钮在坞头最右、默认展开且 `aria-expanded` 正确、折叠后不渲染行但保留状态点 / 计数 / 工作区开关、点击写入 `localStorage`、刷新后保持、展开后行集合与顺序复原、空态与窄栏都没有折叠按钮、损坏值当展开、CSS 只用主题 token 且不写 `position: fixed`、箭头保留上/右两边所以展开朝上折叠朝下、全表无 `@keyframes` / `animation:` / `transition:`）。
- 包契约：client id 与包名一致、注册在 `sidebar.footer.action`、`order < 0`、patch 行指向本包、`files` 含运行文件、zh/en 键集合相同、每个 `t()` 键两本都有、只 require react。

命令行证明不了的部分（位置、遮挡、主题、悬停、语言切换、pin 按钮悬停显隐）照 README 的浏览器打勾清单人工核；
**不要声称跑过浏览器清单**，除非真的在页面里看过。

## 常见问题 (FAQ)

- **装不上，报 `not-bundle` / 找不到 manifest**：target 没指到仓库根（常见是历史上的子目录写法 `.../running-sessions-float/running-sessions-float`），改指仓库根。
- **装完没变化**：只装没启用；或 `application: restart-required` 需重启 Harness。
- **改 `client.js` 页面没变**：装的是副本（git / tarball），或部署没挂 `client-hmr`。
- **坞一直「暂无进行中」**：确实没有 running / pending / 完成未读的会话，或它们都是 blank / subagent（被刻意过滤）。
- **官方侧栏转圈（「N 个子智能体运行中」），坞里却没有那行**：旧 bundle 只看父会话自己的 `running`，没读 `subagentCatalog`；刷新让新 client 生效即可（2026-11-20 修复）。
- **会话跑完了坞里却没有「已完成」**：它当时是主视图（官方在 `reconcileStatus` 里会清 `completionUnread`），或已归档 / 被删 —— 属预期。
- **刷新页面后「已完成」行没了**：2026-10-30 之前的版本没有本地提醒缓存，而官方 `completionUnread` 本来就只在内存里 —— 升级到含提醒缓存的版本；隐私模式 / 禁 localStorage 时提醒只在当前页有效。
- **「已完成」行清了又出现 / 清不掉**：提醒缓存的清除只认「进主视图 / 重新运行 / ready 后从目录消失」。打开一次（`retainedBy.mainView > 0`）即清；仍清不掉就查 `localStorage['running-sessions-float:unread']` 里是不是残留了该 id，手动删掉后刷新。
- **点行没反应**：部署里没有 `uiWorkspace`，属降级行为。
- **所有行都点不动但坞显示正常**：旧版在 `apply` 时缓存了 `uiWorkspace`（它由启动更晚的 `dsh-client-ui-workspace` 补挂，缓存到的是 `undefined`）。现已改为点击时现取；若还复现，检查本包是否被更新的版本覆盖。
- **坞和官方底部动作挤在同一行**：`promoteFooterContainer` 没找到锚点（宿主改了 `data-slot` 名）或 `closest` 不可用，坞退化成 row 里的一个 flex 项 —— 数据不受影响，改选择器即可。
- **坞盖住会话列表**：说明被改回了 `position: fixed` / `shell.overlay`，这违反约束 5。
- **加一个可见文案就红**：smoke 双向校验 zh/en 键与每个 `t()` 键，先补齐 `DICTS` 两本。
- **「已完成」行点了不消失**：点击只切视图，官方要把该会话变成主视图才清标记，可能滞后一拍；别在坞里自己造「已读」状态。
- **pin 的会话刷新后还在，但换浏览器没了**：pin 存在 `localStorage['running-sessions-float:pinned']`，只在当前浏览器有效；这是坞内本地意图，不是 DSH 全局 pin。
- **pin 的会话消失了**：`list.phase === 'ready'` 后会清理目录里不存在或 blank 的 pin id；也可能是 localStorage 被清或不可用。
- **开了「显示工作区名字」但行上没前缀**：那个会话不在任何工作区、且 `cwd` 也取不到，所以刻意不写假名字；或所在组合没发布 `useWorkspaces` 标准 prop（开关照常可点，只是没有名字可显示）。
- **开关开了看起来不像蓝色**：确认用的是 `--dsw-alias-state-business-primary`；`--dsw-alias-brand-primary` 在这套主题里解析成中性墨色，换成它就会变成灰黑。
- **要改 `openSession` 的取服务方式**：必须同时跑 smoke 里走 inject face 的 4 条断言；只测 `openSession` 作为 prop 的转发是测不到缓存 bug 的（曾被 38 项全绿瞒过去）。
- **不要为了「方便」加 Host 逻辑**：那会改变生效条件、权限与验证方式，等于换一类插件。

## 提交

中文 `类型(范围): 说明`，与同目录其它插件仓库一致：`功能(...)` / `修复(...)` / `重构(...)` /
`文档(...)` / `测试(...)` / `发布(...)`。提交后推送到 origin。

## 改动连带项

| 动了什么 | 必须同时改 |
|---|---|
| `client.js` 的过滤 / 排序 / 文案 / 状态归类 | `test/smoke.mjs` 断言、README「功能列表」「它怎么判断」「排错」、IMPLEMENTATION 对应节 |
| slot id / order / 注册方式 | README「扩展点占用表」「界面长什么样」、IMPLEMENTATION「注册时序」「为什么注册 sidebar.footer.action」、本文件约束 5 |
| 新增 / 删除可见文案 | `DICTS` 的 zh 与 en 两份（键数必须相等）、README 功能表（如有新状态） |
| 行数 / 版本 | README「结构」表与「怎么验证」输出、`package.json`；发版三处一起动（version、tag、README 版本行）。未发版期间允许无 tag，但 README 必须写明「尚未打 git tag」 |
| `package.json` 的 `dsh.client` / `dsh.bundle` | README「生效条件」「结构」、本文件命令与生效表 |
| 新增依赖 / import | 本文件约束 2、`package.json` 的 `dsh.client.inject`、smoke 的「只 require react」断言（如放开） |
| 目录结构 / 安装 target | README「快速开始」与「结构」、本文件开头与约束 11、`.agents/index.json` 的模块路径、`test/smoke.mjs` 的相对路径；改完用 `npm pack --dry-run` 确认根目录能打出包 |
