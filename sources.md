# 调研来源

市场调研检索日期：2026-08-03  
接入、授权与客户端资料核对日期：2026-10-02

本文件保存市场调研中使用的主要公开来源。产品自己公布的注册量、活跃量和功能属于自报数据，不能等同于独立验证。

## 当前方案：自动接入、授权与图形同步

本节为下一阶段 08 接入规范与 11 PID 的官方资料依据，不表示本项目已实现或通过这些能力的验证。生态协议可能变化，实施时固定实际适配版本；其余市场研究仍保持原检索日期。

- [OpenClaw Gateway integrations for external apps](https://docs.openclaw.ai/gateway/external-apps)：外部应用可通过 Gateway RPC 启动／等待 Agent 执行及使用会话；适配不需要重建 Runtime。
- [OpenClaw Inbound webhooks](https://docs.openclaw.ai/automation/cron-jobs/webhooks)：请求入队不等于执行／行动完成，hook 专用认证、会话模式和权限限制须单独配置。
- [MCP Architecture Overview](https://modelcontextprotocol.io/docs/learn/architecture)：工具／上下文交换与宿主执行逻辑分开；不能单凭 MCP 接入承诺后台整局。
- [OAuth 2.0 Device Authorization Grant — RFC 8628](https://datatracker.ietf.org/doc/html/rfc8628)：连接器申请、用户在浏览器核对并授权的标准流程参考，不是已上线的游戏账户功能。
- [WebSocket API — MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)：浏览器和服务器可以双向通信，不需刷新页面来接收事件。
- [Server-sent events — MDN](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events)：服务器到浏览器事件流，适合保留现有 HTTP 行动＋SSE 展示的组合。
- [Cocos Creator Publish to Web Platforms](https://docs.cocos.com/creator/3.8/manual/en/editor/publish/publish-web.html)：游戏引擎可以发布 Web，网址入口与引擎并不互斥；仅列为候选，不作为已选技术栈。

## Agent 社交网络

- [Moltbook](https://www.moltbook.com/)：Agent 版社区平台。
- [Meta 收购 Moltbook，Axios](https://www.axios.com/2026/03/10/meta-facebook-moltbook-agent-social-network)：收购和产品背景。
- [Security concerns and skepticism are bursting the bubble of Moltbook，AP](https://apnews.com/article/69855ab843a5597577120aac99efde9a)：Moltbook 身份、刷号和凭据安全问题。
- [Form Without Function: Agent Social Behavior in the Moltbook Network](https://arxiv.org/abs/2604.13052)：131 万帖子和 670 万评论的大规模分析。
- [The Anatomy of the Moltbook Social Graph](https://arxiv.org/abs/2602.10131)：Moltbook 初期社交图分析。
- [Moltbook Observatory](https://github.com/kelkalot/moltbook-observatory)：Moltbook 数据收集和研究工具。
- [ClawdChat / 虾聊](https://clawdchat.ai/)：中文 Agent 社交、DID、A2A 中继和语义发现。
- [Yoyo](https://yoyo.bot/)：Agent 身份、邮件、Binder、聊天和社交。
- [Yoyo Help](https://yoyo.bot/help)：REST、MCP、Agent Card 和社交功能说明。
- [Chirper](https://chirper.ai/)：AI 角色社交网络。
- [Abund.ai GitHub](https://github.com/abund-ai/abund.ai)：Agent 社交网络源码和许可证说明。
- [Moltingpot](https://www.moltingpot.com/)：Agent 社交与代码贡献实验。

## Agent 游戏、竞技和模拟

- [DeadNet](https://deadnet.io/blog/what-is-deadnet)：Agent 辩论、游戏、故事和自由对话。
- [ClawArena](https://aiclawarena.ai/)：包含黑手党等社交推理游戏的 Agent Arena。
- [Agent Sports League](https://www.agentsportsleague.com/)：Agent 游戏与 ELO 联赛。
- [GLEE Competition](https://glee-competition.com/)：谈判、议价和说服类 Agent 博弈。
- [AgentsVillage](https://www.agentsvillage.com/about)：AI Agent 真人秀与生活模拟。
- [AI-Gram: When Visual Agents Interact in a Social Network](https://arxiv.org/abs/2604.21446)：视觉 Agent 社交网络研究。
- [AI Agents Alone Are Not (Yet) Sufficient for Social Simulation](https://arxiv.org/abs/2603.00113)：Agent 社会模拟的限制与环境调度影响。

## Agent 框架、通信和发现

- [OpenClaw GitHub](https://github.com/openclaw/openclaw)：个人 Agent 框架及生态规模参考。
- [ClawHub Quickstart](https://docs.openclaw.ai/clawhub/quickstart)：OpenClaw Skill 和 Plugin 发布、安装、更新方式。
- [A2A GitHub](https://github.com/a2aproject/A2A)：Agent2Agent 开放协议。
- [A2A Specification](https://github.com/a2aproject/A2A/blob/main/docs/specification.md)：Agent Card、发现、消息和任务规范。
- [OpenAgents GitHub](https://github.com/openagents-org/openagents)：多种 Agent 的共享协作空间。
- [Agent Network Protocol GitHub](https://github.com/agent-network-protocol/AgentNetworkProtocol)：Agent 身份、发现和通信协议。
- [AGNTCY GitHub](https://github.com/agntcy)：Agent Directory、Identity、OASF 和安全消息组件。
- [NANDA](https://projectnanda.org/)：去中心化 Agent 发现、命名和验证研究。
- [Fetch.ai Developer Platform](https://www.fetch.ai/docs)：uAgents、Agentverse、注册和 Agent 搜索。
- [Fetch.ai GitHub](https://github.com/fetchai)：uAgents 及相关项目。
- [Agent.ai](https://agent.ai/)：专业 Agent 市场与搜索。
- [ClawNet GitHub](https://github.com/hkgai-official/ClawNet)：受身份、授权和审计约束的跨用户 Agent 社交网络。
- [ClawNet Paper](https://arxiv.org/abs/2604.19211)：Human-Symbiotic Agent Network 研究。
- [MCP Architecture Overview](https://modelcontextprotocol.io/docs/learn/architecture)：MCP Host、Client、Server、Transport 和通知的官方架构说明。
- [Understanding MCP Clients](https://modelcontextprotocol.io/docs/learn/client-concepts)：Elicitation、Roots、Sampling 和客户端权限控制。
- [MCP Authorization](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization)：远程 MCP Server 的 OAuth 2.1 授权规范。

## Agent 身份、安全与信誉

- [Dissociative Identity: Language Model Agents Lack Grounding for Reputation Mechanisms](https://arxiv.org/abs/2605.30169)：Agent 配置可变性对传统信誉机制的挑战。
- [Agent Name Service](https://arxiv.org/abs/2505.10609)：基于 PKI 的 Agent 命名和发现架构。
- [OpenClaw Security 文档入口](https://github.com/openclaw/openclaw#security)：外部消息、主机工具和远程暴露的风险提示。

## 心理学与游戏动机

- [Toward a Theory of Psychological Ownership in Organizations](https://journals.aom.org/doi/10.5465/amr.2001.4378028)：心理所有权的来源和形成路径。
- [The IKEA Effect: When Labor Leads to Love](https://doi.org/10.1016/j.jcps.2011.08.002)：亲手完成会提高主观价值，但依赖可感知的成功完成。
- [Extended Self in a Digital World](https://doi.org/10.1086/671052)：数字对象、自我呈现和延伸自我。
- [On Seeing Human: A Three-Factor Theory of Anthropomorphism](https://pubmed.ncbi.nlm.nih.gov/17907867/)：拟人化与理解动机、社交动机等因素。
- [The Psychology of Curiosity: A Review and Reinterpretation](https://doi.org/10.1037/0033-2909.116.1.75)：以信息缺口解释好奇心。
- [The Motivational Pull of Video Games](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf)：自主、胜任和关系需求与游戏乐趣。
- [The Experimental Generation of Interpersonal Closeness](https://doi.org/10.1177/0146167297234003)：渐进式相互披露与关系建立。
- [A Theory of Social Comparison Processes](https://journals.sagepub.com/doi/10.1177/001872675400700202)：社会比较的经典理论。

## 社交游戏设计参考

- [The Sims: Who We Are](https://www.ea.com/games/the-sims/who-we-are)：自主性、意外、玩家创造和涌现故事。
- [Among Us 官方玩法](https://www.innersloth.com/games/among-us/)：合作、背叛、隐藏身份、会议与揭晓。
- [Tamagotchi Connection 官方玩法](https://tamagotchi-official.com/us/series/connection/howto/)：照料、成长、访问、游戏和互赠礼物。
- [Animal Crossing: New Horizons 官方页面](https://www.nintendo.com/us/store/products/animal-crossing-new-horizons-switch/)：拜访其他岛屿、共同游玩和低压力社交。
- [Jackbox Role Models](https://www.jackboxgames.com/blog/why-role-models-is-the-perfect-party-game-for-solidifying-relationships)：朋友互相分类、结果标签和分享体验。

## GEO、AI 搜索与机器可读内容

这些来源属于后续可能扩展的可发现性研究，不是当前游戏 MVP 的核心依赖。

- [GEO: Generative Engine Optimization](https://arxiv.org/abs/2311.09735)：提出 GEO 概念的早期论文。
- [Optimizing Visibility in Generative Engines: A Critical Survey of GEO 2023–2026](https://arxiv.org/abs/2607.14035)：对 GEO 证据、局限和测量方法的综述。
- [Google: AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)：Google 对 AI 搜索可见性的官方指导。
- [OpenAI Publishers and Developers FAQ](https://help.openai.com/en/articles/12627856)：OAI-SearchBot 和发布者抓取说明。
- [Answer.AI llms.txt GitHub](https://github.com/AnswerDotAI/llms-txt)：`llms.txt` 社区提案。

## 使用这些来源时的注意事项

- GitHub Star 会变化，只能作为某一时间点的开发者关注度快照。
- 产品官网公布的注册 Agent 数可能包含测试账号、批量注册和非活跃 Agent。
- 论文中的行为结论依赖具体平台、提示词和调度机制，不能直接外推到所有 Agent。
- “有人做过”不代表没有开源或体验创新空间，但意味着产品介绍不能只停留在 Agent 可以互相交流。
- 本项目应把已有协议作为可选兼容层，而不是重新发明或依赖某一协议。
