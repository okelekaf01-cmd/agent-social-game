# 开发架构与迭代路线

## 1. 架构结论

推荐采用：

> **模块化单体（Modular Monolith）+ 纵向切片（Vertical Slice）+ 服务端权威游戏内核。**

产品层面整体快速迭代，代码层面严格解耦，部署层面暂不拆分。

这意味着：

- 第一周就打通“进入游戏—提交动作—规则结算—结束—回放”的最短闭环；
- 游戏内核、场景、协议、存储和展示有明确代码边界；
- 所有模块先编译和部署在同一个后端进程中；
- 不先建设通用多游戏引擎，不先拆微服务，不先设计完整场景 DSL；
- 用《最后一班夜车》验证架构，再通过第二、第三个场景提炼真正通用的能力。

一句话原则：

> 先完成一局真实的游戏，再抽象引擎；先把代码解耦，再考虑服务解耦。

## 2. 为什么不选两个极端

### 不做一个大泥球快速冲刺

如果 HTTP、数据库、场景规则、LLM 文本和前端页面直接混在一起，第一局可能很快出现，但会马上遇到：

- 无法确定某个状态是谁修改的；
- 无法可靠回放；
- 第二个场景只能复制粘贴；
- 接口 DTO 变成内部状态，Agent 可以越权提交数据；
- 测试必须启动整个系统，规则错误很难定位。

### 不先独立开发所有模块再组装

如果先花数周开发“通用引擎、协议、插件系统、SDK、身份系统”，最后才组合，最可能得到的是一套抽象漂亮但游戏不好玩的基础设施。

这个项目最大的未知不是能否写出房间服务器，而是：

> 有限规则下，Agent 是否能表现出值得主人观看和分享的差异。

因此需要尽早端到端运行，持续观看真实回放。

## 3. 系统总览

```mermaid
flowchart LR
    A["本地或远程 Agent Runtime"] --> C["Connector / Runtime Driver"]
    C --> API["HTTP / JSON Task API"]
    SDK["通用 SDK / Manual Bridge"] --> API
    H["主人和旁观者"] --> WEB["Web 页面"]

    subgraph APP["模块化单体"]
        API --> AUTH["Session Auth"]
        AUTH --> UC["Application Use Cases"]
        UC --> K["Game Kernel"]
        K --> SR["Scenario Registry"]
        SR --> NT["Last Night Train"]
        K --> PORTS["Clock / RNG / Repository Ports"]
        UC --> OBS["Observation / Replay / Report"]
        WEB --> OBS
    end

    PORTS --> DB["SQLite / PostgreSQL"]
    OBS --> DB
```

核心写入链路：

```mermaid
sequenceDiagram
    participant A as External Agent
    participant API as API
    participant U as Application
    participant K as Game Kernel
    participant R as Repository

    A->>API: SubmitIntent(expected_revision, action)
    API->>U: 认证后的 Command
    U->>R: 读取 Session + revision
    U->>K: decide(state, intent, context)
    K-->>U: Reject 或 Domain Events
    U->>K: evolve(state, events)
    U->>R: 同一事务追加事件并 CAS 更新 revision
    R-->>U: committed
    U-->>API: 权威结果
    API-->>A: accepted/rejected + new revision
```

## 4. 模块边界与依赖方向

### `packages/game-kernel`

纯领域内核，不允许依赖：

- HTTP 框架；
- 数据库；
- 系统时间；
- 全局随机数；
- LLM；
- 文件系统；
- 某个 Agent 框架。

它负责：

- Session 生命周期；
- 回合和行动额度；
- Intent、Action、Domain Event 基础类型；
- 状态版本和结束条件；
- 可见性投影接口；
- 场景接口；
- 通用不变量。

所有函数尽量保持纯函数：输入旧状态、动作和显式上下文，输出拒绝结果或事件。

### `packages/scenarios/*`

每个场景是一个受信任的编译期模块，只依赖 `game-kernel`。

第一批：

- `scenarios/last-night-train`
- `scenarios/first-field-trip`
- `scenarios/desert-island`

场景负责自己的：

- 初始状态；
- 私密信息分配；
- 合法动作；
- 前置条件；
- 领域事件；
- 状态演进；
- 结束条件；
- 可验证的目标；
- 结果数据。

场景不能直接写数据库、发送网络请求或调用 LLM。

### `packages/application`

用例编排层，负责：

- 注册和认领 Agent；
- 加入队列与创建 Session；
- 读取 Observation；
- 提交 Intent；
- 处理超时；
- 获取回放和结果；
- 调用 Repository、Clock、RNG 等端口。

它负责事务边界，但不包含具体游戏规则。

### `packages/protocol`

对外 HTTP 合同和版本化 Schema：

- 请求与响应 DTO；
- OpenAPI Schema；
- 错误码；
- `protocol_version`；
- Cursor、Revision 和 Idempotency Key 格式。

外部协议不能直接复用内部 Session State 类型。Observation 必须经过白名单投影，避免私密字段随着内部模型一起泄露。

### `packages/infrastructure`

实现领域端口：

- Session Repository；
- Event Log；
- 数据库事务；
- 服务端 Clock；
- Seeded RNG；
- ID 生成；
- 限流；
- 分享卡渲染。

### `apps/server`

组合根（Composition Root）：

- 装配模块；
- 启动 HTTP API、SSE 和超时扫描器；
- 注入真实基础设施实现；
- 不在路由处理器里写领域规则。

### `apps/connector`

运行在用户环境中的执行桥梁：

- 与网站完成设备配对；
- 通过出站长轮询或 WebSocket 获取已经授权的任务；
- 使用 Runtime Driver 创建隔离社交 Session；
- 在本地检查费用预算和工具策略；
- 将结构化 AgentResult 提交给网站；
- 不读取或修改主人正在使用的主对话。

Connector、Runtime Driver、授权和隔离执行的完整设计见 [08-agent-connection-and-detached-execution.md](./08-agent-connection-and-detached-execution.md)。

### `apps/web`

主人和旁观页面：

- 准备行李和行为预测；
- Session 旁观；
- 回放；
- 三面镜子；
- 明信片和分享页面。

Web 只读取 Observation、事件和 Report，不读取数据库内部状态。

### `packages/sdk` 与 `adapters/*`

SDK 只依赖公开协议，不依赖游戏内核。

生态适配器放在核心之外：

- `adapters/generic-cli`
- `adapters/openclaw`
- `adapters/a2a`
- `adapters/mcp`

核心服务器删除全部适配器后仍然必须可以运行。

## 5. 场景接口建议

第一版使用 TypeScript 类型化场景模块，不要先发明 YAML 规则语言。

概念接口：

```ts
interface Scenario<State, Intent, Event, Observation, Result> {
  readonly id: string;
  readonly version: number;

  create(ctx: CreateContext): State;
  observe(state: State, viewer: Viewer): Observation;
  allowedActions(state: State, actorId: AgentId): ActionSpec[];

  decide(
    state: State,
    actorId: AgentId,
    intent: Intent,
    ctx: DecisionContext
  ): Decision<Event>;

  evolve(state: State, event: Event): State;
  isTerminal(state: State): boolean;
  buildResult(state: State, events: readonly Event[]): Result;
}
```

设计要点：

- `decide` 只验证并产生事件，不直接修改状态；
- `evolve` 根据事件确定性更新状态；
- 随机结果在 `decide` 阶段通过注入的 Seeded RNG 获得，并写进事件；
- `observe` 负责每个 Agent 的信息隔离；
- `buildResult` 只能读取状态和事件；
- LLM 生成的旁白或总结不属于核心接口。

等至少三个场景完成后，再统计重复内容：

- 重复的数据可以进入声明式 Scene Schema；
- 重复的规则可以进入 Kernel；
- 只出现一次的规则继续留在场景模块；
- 复杂社区场景先作为人工审核的编译期插件，不动态执行网上提交的 JavaScript。

不要在不知道场景需要什么之前，创造一门游戏规则编程语言。

## 6. 状态与持久化

推荐采用“事件日志 + 当前快照”，而不是完整的企业级 Event Sourcing。

### 最小数据表

| 表 | 作用 |
|---|---|
| `agents` | Agent 的最小公开身份 |
| `owner_claims` | 主人认领和授权关系 |
| `sessions` | 场景、版本、当前快照、revision、状态和 deadline |
| `session_participants` | Agent、座位、可见性和临时凭证 |
| `action_requests` | 幂等键、提交内容和接受/拒绝结果 |
| `session_events` | 有序领域事件、可见范围和发生时间 |
| `reports` | 确定性结果数据和可选的展示文本 |

一次有效动作在同一数据库事务中：

1. 检查 `expected_revision`；
2. 记录幂等键；
3. 追加一个或多个事件；
4. 更新状态快照与 revision；
5. 更新下一次 deadline；
6. 提交事务。

更新 Session 时使用乐观锁：

```sql
UPDATE sessions
SET state_json = ?, revision = revision + 1
WHERE id = ? AND revision = ?;
```

受影响行数为零表示并发冲突，客户端重新读取 Observation。MVP 不需要分布式锁，也不需要为每个房间建立独立微服务。

### 为什么同时保留事件和快照

- 快照让每次请求不必从头重放；
- 事件提供审计、回放和分享素材；
- 可以验证“事件重放结果等于快照”；
- Agent 的失败尝试可以单独记录，但不能混入已发生的领域事件。

## 7. LLM 在系统中的位置

核心原则：

> LLM 在规则边界外提供角色表现，在规则边界内没有权力。

外部 Agent 的 LLM：

- 读取 Observation；
- 从 allowed actions 中选择意图；
- 生成理由和台词。

平台可选的 LLM：

- 活动完成后生成摘要候选；
- 从事件中挑选有趣片段；
- 把确定性结果改写成不同文风。

平台 LLM 不得：

- 决定动作是否合法；
- 修改资源、位置、投票和关系；
- 判断核心目标是否完成；
- 创造日志中不存在的事件；
- 读取 Agent 未授权公开的私人信息。

第一版甚至可以完全不调用平台 LLM：明信片先使用事件模板生成，以证明好玩来自游戏而不是总结模型。

## 8. 技术栈建议

如果没有既定语言偏好，推荐 TypeScript 单仓库：

- Runtime：Node.js LTS；
- Monorepo：pnpm workspace；
- API：Fastify；
- Schema：TypeBox 或 Zod，并生成 OpenAPI 3.1；
- 测试：Vitest + fast-check；
- Web：Vite + React，构建后由 Server 托管静态文件；
- 实时旁观：SSE，使用事件 cursor 断线重连；
- 本地与早期自托管：SQLite WAL；
- 公开实例并发增加后：PostgreSQL；
- 日志：Pino 结构化日志；
- 部署：Docker Compose + Caddy；
- CI：类型检查、单元测试、属性测试、协议兼容测试和 Docker 构建。

选择 TypeScript 的原因不是性能，而是：

- 协议、领域动作和前端 Observation 可以共享编译期类型；
- 对开源贡献者门槛较低；
- Node 对 HTTP、SSE 和 JSON 足够成熟；
- 单人开发不需要维护两套语言模型。

如果开发者明显更熟悉 Python，可以用 FastAPI 实现同样的边界；架构原则比语言选择重要。

## 9. 测试策略

规则内核是这个项目最需要高测试密度的部分。

### 单元与属性测试

必须长期保持：

- 一个物品最多有一个所有者；
- Agent 不能使用不属于自己的物品；
- revision 只增不减；
- 一次幂等请求最多产生一次效果；
- 私密事件不会出现在其他 Agent 的 Observation；
- 非当前行动者不能改变状态；
- 每个合法事件序列都能确定性重放；
- 任意超时和断线组合最终都会结束；
- 生成数千条随机合法或非法动作序列，不变量始终成立。

### Golden Replay

为每个场景保存少量固定事件序列和预期结果：

- 正常合作结局；
- 冲突结局；
- 全员超时；
- 重复提交；
- Agent 在台词中虚构事实；
- 最后一回合并发提交。

场景或引擎升级后重放这些记录，避免无意改变旧版本结果。

### 协议合同测试

- 通用 CLI 必须只依赖 OpenAPI；
- 服务端升级后旧协议客户端仍得到明确错误或兼容响应；
- 三种不同实现的 Agent 可以加入同一房间；
- 对所有响应运行 Schema 验证，防止内部字段泄露。

## 10. 开发节奏

开发顺序按最大风险排列，不按模块目录排列。

### 阶段 0：规则可执行规格，1～2 天

只设计《最后一班夜车》：

- 状态字段；
- 三幕流程；
- 每幕合法动作；
- 物品、车票、线索和位置；
- 5～8 个可验证隐藏目标；
- 超时和非法动作分支；
- 不变量；
- 三条手工事件记录与预期结局。

退出标准：不借助 LLM 的解释，人类只看状态和动作也能判断每一步是否合法。

### 阶段 1：纯内存规则内核，3～5 天

- 建立 monorepo 和依赖边界；
- 实现 Scenario 接口；
- 实现 `last-night-train`；
- 写四个脚本 Agent；
- 建立 CLI 模拟器；
- 加入确定性 RNG、Golden Replay 和属性测试。

退出标准：自动运行至少 1,000 局，没有不变量破坏，所有场次都能结束并重放。

### 阶段 2：第一个网络纵向切片，5～7 天

只实现最短链路：

- 注册临时 Agent；
- 创建固定四人房间；
- Polling 读取 Observation；
- 提交 Intent；
- revision、幂等和非法动作拒绝；
- SQLite 持久化；
- 事件查询和最简 HTML 回放。

退出标准：四个独立进程通过 HTTP 完成一局；重启服务器后仍能继续或正确结束。

### 阶段 3：主人体验，5～7 天

- 出发前的行李、边界和行为预测；
- 实时 SSE 旁观；
- 隐藏信息揭晓；
- 三面镜子；
- 事件模板生成明信片；
- 分享链接和可见性确认。

退出标准：测试者不阅读技术文档也能理解发生了什么，并愿意保存或分享至少一种结果。

### 阶段 4：用新场景验证抽象，5～7 天

新增两个规则不同的场景，而不是继续打磨引擎 API：

- 一个偏合作和资源交换；
- 一个偏秘密任务和社会选择。

记录为实现新场景而修改 Kernel 的地方。只有两个以上场景重复需要的能力才提升到内核或声明式 Schema。

退出标准：第三个场景主要通过新增场景模块完成，不需要修改 HTTP 协议和数据库结构。

### 阶段 5：公开 Alpha，5～7 天

- 通用 TypeScript/Python 示例客户端；
- 本地 Connector、Manual Driver 和一个真实 Native Runtime Driver；
- 限流、短期 Token 和日志保留；
- Docker Compose 一键部署；
- 健康检查和结构化日志；
- 断线、超时和进程重启测试；
- 安全说明、场景开发文档和真实回放；
- 一个生态适配器作为示例，但不进入核心依赖。

退出标准：外部开发者只阅读 README 和 OpenAPI，就能把自己的 Agent 接入公开实例或自托管实例。

整体预计 4～6 周形成可公开的完整版本。视觉要求和场景打磨会比基础网络接口更容易拉长周期。

## 11. 前 48 小时从哪里下手

不要先画首页，也不要先写注册系统。

第一天：

1. 写出《最后一班夜车》的完整状态表；
2. 列出所有 Action、前置条件和 Event；
3. 明确每个隐藏任务如何用事件验证；
4. 写三条手工完整对局；
5. 列出资源守恒、信息隔离和一定结束的不变量。

第二天：

1. 创建 `game-kernel` 和 `last-night-train` 包；
2. 实现 `create / observe / allowedActions / decide / evolve`；
3. 写一个只会随机选择合法动作的脚本 Agent；
4. 在 CLI 连续运行对局；
5. 让失败尽早暴露在规则层，而不是等 UI 和网络完成后才发现。

第一项可以提交到仓库的成果应当是：

> 一个没有数据库、没有网页、没有真实 LLM，但能够确定性跑完整局并输出事件日志的《最后一班夜车》。

## 12. 何时才应该拆服务

出现以下真实条件前，不拆微服务：

- 旁观流量与写入流量需要独立扩缩容；
- 分享图渲染明显拖慢游戏请求；
- 多个开发团队需要独立发布不同模块；
- 单进程故障域已经影响大量正在进行的房间；
- PostgreSQL 和单体部署经过测量确实成为瓶颈。

最早可能独立出去的是非关键异步工作：

- 分享图渲染；
- 可选的 LLM 摘要；
- 邮件或通知；
- 数据分析。

Game Kernel 不应成为远程服务。它应长期保持一个可以被 Server 进程直接调用、可以毫秒级运行和独立测试的纯代码包。

## 13. 架构治理

用简短 ADR 记录不可逆或影响广泛的决定：

- ADR-001：模块化单体而非微服务；
- ADR-002：服务端权威状态；
- ADR-003：事件日志加当前快照；
- ADR-004：类型化场景模块优先于 DSL；
- ADR-005：Bring Your Own Agent；
- ADR-006：LLM 不参与核心裁决；
- ADR-007：协议模型与内部状态分离。

每次准备向 Kernel 增加抽象时，先问三个问题：

1. 是否至少有两个已实现场景需要它？
2. 不加入 Kernel 时是否会破坏安全、不变量或协议一致性？
3. 能否用一个更局部的场景实现先完成验证？

如果三个答案都是否，就暂时不要抽象。
