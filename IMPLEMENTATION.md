# 实现说明

本文件只写**为什么**。怎么装、怎么用、怎么排错、已知边界都在 [README.md](README.md)，
给 agent 的命令与约束在 [AGENTS.md](AGENTS.md)。

## 数据流

```text
Session Controller（官方，事件驱动）
  ├─ useSessions ──────→ 会话目录：ids / byId(displayTitle, updatedAt, running, blank, origin, retainedBy)
  │                       + projectionsBySession[父].values.subagentCatalog（子会话 id 列表）
  ├─ useSessionStatus ─→ 运行状态：Map<id, { running, pendingInteraction, completionUnread }>
  └─ useWorkspaces ────→ 工作区成员表：items[].{ title, sessionIds }（只给行标签用，开关关时不读）
                                   │
                                   ▼
                     rows = 过滤(blank / subagent 行) → 保留(running / 子智能体 / pending / 完成未读 / 本地未读提醒 / 本地 pin)
                                   │              → 按 updatedAt 降序
                                   │              → workspace 前缀（仅开关打开时求值，纯展示）
                                   ▼
                     .rsf-dock（sidebar.footer.action 里的正常流元素）
                                   │ 点击行 / 点 pin / 点坞头工作区开关 / 点坞头折叠按钮
                                   ▼
                     uiWorkspace.openSession(id) / togglePin(id) / toggleShowWorkspace() / toggleCollapsed()

localStorage「running-sessions-float:unread」
  ← 写入：状态快照报告 completionUnread
  → 读出：刷新后补上那行「已完成」（清除条件见「为什么在本地记完成未读」）

localStorage「running-sessions-float:pinned」
  ← 写入：用户点 pin/unpin
  → 读出：刷新后保留被 pin 的空闲会话（清理见「为什么 pin 是坞内本地状态」）

localStorage「running-sessions-float:show-workspace」
  ← 写入：用户点坞头开关（开 = '1'，关 = 删除该键）
  → 读出：决定行标签是否带工作区前缀（见「为什么显示工作区名字是坞内开关」）

localStorage「running-sessions-float:collapsed」
  ← 写入：用户点坞头折叠按钮（收起 = '1'，展开 = 删除该键）
  → 读出：决定列表是否渲染（见「为什么折叠是坞内视图状态」）
```

坞里没有第三份运行时事实源：running/pending/completionUnread 仍只来自两个官方 Hook。四份 localStorage 缓存是例外，但都只是本地提醒 / 意图 / 视图偏好：`unread` 补上刷新后丢失的完成未读提醒，`pinned` 记录用户想留在坞里的会话，`show-workspace` 只记一个「行标签要不要带工作区前缀」的开关值，`collapsed` 只记一个「列表要不要渲染」的折叠值；它们不伪造 running/pending/done，也不写回 Host。

## 为什么不要 Host 半边

插件不落盘、不暴露路由、没有配置项，Host 侧没有任何状态可管。`index.js` 保留一个空 `apply()`，只是为了让 bundle 有一个可挂载的入口：

```js
export function apply() {}
```

这样一来，插件的全部行为都在 `client.js`，也不存在「Host 改了要重启 Harness」的生效问题。真要加设置项或 Host 统计，才需要把状态搬到 Host，并重新考虑持久化与权限。

## 为什么注册 `sidebar.footer.action`

坞要的是「在侧栏里占一块、不盖住会话列表」。宿主能给的稳定席位只有侧栏底部这一排动作：

- `sidebar` 是 single 槽（整列），`sidebar.workspaces` 是列表里的 single 槽 —— 塞进会话列表会跟着列表一起滚，还会被工作区分组折叠带走。
- `shell.overlay` 是铺满整个 frame 的浮层：位置只能靠 `position: fixed` 写死，于是它会盖住列表，也不随侧栏宽度 / 折叠变化（旧实现就是这样）。
- `sidebar.footer.action` 是官方给「设置旁边的底部动作」留的 list 槽，scope `root`、没有 patterns；插进去就是侧栏底部的真实布局，容器在 `footArea > footerActions`。

代价有两块：坞只能待在侧栏最底部（这正是需求 —— 不遮挡），以及 56px 窄栏放不下列表。后者用 `wide: false` 的 36px 计数圆片兜住：折叠时收起的是列表，不是「有东西在跑」这个事实。

槽位的内容锚点是 `display: contents` 的 `<div data-slot="sidebar.footer.action">`，它的子节点直接成为 `footerActions` 的 flex 项。宿主把这一行做成 `flex-direction: row`，一个占满宽度的坞会把同行的 `用量统计` / `会话管理` 挤出可视区（实测就是整排只剩坞）。

所以坞必须先让那一行**能换行**，而且不能只靠 CSS：`div:has(> [data-slot="sidebar.footer.action"] > .rsf-dock)` 只能管首帧、且依赖客户端支持 `:has()`；坞挂载时还会用一个 ref 回调（`promoteFooterContainer`）从自己的节点 `closest('[data-slot="sidebar.footer.action"]')` 找到锚点，把 `anchor.parentElement` 的 `flex-wrap` 置为 `wrap`、`align-items` 置为 `stretch`，卸载时还原成空串。两条路径做的是同一件事，所以谁先到都不冲突。

为什么是 wrap 而不是 column：这条生态里的底部入口（`dsh-all-usage` 的 `.uh-side-entry`、`dsh-session-manager`、`dsh-search-index` 的 `.dsws_root{flex:0 0 100%}`）都用「100% 弹性基准」表达「我要占满一整行」。行里 wrap 时 100% 是宽度，各占一行；换成 column 后 100% 变成高度 —— 实测搜索入口当场涨成 256×139.95，把坞和其它入口一起顶出视口。

选 `data-slot` 锚点而不是宿主那个 hash 过的类名，是因为渲染器把锚点当作可寻址面（`SlotOutlet`），hash 类名会随构建变；代价写进了 README 的「已知边界」。

## 尺寸从哪来

| 常量 | 值 | 依据 |
|---|---|---|
| 宽度 | `width: 100%` | 等宽于侧栏内容的可用宽度（侧栏本身有 12px 内边距），不再算 252 / 264 |
| 最高 | `min(28vh, 200px)` | 行多时在坞内滚动。底部动作区里还有官方入口与设置行，而侧栏自己**没有滚动条** —— 坞一旦超过这个高度，就会把它们顶到视口外面 |
| 空态 | `padding: 2px 6px` + 11px 文字 | 收成一行细字、无边框，占位成本最小 |
| 窄栏圆片 | `36px × 36px` | 与同槽位官方 Cordis 动作的 36px 对齐 |
| 顺序 | `order: -10` | 官方底部动作都用默认 0；负值让坞排到槽位内容区顶部，官方入口在它下面 |

这些值都在 `client.js` 的 `CSS` 常量里（第 284–500 行），没有读任何布局变量。官方改侧栏内边距 / 底部结构时，这里要跟着看。

## 过滤规则

```js
if (!summary || summary.blank === true || summary.origin === 'subagent') continue;
```

- **空白会话**：`blank` 是「新建但还没发消息」的占位会话，没有「进行中」的意义；放进来会让每次新建都多一行没内容的条目。
- **subagent 会话行**：`origin === 'subagent'` 的子会话的标题是子代理自己的标签。把它们列出来，一个任务会在坞里裂成多行，反而看不出「主会话在跑」。想看子代理进度，进主会话看。子会话的活动并不因此丢掉 —— 父会话那边会多一行「子智能体运行中」（见下一段）。

保留条件是 `running`、`pending`、`completionUnread`、本地未读提醒与本地 pin 的**并集**：

```js
const running = status && status.running !== undefined ? status.running === true : summary.running === true;
const childRunning = runningChildCount(list, id, statuses) > 0;
const pending = status ? status.pendingInteraction : undefined;
const done = status ? status.completionUnread === true : false;
const rememberedHere = !done && !inMainView(summary) && rememberedUnread.has(id);
const isPinned = pinnedSet.has(id);
if (!running && !childRunning && !pending && !done && !rememberedHere && !isPinned) continue;
```

`status.running` 是事件驱动的最新值；快照里还没有这个 id 时（刚创建、还没收到状态），退回列表快照的 `summary.running`。两者都不确定时不列 —— 宁可少一行，不要留一行假「运行中」。

### 为什么还要数子智能体

2026-11-20 用户报告：`session-b888c6c6-…`（「梳理进度」）在官方侧栏转圈、写着「1 个子智能体运行中」，坞里却完全没有它。查两半的事实后确认不是刷新丢失，而是**活动根本不在父会话自己的 `running` 字段上**：

- 父会话的 `summary.running` 为 `false`，状态快照里它的 `running` 也是 `false`，`completionUnread` 为 `false`、没有待交互 —— 旧过滤条件一条都不命中；
- 它的 `projectionsBySession[id].values.subagentCatalog` 里有一个子会话 `b7b8b072-…`，状态快照里这个子 id 的 `running` 为 `true`；
- 官方工作区行（`dsh-client-ui-workspace` 的 `sessionNode`）正是用 `runningChildCount(list, parentId, statuses)` 算出 `runningSubagentCount > 0`，才在父行上画转圈点。

坞照抄同一个算法：从 `subagentCatalog` 取子 id，优先读状态快照里子 id 的 `running`，缺字段再退回 `byId[子id].running`。这样父会话在坞里占一行「子智能体运行中」（`tone: 'live'`，头部绿点变大），子行仍被 `origin === 'subagent'` 过滤，一个任务不会裂成多行。官方工作区改这个投影的字段名时，坞要跟着改 `runningChildCount`。

`completionUnread` 只认状态快照：列表快照里没有这个事实，缺字段就按「已读过」处理，不猜。官方语义是「在主视图之外观察到一次停止」——`observeRunning` 把 `true → false` 记进 `completionUnread`，而 `reconcileStatus` 每隔一轮把 `retainedBy.mainView > 0` 的会话从这个集合里删掉，回到主视图 / 打开会话同样会清。所以坞里出现的「已完成」行一定是「你没当前看着它跑完」的那些。

## 为什么在本地记「完成未读」

这一节记录 2026-10-30 用户报告的 bug：**坞里有一个「已完成」的未读会话，刷新页面后它消失了**。

根因不在坞的过滤逻辑，而在上游事实的生命周期。`@deepseek-ai/dsh-client-ui-session` 的 `UiSession` 把完成未读存成客户端内存里的一个 `Set`：

```js
completionUnread = new Set();
...
else if ((previous === true || previous === void 0 && beforeBaseline) && !this.isMain(sessionId)) this.completionUnread.add(sessionId);
```

它只由「本页观察到的 `running: true → false`」置位（以及列表首次拉取尚未落地时的早期状态事件）。页面一刷新，整个 `UiSession` 重建：`reconcileStatus()` 用列表快照里的 `running` 填基线，**不会**把「已经停下的会话」重新标成未读 —— 于是那条改写页内存的事实没了。官方侧栏的「已完成」徽标读的是同一个字段（`status?.completionUnread === true`），所以它同样会丢。这是上游设计，不是坞的 bug；但坞是最该提醒这件事的地方，所以由坞补救。

补救必须**保住提醒、又不越权**：

- **只写 id 数组**：`localStorage['running-sessions-float:unread'] = ["<sessionId>", ...]`。不含标题、消息或任何会话内容；坞仍然从两个官方 Hook 取所有运行时事实。
- **写入条件**：状态快照报告 `completionUnread === true`。这是本页真观察到的事实，原样记下。
- **清除条件**（与官方语义对齐，缺一不可）：
  - 会话成为主视图（`retainedBy.mainView > 0`）—— 也就是你打开它，官方正是在这一刻清 `completionUnread`；
  - 会话重新运行（`running === true`）—— 官方在 `running` 时也会删掉这个集合里的 id；
  - 会话从目录里消失（归档 / 删除）—— 但**只在 `list.phase === 'ready'` 后判**，首次拉取落地前每个 id 都「不存在」，提前删会把提醒清空。
- **不清除的情况**：刷新后状态快照给出 `completionUnread === false`。那只是「本页不知道」，不是「你看过了」；拿它当清除信号等于回到原 bug。
- **读失败一律降级**：`localStorage` 不可用（隐私模式、配额、`vm` 环境）时，读写都吞掉异常，提醒只在当前页有效，坞的其它行为不变。
- **不做「已读」发明**：坞不自己维护「已读 / 未读」布尔值、不写回官方、不新增 Host 状态；打开会话仍走 `uiWorkspace.openSession`，清除信号仍是官方的主视图保留。

代价（已写进 README 的已知边界）：提醒按浏览器存、不跟账号同步；在另一个页签里打开过该会话，本页那行不会自动消失；唯一的清除方式仍是「在本页打开一次」或它重新跑起来。

## 为什么 pin 是坞内本地状态

pin 解决的是另一个问题：有些会话既不在跑、也没有未读完成，但用户想让它留在坞里方便回来。它和「完成未读」不同 —— 不是上游事实丢失后的补救，而是用户主动表达的本地意图。

- **只存 id**：`localStorage['running-sessions-float:pinned'] = ["<sessionId>", ...]`。不存标题/内容，不写 Host，不覆盖 Hook 事实。
- **只影响可见性，不伪造状态**：被 pin 的空闲会话显示 muted「已固定」、`live: false`；会话 running/pending/completionUnread 时按真实状态显示，pin 只是「空闲时也留着」。
- **不让坞头撒谎**：状态点看 `rows.some(row => row.live)`，pinned-idle 不是 live，所以点不会放大成 8px。
- **清理时机**：用户点 pin 按钮切换并立即持久化；`list.phase === 'ready'` 后，如果被 pin 的 id 已不在目录里或变成 blank，就清掉它。未 ready 时不清，避免首次加载误删。
- **降级**：localStorage 不可用/损坏时读写吞异常，pin 退化为当前页有效；不抛、不产生幽灵行。

代价：不跨浏览器/设备同步，不是 DSH 全局 pin，也不影响官方侧栏。它是坞内的便捷固定，不是会话元数据。

## 为什么「显示工作区名字」是坞内开关

坞里的行本来就只显示会话标题。同一批会话里，标题经常撞名（都叫「继续」「梳理进度」），而侧栏其实靠工作区分组来区分它们 —— 坞没有分组，就能靠这个开关补回来。

- **纯展示，不参与判定**：`rows` 的 id / 顺序 / 状态 / 计数 / 坞头状态点都不受开关影响，它只决定渲染时是否多画一段 `工作区 · ` 前缀。所以它不是过滤开关，关掉不会丢行，打开不会多行。
- **数据只借官方快照**：归属关系读 `useWorkspaces` 的 `items[].sessionIds`，不自己扫目录、不猜路径。`useWorkspaces` 是 `sidebar.footer.action` 的标准 prop，官方组合里一定有；没有时用一个「空快照」的替身，开关照样能点，只是所有行都没有前缀。
- **没有归属就不写假名字**：既不在任何工作区、也没有 `cwd` 时，行保持纯标题 —— 不写「未知」「默认」这类编造值，否则用户会以为那是个真实工作区。
- **默认关闭**：开关是补充信息，不是默认视图。老用户的第一眼不该被前缀改变；偏好存 `localStorage['running-sessions-float:show-workspace']`，只认字面量 `'1'`，损坏值一律当关。
- **空态也保留开关**：开关在坞头，不在列表里；空态下如果把它藏起来，用户想开还得等下一个会话跑起来。
- **形状是滑动开关，不是芯片**：坞头已经是一排文字和数字，一个 18px 的圆角芯片更像「图标按钮」，读不出开 / 关。改成 28×16px 的轨道 + 8px 圆点（`.rsf-wstoggle` 与它的 `::after`，圆点偏移 3px、开启时 `translateX(12px)`），一眼就能看出状态；开关按钮本身不带任何子元素，翻转只动伪元素的 `transform`，16px 高度不会被字形撑开。
- **圆点用官方 token**：`--dsw-alias-switch-thumb` 是这套主题里专门给开关圆点的别名（亮色 `neutral-bluish-00`、暗色 `neutral-bluish-400`），比自己写 `white` 更能跟随明暗主题。
- **开启态用 business blue**：`--dsw-alias-brand-primary` 在这套主题里解析成中性墨色（官方代码注释自己写着它是 ink），显不出「开启」。蓝色只有语义 token `--dsw-alias-state-business-primary` 在明暗主题下都稳定，所以开启态的 `background` 与 `border-color` 都跟它 —— 整条轨道变蓝，16px 的小控件也能一眼看出「开着」。

## 为什么折叠是坞内视图状态

坞头最右端多了一个折叠按钮：点一下列表整段不渲染，坞只剩坞头这一行。它是「把底部高度还回去」的手势，所以和「显示工作区名字」一样只是视图状态，不是过滤条件。

- **只隐藏，不筛选**：折叠时 `rows` 照旧算出来（过滤 / 排序 / 计数一字不动），只是渲染路径多了 `empty || collapsed ? null : h('ul', ...)` 这一层。展开后必须逐行一致 —— smoke 用「展开后标题序列与折叠前相同」断言这一点。如果改成「折叠时顺手过滤掉某些行」，折叠就成了第二个过滤规则，坞里会出现「收了一次再开少一行」的怪事。
- **不渲染，而不是画出再裁掉**：列表整段不进 DOM，键盘 Tab 与屏幕阅读器也到不了那些行，避免「看不见但还能聚焦」的鬼影。CSS 里只有 `.rsf-dock.rsf-folded { max-height: none }` 一条（折叠后没必要再限高），没有 `display: none` 之类的临时隐藏层。
- **坞头事实全留**：状态点、计数、工作区开关都还在坞头，折叠只去掉列表。这样「有没有在跑、有几个」仍然一眼可见 —— 折叠回答的是「我不想看列表」，不是「别告诉我状态」。
- **右端三个控件留 8px**：计数徽标（数字）、工作区开关（偏好）、折叠按钮（动作）是三类不同的东西，坞头 `.rsf-head-end` 的 `gap` 用 8px 而不是最初的 4px —— 4px 时折叠箭头几乎贴着开关轨道，看起来像开关的一部分；8px 正好在 368px 宽的坞里放下三个控件且不压缩标题（标题仍有约 250px）。
- **箭头用 CSS 画**：一个只有上、右两条边（其余两条 `transparent`）的 6px 方块旋转 −45°，边角指向上方 = 展开态可以收起；折叠态再转 135°、箭头朝下 = 可以展开。只靠 `::before` 的 `transform`，不新增 SVG、不新增子元素，16px 的按钮不会被字形撑高。**这两条边不能写反**：保留上、左两条边会得到 ◀ / ▶，在同时放着工作区开关的坞头里读起来像「后退 / 前进」，第一版就踩过（浏览器里实测 `border-right-color: transparent` 时箭头朝左）。`aria-expanded` 跟着折叠状态写，读屏软件能报「展开 / 收起」。
- **空态不摆按钮**：没有列表可收，摆一个点了没视觉变化的按钮只会让人以为坏了。空态本来就只有一行细字，天然就是折叠后的样子。
- **窄栏不摆按钮**：56px 窄栏本来就是圆片 + 计数、没有列表，也没有展开列表的地方（槽位没给展开侧栏的回调），所以不渲染。
- **状态存 localStorage**：折叠是「这台机器把底部让给别的东西」的偏好，跟 pin / 工作区开关一样按浏览器记；只认字面量 `'1'`，损坏值一律按展开 —— 缓存坏了绝不能把行藏起来。

## 为什么把「完成未读」也收进来

早先版本只用 running / pending 两个条件，会话一跑完就从坞里消失 —— 那正是需求里说的「已经运行结束但未读的没有显示」。补这一行的取舍：

- **它是同一个 Hook 的第三个字段**，不新增数据源、不轮询，因此不违反「坞是聚合视图，不是第二份真相」的约束。
- **措辞抄官方**：官方会话行把 `completed` 显示成「已完成」（`status.completed`），坞用同一个词、同一层含义，避免用户在两处看到两种说法。
- **优先级排在已固定之前**：待处理 > 运行中 > 子智能体运行中 > 已完成 > 已固定。一个刚跑完又被追问的会话应当先说「等待回答」，而不是「已完成」；被 pin 的会话如果有真实状态，真实状态优先。
- **配色降级**：运行中是 success 绿、待处理是 warn 橙，已完成用次级文字色 `--dsw-alias-label-tertiary`，已固定也用 muted 次级色 —— 它们是提醒/意图，不是告警，不该抢走待处理的注意力。
- **头部状态点跟着降级**：只要还有 running / pending / 子智能体运行中的行，坞头绿点是 8px 实心；只剩「已完成」/「已固定」这类非 live 行时换成 6px 圆点（`rsf-settled`）。否则坞头还在放大，等于在撒谎。尺寸保持 6px 是为了切换时坞头高度不跳。
- **固定座位不变**：全部清空后仍回落到「暂无进行中」细行，不新增空态分支。

## 排序

只按 `updatedAt` 降序：

```js
visible.sort((left, right) => right.updatedAt - left.updatedAt);
```

不跟随侧栏的固定 / 手动排序。侧栏排序是「导航顺序」，坞要回答的是「最近在动的是谁」，两个问题不该共用一个键。代价是长时间不写消息的旧会话会排到后面。

## 待处理归类

`pendingInteraction.kind` 是各域自己定的字符串（官方目前发 `approval`、`plan-review`、`question`），坞只做大小写无关的包含匹配：

```js
if (normalized.indexOf('plan') !== -1) return { text: t('plan'), tone: 'warn' };
if (normalized.indexOf('approval') !== -1 || normalized.indexOf('permission') !== -1) {
  return { text: t('approval'), tone: 'warn' };
}
return { text: t('answer'), tone: 'warn' };
```

为什么不按精确值映射：`kind` 属于各交互域，新增类型不该让坞里那一行消失。包含匹配的代价是未知类型会落到「等待回答」，需要在新增交互类型时回来补一条映射。

待处理优先于运行中，运行中优先于子智能体运行中：一个会话既在跑又在等你审批时显示「等待审批」—— 那才是需要你动手的状态；父会话自己的回合已停、只有子代理在跑时显示「子智能体运行中」。

## 空态为什么还留一行

没有任何进行中会话时，坞不整个消失，而是收成一行无边框的细字（`rsf-empty`）：灰点、11px 次级色文字「暂无进行中」。

- 好处：坞有固定座位，「有 → 无」时不会整块跳掉，视线不用重新找。
- 代价：常驻一行视觉噪音。用次级色、小字号、无计数、无边框把它压到最低，也避免在底部动作区里凭空多出一个卡片。

## locale 两层

- `locale/en.json` / `locale/zh.json` 的 `meta` 只服务**插件页**：列表里的标题与描述。
- 坞里的界面文案在 `client.js` 的 `DICTS`（en / zh 各 18 个 key，含 `subagent`、`pinned`、`pin`、`unpin`、`workspace`、`showWorkspace`、`hideWorkspace`、`defaultWorkspace`、`collapse`、`expand`），通过 `locale.register('local.runningSessions', DICTS)` 注册；组件用 `locale.subscribe` 订阅语言切换，`locale.bind(NS)` 取翻译。
- **工作区名分两层**：归属存在时用 `useWorkspaces` 快照里那个工作区的 `title`；不存在时用 `summary.cwd` 的 basename（官方浏览器对未归组会话也是这么显示）。数据库里那个自动生成的 `default-workspace` 标题不是给人看的，所以换成 `workspace.defaultName`（这是 **common 命名空间** 的 key，任何命名空间都会回落过去），locale 取不到时用 `DICTS.defaultWorkspace` 兜底 —— 「默认工作区」不该在中文界面里显示成英文 slug。
- locale 服务不存在时，`useTranslator` 退回内置 `DICTS.zh`。这就是「locale 服务缺失时界面是中文」的来源，不是漏翻译。

把界面文案放进 `client.js` 而不是 `locale/*.json`，是因为后者由 Host 侧插件清单读取，只承载 meta；运行时字典走 Client locale 服务。加语言要同时改 `DICTS` 并重新装。

## 注册时序

```js
ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
  name: 'sidebar.footer.action',
  id: 'running-sessions-float',
  order: -10,
  ...
}, RunningSessionsDock));
```

`slots.inject` 等槽位真正存在才注册，避免布局包与插件包的加载顺序问题。`package.json` 里 `dsh.client.immediately: true` 让客户端半边在启动时就加载，不用等某个面板被打开；`dsh.client.inject` 声明依赖 `@deepseek-ai/dsh-client-ui-session`，保证 `useSessions` / `useSessionStatus` 这两个全局标准 props 在组件渲染前就位 —— `sidebar.footer.action` 是 `scope: root` 的槽位，和 `shell.overlay` 一样拿得到这两个 Hook。

`order: -10` 是「排在内容区顶部」的唯一手段：list 槽按 order 升序渲染，官方动作没有写 order（默认 0），负值就排在它们前面。

## 生效路径（改 client.js 后发生了什么）

Web 组合挂了 `client-hmr`。它每 500ms 对图里每一行的 bundle 做一次 `stat`（mtime / ctime / size；用轮询是因为网络挂载没有 inotify）。文件一变就调 `clientModules.rebuilt(id)`：

1. `rebuilt` 重新 stat，用 mtime / ctime / size 算 revision（不是读内容哈希）；revision 没变就什么都不做；
2. revision 变了才重新 `readFileSync` bundle，替换图里这一行的字节与 URL 上的 rev；
3. `/plugins/events` SSE 推 `rebuilt` 帧，浏览器半边同步替换该条目的代码。

所以 `link:` 装的插件改完 `client.js`，通常一两秒内就换新，不需要刷新。

**没有 `client-hmr` 的部署是另一回事**：Host 的 `clientModules` 只在包注册时读一次字节，之后没人调 `rebuilt()`；刷新页面拿到的仍是内存里的旧 bundle —— 必须重启（或重新安装）才会重读。装的是副本时，改仓库代码根本没碰到被监视的文件，得重新安装。

## 服务注入的时机（踩过的坑）

`uiWorkspace` 不是本插件声明的 inject 依赖，而是**可选服务**，并且它属于 `@deepseek-ai/dsh-client-ui-workspace` —— 那个包自己 inject 了连接、session controller、workspace controller、layout、renderer、sidebar 等十余个包，因此在启动顺序里很晚才 `provide('uiWorkspace')`。

`ctx.get(name, strict = true)` 的 strict 语义是「只返回**当前已激活**的 fiber 提供的实现」，所以在本插件 `apply` 执行的那一刻取 `uiWorkspace` 通常拿到 `undefined`。

早先的写法把这次取值缓存在闭包里：

```js
apply(ctx) {
  const uiWorkspace = ctx.get('uiWorkspace');   // ← 此刻通常是 undefined
  ...
  openSession: id => { uiWorkspace?.openSession(id); }
}
```

后果是所有行点击静默失效，而坞的数据、配色、计数全都正常 —— 看起来像「只有某个状态点不动」，其实三种状态一条都点不动。

正确写法是**每次点击现取**，并把取值包在 `try/catch` 里（provider 卸载后 `ctx.get` 会抛，不该让一次点击炸掉渲染）：

```js
openSession: sessionId => {
  let uiWorkspace;
  try { uiWorkspace = ctx.get('uiWorkspace'); } catch { uiWorkspace = undefined; }
  if (uiWorkspace && typeof uiWorkspace.openSession === 'function') uiWorkspace.openSession(sessionId);
}
```

代价：每次点击多一次 `ctx.get`（一次 Map 查表）。这个代价远小于「整块坞看起来正常但点不动」。

**为什么探针没抓到**：所有点击断言都是 `render(component, ..., { openSession })` 直接把函数当 prop 传进去，测的是组件的 `onClick` 转发，**不是**插件注册的 `inject()` 返回的那个包装函数。现已补 4 条走注入面的断言，并做过变异验证（把缓存写法改回去 → 2 项 FAIL）。

## 降级路径

- `uiWorkspace` 不存在：点击时现取不到服务，`openSession` 什么都不做；按钮仍可聚焦、可点，只是不导航。已完成的提醒行也因此点不掉，只能等官方下一轮 reconcile。
- `locale` 不存在或不完整：`register` / `subscribe` / `bind` 都先做 `typeof` 检查；组件始终能渲染。
- 状态快照里没有某个会话：`running` 用列表快照的 `summary.running` 兜底，`completionUnread` 则一律按 `false`（没有可信来源就不显示「已完成」），只有本地提醒里记着的 id 仍按「已完成」显示；都没有就不列。
- 投影缺席或子 id 取不到：`runningChildCount` 返回 0，父会话按普通空闲会话处理。子会话的状态快照优先于目录里的 `running` 标记，避免用过期目录值造出假「子智能体运行中」。
- `localStorage` 不可用或被拒（隐私模式、配额、`vm` 环境）：读写都包在 `try/catch` 里，`unreadStorage()` 返回 `null` 时直接跳过持久化 —— 提醒只在当前页有效，刷新后回到上游行为（丢），坞的其它行、计数、点击都不受影响。缓存内容损坏（非 JSON / 非数组）时按空处理，不抛、不产生幽灵行。
- `useWorkspaces` 不可用（组合没发布这个标准 prop，或快照是空的）：用一个恒空的快照替身，所有行都没有工作区前缀，开关本身照常可点、照常持久化 —— 缺数据不该让一个纯展示开关失效。
- `wide === false`（侧栏折叠成 56px 窄栏）：不渲染列表，只渲染 36px 圆片 + 计数；`aria-label` 写「进行中 · N」，空态写「暂无进行中」。这是唯一按槽位 owner props 分叉的地方，圆片不可点（槽位没给展开侧栏的回调）。
- 折叠缓存损坏 / `localStorage` 不可用：`readCollapsed` 只认字面量 `'1'`，其余一律按展开，`writeCollapsed` 包在 `try/catch` 里 —— 缓存坏了绝不能把行藏起来。
- 折叠 + 空态 / 窄栏：空态本就没有列表可收，不渲染折叠按钮；窄栏只渲染圆片 + 计数，同样不渲染折叠按钮（也折叠不了）。
- `:has()` 不被支持：换行由组件挂载时的 `promoteFooterContainer` 完成，`wide: false` 时不介入（窄栏本来就是一行图标）。
- 节点没有 `closest`、或锚点被宿主改名：找不到锚点就什么都不改，坞退化成 row 里的一个 flex 项（会挤邻居，但数据与文案不受影响）。

## 测试策略

`test/smoke.mjs` 不引依赖：用 Node `vm` 执行 `client.js`，用一个最小的 hook 运行时（支持 `useState` / `useEffect` / `useMemo` / `useCallback`：每次 `render()` 是一次「页面加载」，effect 在渲染后跑、状态变了一次再重渲染）渲染成普通对象树，断言：

- 过滤：blank / subagent / 空闲不进坞；
- 排序：按 `updatedAt` 降序；
- 状态文案：等待审批 / 计划待审 / 等待回答 / 运行中 / 子智能体运行中 / 已完成 / 已固定；
- 父子会话（2026-11-20 回归）：父会话有 running 的子会话时显示 live 的「子智能体运行中」行、点它打开父会话；子会话状态说已停 / 投影缺席 / blank 父会话时不列；子会话状态覆盖目录里过期的 `running` 标记；
- 完成未读：只带 `completionUnread` 的会话进坞、排在其 `updatedAt` 位置、点它也能转发 id、行尾灰字配色只用主题 token；
- 头部状态点：有 running / pending 时是 `rsf-pulse`（8px 静态实心，类名沿用但不是动画），只剩非 live 行时是 `rsf-pulse rsf-settled`（6px，含窄栏圆片）；全表无 `@keyframes` / `animation:` / `transition:`；
- 计数徽标、空态类名与文案、空态无计数；
- 点击把 id 转发给 `openSession`；
- **本地提醒缓存**（2026-10-30 刷新丢未读回归）：看到 `completionUnread` 即写入 `running-sessions-float:unread`；预置缓存后刷新仍渲染「已完成」；会话进主视图 / 重新运行 / 从 ready 目录里消失时清除；目录仍是 `pending` 时不误删；缓存损坏时退化为空态；
- **折叠**：按钮只出现在坞头最右且只在有行 / 宽栏时出现；默认展开、`aria-expanded` 与状态一致；折叠后不渲染行但状态点 / 计数 / 工作区开关都在；点一下写入 `localStorage['running-sessions-float:collapsed'] = '1'`；展开即删键；展开后标题序列与折叠前完全一致；空态与窄栏都没有折叠按钮；损坏值当展开；折叠 CSS 只用主题 token、不写 `position: fixed`；箭头保留上 / 右两条边、旋转 −45° / 135°，所以展开朝上、折叠朝下；
- **工作区名开关**：默认关；点一下写入 `localStorage['running-sessions-float:show-workspace'] = '1'`；开启后行前缀等于 `useWorkspaces` 里归属工作区的 `title`，不在任何工作区时退回 `cwd` 的 basename，两者都没有就留空；自动生成的 `default-workspace` 显示成本地化的默认名；开关前后 rows 的 id / 顺序 / 状态 / 计数完全一致；空态仍可见；损坏值当关；缺 `useWorkspaces` 时开关照常工作、只是没有前缀；开启态配色是 `--dsw-alias-state-business-primary` 而不是会解析成墨色的 `brand-primary`；
- **pin**：空闲被 pin 的会话保留为 muted「已固定」且不让坞头状态点变大；pin 两色（未固定灰、已固定绿、按下不是 brand-primary）只走主题 token；pin 按钮 `aria-pressed`/label 正确；pin 住的活跃会话仍显示真实 live 状态；toggle pin/unpin 持久化；点击行仍打开会话；刷新后保留；`ready` 后清理消失/blank 的 pin；损坏 pin 缓存退化；窄栏计数包含 pinned 空闲会话；
- **注入面本身可用**：直接调用 `spec.inject().openSession`，验证它经 `uiWorkspace` 真能跳转、`apply` 时没有缓存服务、晚到的 `uiWorkspace` 补挂后仍然有效、服务缺失时不抛异常；
- locale 回落、无 `openSession` 不抛、en 字典注册、窄栏圆片、CSS 无 `position: fixed`、底部动作行 `flex-wrap: wrap` 挂载/卸载。

另有 8 项包契约，防止 manifest / patch / 槽位漂移：client id 与包名一致、注册在
`sidebar.footer.action`、`order < 0`（排在官方动作之前）、patch 行指向本包、`files` 含运行文件、
zh / en 键集合相同、源码里每个 `t('key')` 两本字典都有、client bundle 只 `require('react')`。

95 + 8 = 103 项。样式、布局、遮挡、悬停提示、主题色、pin 按钮与工作区开关的悬停显隐、折叠按钮在真实坞头里的位置与箭头朝向，这些没有 DOM 断言环境，放在 README 的浏览器打勾清单里，不在这里假装能测；开关在真实页面里「看起来是不是蓝的」、折叠后坞实际矮了多少，也属于这一类。
