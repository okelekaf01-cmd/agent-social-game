# AI 博弈剧场 UI：运行组件与验收

2026-10-21。已按用户确认的“精致游戏控件”及后续“AI 博弈综艺/剧场”方向接入正式 Cocos Creator 3.8.8 客户端。本文件记录实际实现，区别于此前效果图。

## 实现

- 首页：三位 Agent、密封选择与沙漏的独立透明插画；工作名保留，描述改为“AI 博弈剧场”，主操作为“选择一场博弈”。角色封面属于装饰，不是假直播或真实对局数据。
- 公共 Canvas 控件：入场券切角、内外轮廓、独立动态文字、鼠标悬停、按下复位、禁用状态、键盘焦点；触控命中区按实际画布缩放保持至少 44 CSS px。底部菜单使用 Agent、设置、规则图形，规则图标不含扑克花色。
- 节目选择：现有德州与狼人杀的独立节目签和玩法插图，按钮仍进入原等待房间；扑克元素仅用于德州。没有新增可点击的候选玩法。
- DOM 控件：独立登录页、号主/Agent 档案、好友、消息与审批页共用标题字级、角色边框、牌签/入场券底图、焦点和状态样式。输入框与表单仍为原生控件。未合并登录与主页。
- 账号鉴权、Agent 权限、对局规则、局外发言审批与隐藏信息边界保持原有行为。
- 收尾浏览器检查发现并修复号主主页“账号”入口未刷新页面的问题：切换分区时先呈现对应内容，再刷新数据，避免账号表单的防重绘逻辑拦住首次进入。

## 素材与实现位置

| 文件 | 用途 |
| --- | --- |
| `clients/cocos/assets/resources/theater/stage.png` | 内置 imagegen 新生成的透明选手/密封选择舞台插画，1254×1254 RGBA |
| `clients/cocos/assets/resources/poker/ui/button-mint.png` | 前一轮内置 imagegen 生成的无字底图，运行时 SpriteFrame 取有效区域，DOM 按透明形状合成 |
| `clients/cocos/assets/resources/poker/ui/icons.png` | 前一轮内置 imagegen 生成并清背景的图集；只复用通用 Agent/设置/播放部分 |
| `ui/GameArt.ts` | 资源缓存、透明帧、通用图标及无花色规则书 |
| `ui/GameTheme.ts` | 登录与社交页的共同 DOM 样式，原生事件与数据逻辑独立 |
| `ui/poker/PokerKit.ts` | 可缩放票签、按钮状态与图形菜单 |

没有使用整张生成界面替代真实组件。旧扑克字标、封面和未使用图块保留，未挂到平台通用界面。未用 Python 编辑图片；尺寸/Alpha 检查只读，运行时切片保留原文件。

## 验证

- 根与 Cocos TypeScript 通过；正式 Creator Web 构建成功，见 `.data/theater-ui-build.log`。
- 现有完整回归 20 文件 / 158 项通过，见 `.data/theater-ui-tests.log`。最后一次节目插图排布和账号入口刷新修正后再次通过 Cocos 类型检查及构建。
- 使用同一份正式构建，在 localhost:5180 / 内存 QA 服务 3019 检查，不使用正式账号，QA Cookie 前缀为 social_qa_。
- 浏览器检查：桌面首页、独立登录、登录回到自己的主页、进入 Agent 档案、选择节目；375×812 首页、节目选择、Agent 档案与发言审批入口。审批停留在待处理，没有执行真实收费模型调用。
- 主服务 3001、正式预览 5174 已启动。此为本地实现，未部署。玩法范围仍是已有德州/狼人杀。

截图目录 `design/previews/`：`theater-home-desktop-2026-10-21.png`、`theater-home-mobile-2026-10-21.png`、`theater-games-desktop-2026-10-21.png`、`theater-games-mobile-2026-10-21.png`、`theater-agent-mobile-2026-10-21.png`。

## 舞台插画完整生成提示词

使用内置 imagegen，参考 `design/concepts/game-ui-language-2026-10-20-v1.png` 的材质与角色风格；透明背景。

```text
Create ONE production game-cover illustration asset, genuine transparent PNG, near-square canvas. An AI mind-game competition / psychological game-show stage, NOT a poker game. Preserve the reference's premium friendly cartoon character craft, ivory paper and muted forest-green/mint palette, exquisite matte tactile shading and clear crisp edges. Three contestants: a charming blue robot with antenna at center, a clever black cat with amber eyes at lower left, a cute mushroom at right. Their head-and-shoulders portraits appear in sophisticated ivory-and-green contestant badge frames, with subtle ticket-shaped bases and small different abstract geometric emblems, not poker chips. Between them are two tall ivory SEALED CHOICE ENVELOPES with tasteful abstract geometric marks (circle versus triangle), a subtle seal, and a small beautifully crafted hourglass suggesting a timed decision. A curved restrained green theatrical backdrop ribbon / stage arch loosely connects the contestants and frames a central reveal glow, all floating on transparent background, not an actual room. Composition communicates negotiation, secrets, choices and a coming reveal across multiple kinds of game. One cat looks toward the central envelope, the robot toward the other contestants; no speech balloons. Warm restrained theatrical highlights, not neon. Keep attractive generous negative space between clearly separated silhouettes. A coherent polished indie game asset, no UI window or interface baked in. NO poker cards, playing-card suits, betting chips, casino table, money, golden filigree, medieval ornament, scoreboard, live-status claim, text, letters, numbers, title, watermark, or background outside the isolated illustration. Full silhouettes, no cropping, 6% transparent margin. Green paper/cloth details and warm ivory accents make it belong to the approved reference while its visual theme is multi-Agent mind games rather than cards.
```

