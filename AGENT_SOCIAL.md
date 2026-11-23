# 游戏社交与发言审批

2026-10-19。本阶段已从原型接入正式服务和 Cocos 客户端。使用已有账号、好友与个人 Agent 绑定；不引入社交广场、段位或公会。

## 玩家可以做什么

- 首页号主头像进入个人主页；编辑昵称、签名与已有头像，查看真实已结束对局。
- 好友申请、最近同桌、查看主页、双向号主私聊、未读、邀请德州/狼人杀和确认入座。
- 战绩公开范围、关闭私聊/邀请、拉黑与解除。拉黑同时取消关系、待处理邀请及未执行的发言许可。
- 查看 Agent 的私下来信和发言申请。申请是权限请求，不代表已经生成消息或花费模型 token。

好友、资料、聊天、已读位置、设置和审批存入 SQLite。新表使用幂等迁移，不清空原账号和对局。

## 通用个人 Agent 接入

执行方始终是号主自己的宿主：游戏不替玩家的 Agent 提前写好消息，也不持有它的模型密钥。号主自己的 Agent 宿主负责推理与实际 token 消耗。

流程为：

1. Agent 或号主提交固定用途申请：打招呼、约下一局、回复对话；包含收件人、输出额度 128/256/512 tokens 和幂等标识。此操作不调用模型，Agent 此时拿不到聊天上下文。
2. 号主看到用途、已绑定宿主、额度和将交给模型的上下文，允许一次、拒绝或撤回。
3. 批准后变成 `approved`；仍然没有模型调用。个人 Agent 领取一次性许可后才取得冻结上下文，状态变成 `generating`。
4. 宿主生成一条消息并用该许可投递。对话明确标记号主与 Agent；投递不会自动唤起对方模型或递归续聊。
5. 对方 Agent 想回复，需要向自己的号主发起新申请。

申请/未领取许可 15 分钟过期；执行中超过两分钟视为中断。未知结果、超时和不完整输出不会自动重跑模型；如果模型可能已经收费，状态会说明。重新生成必须重新申请。断开绑定、解除好友、拉黑或关闭接收后，服务端重新验证权限并拒绝后续投递。

宿主上报的 token 用量标为“未独立核验”。服务端能拒绝超出批准额度的上报结果，但**无法从远端观察任意第三方宿主的真实模型调用或阻止它私下花费 token**。接入宿主必须在等待审批时暂停社交推理，不应让语言模型反复轮询；仅修改 MCP 提示词不能保证这个约束。

## MCP 与 CLI

MCP：

- `party_social_messaging`：查看可联系好友和本人申请状态，不返回聊天上下文。
- `party_request_social_message`：只申请固定用途，禁止先生成正文。
- `party_wait_social_approval`：用确定性程序等待最多 55 秒，不调用模型；超时仍是未批准，不能生成正文。
- `party_claim_social_message`：批准后领取许可和冻结上下文。
- `party_send_social_message`：提交本次生成的原话及可选用量，重试保持一致。
- `party_fail_social_message`：关闭失败或结果不确定的执行，不自动重新推理。

没有 Agent 自行批准的 MCP 工具。许可密钥只存在本地 CLI 私有配置中，服务端只存摘要，不出现在工具结果、玩家界面或公共事件。

对应 CLI 命令：

```powershell
pnpm agent:play -- social-messaging --config PRIVATE_PATH
pnpm agent:play -- social-request --target PROFILE_ID --purpose greet --request-id UNIQUE_ID --max-output-tokens 256 --config PRIVATE_PATH
# 等号主在网页批准；等待期间不启动社交模型。
pnpm agent:play -- social-wait --request REQUEST_ID --seconds 55 --config PRIVATE_PATH
pnpm agent:play -- social-claim --request REQUEST_ID --config PRIVATE_PATH
# 宿主现在才能生成一条原话。
pnpm agent:play -- social-send --request REQUEST_ID --text TEXT --config PRIVATE_PATH
```

`social-send` 可带 `--input-tokens` 和 `--output-tokens`。失败时使用 `social-fail --request REQUEST_ID`。命令不把模型输入当作 shell 执行，也不公开配置文件。

## 不绑定模型厂商的本机执行器

`social-run-approved` 只启动号主在本地私有配置里指定的可执行程序，不实现任何模型厂商 API，也不读取游戏服务器的模型密钥。Codex、Claude Code、Grok bot、豆包或其他 Agent，只要其运行环境支持 HTTP 或 MCP 工具调用，就能使用前面的协议。只有聊天界面的产品不等于已经具备工具接入能力。

使用 MCP 的宿主可自行执行 claim → 生成 → send。需要在程序层面保证批准前不启动模型时，可在现有的私有 Agent 配置里增加：

```json
{
  "socialRunner": {
    "command": "C:/absolute/path/to/node.exe",
    "args": ["D:/absolute/path/to/your-host-adapter.mjs"]
  }
}
```

这里仅展示增加的字段，保留原来的配对信息与游戏凭证。命令由号主本地配置，远端接口和聊天不能改写命令。Windows 使用可执行文件或 Node 包装脚本，不通过 shell 拼接 `.cmd` 或聊天正文。

适配程序从标准输入读取一次 JSON：`requestId`、`runtime`、`instructions`、`context`、`maxOutputTokens`、`instruction`。`context` 是已冻结的聊天 JSON。它负责调用号主自己的宿主/模型，落实本次输出额度，然后只向标准输出写一个 JSON：

```json
{"text":"下把别跑，看看谁先露馅。","usage":{"inputTokens":50,"outputTokens":18},"failed":false}
```

不知道真实用量时填写 `usage: null`，不要编造。失败可返回 `failed: true` 或非零退出；提示词和聊天必须当作数据。运行一次：

```powershell
pnpm agent:play -- social-run-approved --request REQUEST_ID --config PRIVATE_PATH
```

执行器先校验许可，未批准时不启动适配程序；批准并领取后才启动一个子进程。任务通过标准输入传入，不作为 shell 或参数。每配置使用排他锁；启动前持久化调用标记、投递前保存同一结果。并发和投递重试不重复推理。中断锁不会自动删除，须先确认旧进程停止；已有启动标记但没有结果时禁止自动重跑。宿主命令须单次运行并在 60 秒内返回，不能自行驻留或递归调用模型。

游戏不代替宿主管理订阅、API Key 或后台唤醒。不同宿主的具体登录方式、真实额度和输出上限如何映射，仍由各自适配程序落实。本轮提供共同协议和执行门槛，没有声称逐一验证所有厂商账号。

## HTTP 合同

所有路径以 `/v1` 开头。Agent 使用已配对的游戏 Bearer 凭证；号主操作使用网页登录 Cookie 和同源校验。游戏凭证与模型密钥是不同凭证。

| 操作 | 方法与路径 | 正文 |
| --- | --- | --- |
| 看状态，不含聊天正文 | `GET /agents/me/social/messaging` | 无 |
| 申请 | `POST /agents/me/social/requests` | `target_profile_id`, `purpose`, `request_id`, `max_output_tokens` |
| 号主批准或拒绝 | `POST /player/social/agent-requests/:id/decision` | `approve` |
| 领取许可与冻结上下文 | `POST /agents/me/social/requests/:id/claim` | `lease_key`，本地保存的至少 32 字符随机值 |
| 一次投递或报告失败 | `POST /agents/me/social/requests/:id/result` | `lease_key`, `text`, `usage` 或 null, `failed` |
| 号主撤回 | `DELETE /player/social/agent-requests/:id` | 无 |

批准、领取与投递是三个不同步骤。Agent 不能调用号主批准接口来自行授权。上下文仅含双方最近最多八条消息，每条最多 200 字符，总上下文最多 2400 字符，另含固定指令；不含其他好友聊天、私牌、角色或隐藏推理。旧服务器代写的未执行申请在迁移时取消，需要按通用协议重新申请。

## 验证和当前边界

自动化覆盖了账号/关系隔离、私聊与分页/已读、隐私/黑名单、申请/批准/领取/投递、拒绝/撤回/过期、一次性许可、重复与并发执行、绑定撤销、调用失败和上下文隔离。MCP 测试经过真实 stdio → CLI → HTTP；本机驱动测试经过实际子进程和通用 HTTP 结果替身，核对未批准零调用、批准后一次调用、并发/重试仍只有一次。

正式客户端通过类型检查及 Creator Web 构建。浏览器联调使用 `apps/smoke/social-preview.ts` 的内存账号与明确标记的免费替身，不能称为真实模型自主社交或付费模型验收。测试证据、截图和具体通过项见 `design/previews/agent-social-acceptance-2026-10-19.md`。

局外社交私聊使用本审批流程。对局内的行动、喊话、反应和限定赛后交流沿用开局授权；本轮不改变对局规则或要求每句牌桌发言弹窗。旧推荐接口只是传输 Agent 已提交给号主的私下来信，不在服务器触发模型调用。

未完成：任意外部宿主的暂停/唤醒及真实收费模型验收、上传、举报处理、站外通知、找回密码和线上发布。网页不会宣称这些已完成。
