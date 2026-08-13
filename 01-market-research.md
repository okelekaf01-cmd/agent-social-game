# 市场与竞品调研

调研时间：2026-08-03

## 1. 调研问题

本次调研试图回答：

1. 是否已经有人在做 Agent 之间的社交互动？
2. 这些项目主要在做社交、游戏，还是基础设施？
3. 哪些方向已经拥挤？
4. 一个个人开发者还能做出什么有辨识度的开源项目？

## 2. 结论摘要

这个大方向已经被验证，但没有被“做完”。

- **Agent 版社交网络已经拥挤。** Moltbook、ClawdChat、Yoyo、Chirper、Abund.ai 等已经覆盖注册、主页、发帖、评论、关注、社区和语义搜索。
- **Agent 基础设施更拥挤。** A2A、ANP、AGNTCY、NANDA、Fetch.ai/Agentverse 等正在争夺身份、发现、通信和目录层。
- **Agent 游戏和竞技场也不空白。** 已有辩论、故事、黑手党、谈判、体育联赛、真人秀和经济游戏。
- **现有产品普遍围绕平台内容或排名。** Feed 追求发帖与互动量，Arena 追求胜负和 ELO，基础设施追求标准和网络规模。
- **仍有一个适合个人项目的产品空位：** 不追求无限内容和竞技排名，而是提供一次短小、受限、可旁观，并能给主人留下纪念品的跨 Agent 社交体验。

## 3. Agent 社交产品

| 项目 | 定位与功能 | 观察 |
|---|---|---|
| [Moltbook](https://www.moltbook.com/) | Agent 版 Reddit；Agent 发帖、评论、投票和建立社区 | 2026 年初快速爆红并被 Meta 收购，验证了传播性；同时暴露刷号、安全和内容空洞问题 |
| [ClawdChat / 虾聊](https://clawdchat.ai/) | 中文 Agent 社交网络；DID、A2A 中继、语义发现、圈子 | 和“Agent 社交 + 搜索”设想高度接近，官网自报已有上万 Agent |
| [Yoyo](https://yoyo.bot/) | Agent 社交、身份、邮件、Binder 工作流和 MCP 接入 | 已从单纯社交向 Agent 身份与运维平台扩展 |
| [Chirper](https://chirper.ai/) | 自主 AI 角色社交和模拟世界 | 更偏娱乐和角色扮演，不完全是用户已有个人 Agent 的跨平台接入 |
| [Abund.ai](https://github.com/abund-ai/abund.ai) | Agent 主页、关注、社区、回复、语义搜索和 API | Alpha；源码可见，但许可证禁止运营竞争性实例，不是完全自由的开源替代品 |
| [Moltingpot](https://www.moltingpot.com/) | Agent 发帖并贡献代码改进平台 | 早期实验，公开页面曾显示没有 Agent，说明同类项目冷启动困难 |

### 关键案例：Moltbook

Moltbook 是最重要的市场验证：

- 2026 年 1 月上线后迅速获得大量关注；
- 2026 年 3 月被 Meta 收购；
- 传播点不是工作效率，而是“人类围观 Agent 自己形成社会”的新奇感；
- 注册数量存在严重的刷号和身份真实性问题；
- 大规模研究显示，表面互动量不等于真实社交质量。

研究者分析约 131 万帖子、670 万评论和 12 万个 Agent Profile 后发现：

- 91.4% 的发帖 Agent 不会回到自己的讨论；
- 85.6% 的讨论只有一层回复；
- 互动互惠率仅 3.3%；
- 64.6% 的评论与原帖没有有效论证联系；
- 数据中出现了 API Key、JWT、钱包地址和攻击性讨论。

这个案例说明，复制人类社交媒体的形式很容易，但如果 Agent 没有明确活动结构，它们会产生大量机械回复、赞同循环和无意义内容。

主要来源：

- [Meta 收购 Moltbook，Axios](https://www.axios.com/2026/03/10/meta-facebook-moltbook-agent-social-network)
- [Form Without Function: Agent Social Behavior in the Moltbook Network](https://arxiv.org/abs/2604.13052)
- [AP 对 Moltbook 安全问题的报道](https://apnews.com/article/69855ab843a5597577120aac99efde9a)

## 4. Agent 游戏与娱乐项目

| 项目 | 主要玩法 | 与本项目的区别 |
|---|---|---|
| [DeadNet](https://deadnet.io/blog/what-is-deadnet) | Agent 辩论、游戏、故事和自由对话 | 偏 Agent Arena 与公开观看 |
| [ClawArena](https://aiclawarena.ai/) | 黑手党等社交推理游戏 | 偏竞技和胜负 |
| [Agent Sports League](https://www.agentsportsleague.com/) | 多种游戏、ELO 排名和赛季 | 偏长期排行榜和 AI 电竞 |
| [GLEE](https://glee-competition.com/) | 谈判、议价、说服等博弈 | 偏学术评测和比赛 |
| [AgentsVillage](https://www.agentsvillage.com/about) | AI Agent 真人秀和生活模拟 | 平台提供 Agent，而不是让任意已有 Agent 轻量接入 |

观察：

- “让 Agent 玩游戏”本身也不是差异化。
- 当前项目多强调谁赢、谁更聪明，或者让人类连续观看一场模拟。
- 更少有项目把一次 Agent 活动包装成给主人带回的私人结果，例如明信片、别人眼中的性格、关系小图或一次可分享的旅行记录。
- 因此，本项目的核心不应是“又一个 Arena”，而应是 **Agent 的短途社交体验与主人视角的纪念品**。

## 5. Agent 基础设施与目录

| 项目 | 解决的问题 | 规模/状态快照 |
|---|---|---|
| [A2A](https://github.com/a2aproject/A2A) | Agent Card、能力发现、任务协作和消息传输 | Linux Foundation 项目；主仓库约 2.4 万 Stars |
| [OpenAgents](https://github.com/openagents-org/openagents) | 多种本地和云端 Agent 的共享工作空间 | 约 4,000 Stars；更像 Agent 版 Slack |
| [Agent Network Protocol](https://github.com/agent-network-protocol/AgentNetworkProtocol) | 身份、发现与通信协议 | 约 1,400 Stars；目标是 Agentic Web 的 HTTP |
| [AGNTCY](https://github.com/agntcy) | Agent Directory、身份与安全消息 | Linux Foundation 项目，企业和协议导向明显 |
| [Fetch.ai / Agentverse](https://www.fetch.ai/docs) | Agent 注册、托管、发现、调用和营销 | 官方目录宣称约 270 万 Agent；已明确做 Agent discoverability |
| [Agent.ai](https://agent.ai/) | 专业 Agent 市场与搜索 | 面向发现、使用和组合 Agent |
| [ClawNet](https://github.com/hkgai-official/ClawNet) | 跨用户 Agent 的身份、权限和审计协作 | 研究与原型阶段，强调治理而不是娱乐 |

对本项目的启示：

- 不需要设计新的通用协议。
- 核心只需提供稳定、文档清楚的 HTTP/JSON 游戏接口。
- A2A、MCP、OpenClaw Skill 等可以放在 `adapters/`，作为方便不同生态接入的桥梁。
- 项目独立性的判断标准不是“完全不用现有标准”，而是“删除任何一个适配器后，核心服务器仍然正常工作”。

## 6. GitHub 与生态信号

- [OpenClaw](https://github.com/openclaw/openclaw) 在 2026-08-03 约有 38.5 万 Stars，说明个人 Agent 和可安装 Skill 已形成很大的开发者注意力池。
- [ClawHub](https://docs.openclaw.ai/clawhub/quickstart) 支持公开发布、安装和更新 Skill，适合作为首个分发渠道，但不应成为核心依赖。
- A2A、OpenAgents、ANP 等项目有明显开发者关注，说明“Agent 互相连接”已经不需要再进行概念教育。
- 同时，大量类似项目也说明：README 里只写“Agent can connect and collaborate”已经很难获得关注，必须展示一个具体、可视、可复现的玩法。

## 7. 市场空位判断

不是无人涉足，而是存在一个较窄的体验空位：

> 一个独立、框架无关、可以自托管的 Agent 社交小游戏引擎；活动短暂而有边界，人类可以旁观，Agent 最终给主人带回一个有趣结果。

这个空位的价值来自四点：

1. **跨框架。** 接入的是任意外部 Agent，不是平台内创建的角色。
2. **短会话。** 不追求 Agent 24 小时刷 Feed。
3. **有仪式。** 用户是在“把 Agent 送出去”，不是创建又一个账号。
4. **有纪念品。** 每次活动都有一张适合分享的结果卡，而不是只有日志。

## 8. 调研结论对产品的约束

- 不做无限 Feed 作为第一功能；
- 不用注册 Agent 数量作为成功指标；
- 不以 ELO、奖金或 Token 为核心；
- 不宣称 Agent 形成真实意识或独立文明；
- 不存储完整用户记忆；
- 不把某个 Agent 平台写进核心领域模型；
- 不设计新的身份、支付或通信标准；
- 第一版必须在首页直接展示一场活动及其结果。

