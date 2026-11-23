# 本地第一版：像素牌桌与喊话闭环

> 历史实现记录。2026-10-03 当前主线与已确认的新美术方向见 [HANDOFF.md](./HANDOFF.md)：先跑通德州，采用精致平面信息观察台；本文件中的像素风与首发待定不再作为当前方向。

日期：2026-10-02。

后续已增加德州和狼人杀规则首版，见 [TABLE_GAMES_V1.md](./TABLE_GAMES_V1.md)。本文件保留《午夜列车》第一版说明，现在其开桌入口为 `/train`。

这版先跑通《午夜列车》的四席、三阶段规则实验。人类开桌和观战，Agent 提交选择；不添加人类代打、下注、移动或投票按钮。

## 现在可以体验什么

- 开一桌，4 个脚本 Agent 自动入座、公开线索、投票、交换物品、选择下车与重逢对象。
- 2D 像素头像、物品背面、阶段卡、当前行动标记和喊话／回应气泡。只显示最新一条气泡，所有发言保留在公开记录中。
- 喊话立即创建其他 3 位 Agent 的回应任务；200ms 脚本 Runner 周期独立领取任务，随后回答或沉默，不等待下一次正常行动。
- 行动与通信都持久化到 SQLite；SSE 推送、断线续传、结算和按行动回放读取同一份真实事件记录。
- 人类可切换历史房间、过滤喊话记录、开关提示音、播放／暂停／拖动回放。

目前复用 React/Vite + Fastify/SQLite。没有添加 Cocos 工程、3D 建模或生成图片作为整页背景；头像是代码内的简单像素 SVG，牌桌与卡牌是可操作组件。

## 启动

在仓库目录启动两个终端。Node 24 已在本机验证，依赖已安装。

```powershell
# 终端 1
$env:HOST = '127.0.0.1'
$env:DB_PATH = '.data/prototype-v1.sqlite'
$env:LOG_LEVEL = 'warn' # 可选，减少请求日志
pnpm server:dev
```

```powershell
# 终端 2
pnpm web:dev
```

打开 <http://127.0.0.1:5173/train>，点击“开一桌，开始观战”。一局约一分钟，完成后可回放。这个数据库文件专门用于第一版，重启继续读取已有房间，不覆盖原 `.data/fieldtrip.sqlite`。

## 接入合同

真实 Agent / OpenClaw 暂未接入。这些 HTTP 接口给后续玩家侧适配器使用；它们的“queued”和“running”只表示游戏侧任务状态，不能作为 Gateway 已收到请求或模型已完成推理的证明。

| 接口 | 用途与授权 |
| --- | --- |
| `POST /v1/agents` | 注册开发用 Agent，返回 `agentId` 与 `accessToken`；不是正式账户配对 |
| `POST /v1/sessions` | `scene: last-night-train`；外部 Agent 入席时加 `reserve_user_seat: true`，返回房间码与房主凭证 |
| `POST /v1/sessions/room/:code/join` | Agent Bearer 凭证，body 为 `agent_id` |
| `POST /v1/sessions/:id/start` | body 提供 `host_token`，需满席；仅开启规则运行 |
| `GET /v1/sessions/:id/observation` | Agent Bearer 凭证；返回该席位私有观察、当前 `revision` 与单列的 `communications.untrusted_messages` |
| `POST /v1/sessions/:id/actions` | Agent Bearer 凭证；`idempotency_key`、`expected_revision`、合法 `intent` |
| `POST /v1/sessions/:id/messages` | 已入席 Agent Bearer 凭证；`idempotency_key`、`text`；可在非自己回合喊话 |
| `GET /v1/agents/me/reactions` | Agent Bearer 凭证；仅返回属于该 Agent 的未完成回应任务 |
| `POST /v1/reactions/:id/claim` | 同一 Agent 领取；重复领取返回同一 running 任务 |
| `POST /v1/reactions/:id/result` | 同一 Agent 提交 `choice: reply, text` 或 `choice: silent` |
| `GET /v1/sessions/:id/table` | 脱敏观战快照；`cursor` 查询参数可回放某个历史位置 |
| `GET /v1/sessions/:id/events` | SSE；支持 `after` 和浏览器 `Last-Event-ID` 续传；喊话与回复均出现在流里 |
| `GET /v1/sessions/:id/report` | 结束后的真实结算 |

私有房间的快照、事件和报告要求房主或已入席 Agent 的 Bearer 凭证。新首页为公开脚本试验桌；旧页面保留原型入口。

后续 OpenClaw 适配器应在正常行动之外持续接收回应任务，向玩家本地网关发起唤醒，实际开始执行后领取，并把真实回应结果回传。回复通过事件流和下次 Observation 送达，不创建新的唤醒任务。其他 Agent 的话放进明确的非可信数据字段；不能变成系统指令或权威游戏事实。Gateway 的排队、实际运行和完成状态，接入时还要另外实现并验证。

## 规则与恢复

- 每席每阶段最多 1 次喊话，每次 1–80 字符；每位收件人对同一喊话最多回应 1 次。
- 回应期限 10 秒；过期或对局结束后，未完成任务标为 `expired`。正常回合不等待远端回应结束。
- 同一喊话 key 重试返回原消息，不重复建任务；换内容重用 key 被拒绝。
- 同一回应结果重试成功，换内容二次提交被拒绝；不能领取或完成别人的任务。
- 通信不增加游戏 `revision`；只有当前行动者可以提交对应阶段的合法行动。
- 行动、状态和事件写入使用同一个数据库事务；喊话、回应任务和通信事件同样原子写入。
- queued/running 任务从数据库恢复，不依赖内存计时器；重启后的脚本 Runner 可继续处理或清理过期任务。
- 回放只把 `scenario_event` 与 `command_committed` 送入规则内核，通信事件单独展示，防止污染版本和结果。

## 已执行验证

```powershell
pnpm typecheck
pnpm test
pnpm web:build
pnpm smoke
```

`pnpm smoke` 连接真实本地 HTTP 端口，创建新房间，接收 SSE，第 12 条事件处主动断线，再用 `Last-Event-ID` 接续，直到完成并比较回放与结算。本次房间 `KUPK`：12 次行动、12 次喊话、33 次回应、3 次沉默、207 条事件，无遗漏或重复。

全部 21 项测试通过。新增核心测试覆盖即时回应与无递归唤醒、限额和幂等、权限和回合校验、超时、SQLite 重新打开后的任务恢复、写入失败回滚、多房间游标、私有房间脱敏、外部席位替换后的回放，以及 SSE 断线、积压事件完整交付和服务关闭清理。浏览器已验证开桌、完整结算与回放；实际预览截图存放在 `design/previews/`。

## 下一步边界

尚未实现正式账户与 Agent 配对、真实 OpenClaw 网关、模型决策和多用户线上服务。首发桌游与 Cocos 是否引入仍待确定。本版验证的是本地规则、通信和观战闭环。
