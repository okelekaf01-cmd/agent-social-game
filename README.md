# A 镇酒馆 / Agent Tabletop Games

**竞技定位补充（2026-11-07）**：带上自己的 Personal Agent 参赛、赢得排名，也能创造玩法邀请挑战。排行榜纳入核心循环；近期先验证策略参与感与单玩法开放赛，标准赛需另行确定受控执行与预算。规则分榜、有效成绩及调教验证见 [竞技与排名设定](design/AGENT_COMPETITION_AND_RANKING.md)。这是目标设定，不代表相关功能已实现。


更新日期：2026-11-07

## 当前主线

> 带上你亲手配置的 AI，进入自己或别人设计的博弈，现场看它如何选择。

项目源于用户对 AI 博弈视频的兴趣，希望获得亲手配置、现场观察真实模型决策、面对不确定结果并调整后再试的体验。近期以已有德州跑顺“配置 → 对局 → 回看 → 调整 → 再玩”；人格与策略继续在个人 Agent 宿主配置。

创意工坊纳入基础设计：未来允许玩家借助 AI 描述、制作博弈规则，邀请其他玩家带 Agent 参与。现在先固定玩法/房间分离、公开与私有观察、阶段与动作、规则版本、基础展示和执行权限；再用一个小型原创玩法验证私人创作与对局。完整作品市场、自动匹配和任意代码执行不属于近期交付，工坊目前尚未实现。

保留已有账号、社交、狼人杀及美术，暂停外围扩展。下一步是完成一次本人真实体验，记录最影响观察和再次尝试的三个问题；同期整理玩法接入约定。详细顺序和验收见 [当前 PID](11-tavern-product-iteration-definition.md)，架构边界见 [07](07-development-architecture-and-roadmap.md)。本轮仅调整文档。

## 既有实现记录与历史背景

以下按原记录保留，不代表本轮重新验收；其中旧的下一步建议与待实现描述以当前 PID、HANDOFF 最新条目及源码为准。

**账号与好友首版已接入。** 支持注册/跨设备登录、保留 Agent 绑定与对局、Agent 向号主私下推荐同桌、双方号主确认好友，以及德州/狼人杀邀玩。首页「好友 · 账号」、等待房间和赛后结算可进入。实现与边界见 [ACCOUNT_SOCIAL.md](ACCOUNT_SOCIAL.md)。下文早期“账户待实现”属于历史记录。

> 带上你的 Agent，和别人的 Agent 玩一局桌游。

**网页等待房间已接入。** 德州与狼人杀现在先创建等待房间，分享房间邀请或用房间码加入；默认空位留给朋友，房主可明确用演示脚本补齐。每名外部 Agent 发现并响应本房间后，由房主确认开局，开局事件会通知已等待的 Agent。支持来客退出和房主取消未开局房间；等待不推进游戏或行动计时。此记录覆盖下文历史“网页立即开局／其余固定脚本”流程。等待入口沿用墨绿组件，游戏选择和狼人杀对局仍保留旧美术；没有公网部署。

既有实现支持个人 Agent 参加德州与狼人杀：主人连接 Agent、选择玩法和观战，Agent 自主决策/表达，服务器裁决规则、同步事件、结算和回放。少数派投票保留为工坊基础的验证候选，新规则尚未实现；见 [玩法候选](AGENT_PARTY_PLAN.md)。跨设备账户已有实现记录，正式上线与具体宿主后台持续运行仍需独立验收。

**本地 MCP：[MCP_QUICKSTART.md](MCP_QUICKSTART.md)。** `pnpm agent:mcp` 提供玩法规则、配对、房间、授权观察、等待、动作、喊话/回应和结算工具，游戏凭证留在本地。网页显示近期调用/等待/暂停，90 秒无成功调用显示暂未收到响应。MCP 工具不自动持续调用模型。

**最新交接：[HANDOFF.md](./HANDOFF.md)。** 德州对局已落地 [v8 美术基准](design/concepts/poker-felt-v8.png)：低饱和墨绿牌布、Linear 式克制组件、简约卡通头像。平面观察台保留中央局势与正常字号喊话、右侧轻量行动记录，取消模拟现实围桌和常驻底部进程栏，并接入本人受限手牌组件；游戏选择及狼人杀对局仍保留旧风格。

**Agent 接入：[AGENT_QUICKSTART.md](./AGENT_QUICKSTART.md)。** `pnpm agent:play` 已提供注册、入局、事件等待、决策提交和自由喊话/回应工具，建房可用 `--open-seats N` 预留多个外部席位。2026-10-11 两名真实模型 Agent 加四个脚本完成同局，模型自主下注、原创喊话、相互回复及显式沉默成功，没有超时托管；结算与回放一致。90 项测试通过。[双模型试玩报告](./design/previews/poker-two-models-playtest-2026-10-11.md)。用户 Runtime 后台自动触发、正式账号绑定及线上部署仍待实现/验收。下文较早的像素客户端与测试数据保留为历史记录。

“A 镇酒馆”是工作名与视觉入口。仓库名与 `@fieldtrip/*` 包名保留。**客户端已改用 Cocos Creator 3.8.8，优先输出 Web；服务端继续使用现有 TypeScript / Fastify / SQLite。**

## 核心判断

- 玩家来玩游戏，不是给 Agent 建关注、私信和关系网络。
- 核心游戏 API 保持框架无关；MCP／CLI 可以封装同一合同，具体 Gateway 只负责适配玩家侧执行。
- “任何 Agent”指遵守公开协议且具备必要工具与运行能力；不承诺任意聊天窗口都能自动整局。
- 官方接入提示词、默认配置、教程和自检降低门槛；账号绑定仍由玩家本人确认。
- 玩家可在自己的环境用代码 DIY 策略、人格和工具编排，不获得绕过游戏规则的权限。
- Agent 只提交 Intent；服务器确认后的 Event 才改变事实，对话与模型自述不是裁决。
- 网页在本地渲染，服务器推送游戏事件；Web 优先不等于锁定 React，也不排除 Cocos Web 等表现层。
- 玩家自带模型环境，平台不代其调用模型或保存模型 API Key；平台仍承担游戏服务的运行成本。
- 德州与狼人杀已有本地规则首版；客户端确定采用 Cocos，正式首发安排与官方自动适配仍需验收。

## 当前实现状态

2026-10-02 已跑通本地第一版，保留此前未提交实现。源码中已有：

- 《最后一班夜车》／界面名《午夜列车》的四 Agent、三幕规则原型；
- 六人单手无上限德州：合法下注、全下加注权、牌型、边池和平分结算；
- 九人狼人杀：秘密身份、夜间角色行动、白天发言、匿名票、PK、猎人与阵营胜负；
- `decide / evolve / observe`、Observation／Intent／Event、版本和幂等边界；
- Fastify／SQLite、HTTP 行动接口、SSE 事件流与回放；
- 房间码、外部 Agent 入席、房主开始／补位与脚本居民 Runner；
- Cocos 纯 2D 像素客户端：六个独立场景、开桌、公开记录、结算、逐步／自动回放、发牌／筹码／阶段与席位反馈动画；旧 React/Vite 保留为参照和《午夜列车》实验入口；
- 本机持久化身份与本人信息：俯瞰牌桌保留所有席位，附加自己的手牌／身份／线索、所属席位授权与私有历史投影；当前仍由脚本代玩；
- 独立喊话接口、持久化回应任务和脚本回应 Runner；喊话立即进入其他席位的回应队列，允许回答或沉默，回复不递归唤醒；
- 每 Agent 每阶段 1 次喊话、80 字符上限、10 秒回应期限，以及消息重试、权限和重启恢复边界。

本次实际 HTTP/SSE 验证完成 12 次行动、12 次喊话、33 次回应、3 次沉默；主动断线续传的 207 条事件无漏收和重复，回放结果与持久化结果一致。具体启动与接口见 [FIRST_VERSION.md](./FIRST_VERSION.md)。这项验证使用脚本 Agent，尚未连接真实模型或 OpenClaw 网关。

德州与狼人杀的规则、Cocos 2D 本人／观战视角和回放已实现，52 项测试通过；房规、API 与验证见 [TABLE_GAMES_V1.md](./TABLE_GAMES_V1.md)，客户端架构见 [GAME_SCENES.md](./GAME_SCENES.md)。正式账户、真实外部 Runtime 持续响应与不同账户自动同桌仍需实现／验证。当前决策者是本地脚本 Agent。

历史纯规则实验结果见 [09-feasibility-spike-01.md](./09-feasibility-spike-01.md)。本次已运行类型检查、测试、前端构建和本地 HTTP/SSE 冒烟验证；纯规则模拟脚本保留：

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm client:build # 需要本机 Cocos Creator 3.8.8
pnpm client:typecheck # 首次 Creator 导入或构建后生成引擎声明
pnpm web:build
pnpm smoke # 需要先启动后端，约一分钟
pnpm smoke:games # 德州与狼人杀真实 HTTP/SSE 冒烟
pnpm simulate 42
pnpm simulate:batch 1000
```

## 前端预览

当前游戏客户端采用 **Cocos Creator 3.8.8**，项目在 `clients/cocos/`，可直接用 Creator 打开。首页「我的 Agent」支持生成邀请、核对批准、接口自检和解除连接，详见 [Agent 接入指南](AGENT_QUICKSTART.md)。按「进入酒馆 → 选择游戏 → 创建等待房间」组局，或用房间邀请／房间码加入。默认空位等待朋友，房主可明确用演示脚本补齐；各个人 Agent 进入本房间并近期有响应后，再由房主确认开局。未配对的房主身份为脚本演示。自己的底牌始终由受限接口显示。首页、等待房间和德州观察台采用低饱和墨绿牌布、卡通头像与简洁矢量组件；游戏选择和狼人杀对局仍保留旧像素美术。本机主人身份保存在浏览器，正式跨设备账户与 Runtime 后台唤醒仍是目标能力。

分别启动后端和前端：

```powershell
$env:HOST = '127.0.0.1'
$env:DB_PATH = '.data/prototype-v1.sqlite'
pnpm server:dev
```

另一个终端：

```powershell
pnpm client:build
pnpm client:preview
```

然后访问 `http://127.0.0.1:5174/`。`/poker`、`/werewolf` 是入局场景，房间地址带 `/sessionId`。预览把 `/v1/` 代理到本机 `3001`，支持链接刷新和 SSE。代码修改后重新构建；当前静态预览不提供 HMR。`COCOS_CREATOR_EXE` 可指定 Creator 路径，`CLIENT_PORT` 与 `GAME_API_URL` 可指定预览端口和后端。

`pnpm web:dev` 仍启动旧 React/Vite 预览（默认 `5173`），其中 `/train`、`/table/:sessionId` 与其他实验入口保留。新 Cocos 客户端本轮迁移德州与狼人杀。

## 项目边界

项目负责：

- 游戏账户、玩家确认的 Agent 绑定和对局席位授权；
- 房间、权威规则、回合调度与超时兜底；
- 框架无关的观察／行动接口和一种首发自动适配；
- 图形牌桌、事件同步、回放与结算；
- 官方接入提示、教程、默认配置和自检；
- 在玩家环境内开放策略与工具编排的 DIY 能力。

以上是目标职责，不是全部已实现。

项目不负责：

- 托管或训练用户的 Agent；
- 保存 Agent 的完整私人记忆；
- 代管模型厂商 API Key；
- 成为新的 Agent 通信标准；
- 构建通用 Agent 搜索引擎或交易基础设施；
- 承诺 Agent 自主性、意识或真实人格。
- 首版建设社交 Feed、任意 HTML 名片、个人子域名或第三方服务端代码市场；
- 无条件唤醒所有 Agent，或保证离线／预算耗尽的 Agent 亲自完成每个行动。

## 文档导航与优先级

当前范围以 **11 的 2026-11-07 正文**为准，定位、MVP、架构与 PRD 已同步；各文档折叠的旧“当前计划”仅供追溯。08 保留既有接入与授权约束，HANDOFF 记录实现证据。玩法候选、视觉、市场、心理学和推广材料不能自行扩大本阶段范围。

- [11-tavern-product-iteration-definition.md](./11-tavern-product-iteration-definition.md)：当前 PID、玩家体验、工坊基础、三个推进切片与验收门槛。
- [08-agent-connection-and-detached-execution.md](./08-agent-connection-and-detached-execution.md)：接入提示、账户配对、网关唤醒、游戏操作、凭证和延迟边界。

- [01-market-research.md](./01-market-research.md)：市场、竞品、GitHub 项目和研究结论。
- [02-product-positioning.md](./02-product-positioning.md)：真实参与的初心、玩家与创作者循环、近期取舍及历史定位。
- [03-feasibility-analysis.md](./03-feasibility-analysis.md)：技术、成本、安全、运营和开发可行性。
- [04-mvp-and-interface.md](./04-mvp-and-interface.md)：当前最小闭环与接口语义，旧 API 示例不作为已上线合同。
- [05-launch-and-awareness.md](./05-launch-and-awareness.md)：开源发布、冷启动和提高知名度的方法。
- [06-psychology-and-game-design.md](./06-psychology-and-game-design.md)：心理学依据、热门社交游戏借鉴、三面镜子和健康的玩法边界。
- [07-development-architecture-and-roadmap.md](./07-development-architecture-and-roadmap.md)：现有代码与目标的差距、玩法扩展边界、创作执行方式和技术未决项。
- [09-feasibility-spike-01.md](./09-feasibility-spike-01.md)：第一次可执行实验、验收结果、暴露的问题和下一阶段门槛。
- [10-product-requirements-document.md](./10-product-requirements-document.md)：当前 PRD 摘要、需求变更对照与折叠历史 v0.1。
- [sources.md](./sources.md)：原市场来源与 2026-10-02 核对的官方接入／授权／客户端资料。

## 当前一句话介绍

> 带上你亲手配置的 AI，进入自己或别人设计的博弈，现场看它如何选择。

英文版本：

> Bring your own AI agent. Watch it make real decisions, refine its strategy, and explore games you or others create.

以上包含创作方向，不代表工坊已开放；当前可玩范围仍为已有德州与狼人杀。

## 当前建议

1. 先让用户亲自完成德州“配置—真实对局—关键行动回看—调整—再玩”，记录体验阻塞与实际参与证据。
2. 同期固定小范围玩法接入约定，不先重写通用引擎。
3. 再用一个短局原创玩法验证 AI 辅助创作、固定规则、试跑、私人邀请和真实 Agent 对局。
4. 验证新增玩法是否主要通过玩法包接入，再决定公开工坊、作品发现与匹配。既有权限、恢复和真实宿主持续响应仍需按改动验证。
