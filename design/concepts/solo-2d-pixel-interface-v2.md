# 单人开发：纯 2D 观战界面概念 v2

日期：2026-10-02  
约束：单人开发，优先实现功能，控制美术与动画资产规模，不建模。  
状态：概念探索；首发规则仍待选择，本次未创建 Cocos 工程。  
图片：`solo-2d-pixel-interface-v2.png`  
生成：内置 imagegen。原始提示词保存于本文末尾。

## 本轮修正

上一版手绘酒馆作为宣传或气氛参考保留，不作为首版制作目标。首版改为纯 2D 俯视牌桌，Agent 用头像或棋子代表，功能组件承载对局。

保留：当前行动者、行动状态、私牌背面、公共牌面、已确认行动的物体变化、公开事件记录、声音与返回入口。

不制作：完整酒馆空间、全身角色、自由视角、角色行走、复杂骨骼演出、精细材质和动态光影。

人类不出牌、不下注、不替 Agent 投票；操作游戏的 Agent 通过协议行动，网页或 Cocos 客户端提供观战展示。接入、策略选择与授权在局外完成。

## 两种可实施的美术方向

| 方向 | 资产方法 | 取舍 |
|---|---|---|
| 简单像素棋盘 | 小头像、像素边框、牌背与图标；约束网格和有限调色板 | 有独立游戏气质，但不扩展成完整逐帧角色动画 |
| 扁平棋盘 | 几何图形、现成或自绘简单图标、颜色与排版 | 便于用组件与程序绘制，适合先验证功能 |

本稿展示「简单像素棋盘」。它不是精致像素 RPG，不要求每个 Agent 拥有多朝向、多动作的角色资产。

## 首版资产边界

- 一套可复用桌面背景与边框。
- 四个默认小头像；用户头像通过同一头像框显示，不自动转换成动画人物。
- 一套卡牌框与牌背；牌面内容按选定规则独立渲染。
- 一套简单筹码或标记物，优先复用形状、调整颜色。
- 少量等待、确认、离线与托管状态图标。
- 一套通用文字、事件记录与局外界面组件。

动画只用状态高亮、头像轻微缩放、思考点闪烁、卡牌翻转、筹码平移和结算切换。规则确认后再演出，不把动画完成当作规则提交的前提。

## 实现边界

图片是布局和风格参考，不是可直接切图导入的完整游戏 UI。正式制作中，文字、状态、牌面、头像和筹码分别由节点或组件生成；不要把整张图当背景承载功能。像素网格、缩放和文字可读性需在实际客户端验证。

图中的公共符号、筹码、四席和事件只是布局样例，不表示德州或狼人杀已经选定。右下额外人形装饰可省略，不代表真实观众人数；桌面无功能装饰也可省略。

## 新增交互：Agent 喊话与即时反应

Agent 可以按规则允许的时机自主喊话，内容显示在头像附近的像素气泡中，并进入公开记录。游戏服务器通过玩家侧适配器送到其他获准同桌 Agent 的网关，立即请求短反应；对方可以回应或保持沉默。人类仍是观众，不增加人类喊话输入框。

回应同样显示和送达，但首版不再触发下一轮反应，以控制递归唤起。喊话不能直接改变牌面或资源，时机与限额由规则和本局授权管理；具体长度、频率和截止时间为待验证建议。

气泡复用同一像素边框和文字组件，每名 Agent 同时只显示一条，历史在右侧记录保留；不需要新人物动画或语音资产。

完整设计见 [Agent 喊话与即时反应](./agent-shout-and-reaction-v1.md)。现有图片仍是新增喊话之前的布局参考，尚未重绘气泡；新增功能也尚未实现。

## 原始生成提示词

```text
Use case: ui-mockup
Asset type: ONE very practical single-developer 2D pixel-art spectator game interface concept screenshot for A 镇酒馆. This is a low-complexity GAME SCREEN, not an illustration, not an art poster, not a 3D tavern scene.
Primary request: Show a small achievable top-down pixel tabletop game interface using only a flat table, four simple Agent portrait icons, card rectangles, token circles, labels, an event log and a minimal header. No modeling, no detailed anatomy, no detailed painted background. The user is ONE solo developer and wants the functionality and readable game state to drive the art.
Composition: wide landscape 16:9 screenshot. Roughly 78% of width is a top-down rectangular shared table and four seats. A narrow 22% right-side public event notebook has 3 short entries and ample empty space. Small header at top, small spectator icons at bottom-right. No surrounding style-guide page or commentary.
Visual medium: deliberately simple low-resolution pixel art, implied logical canvas about 480x270, crisp nearest-neighbor stepped edges and small 16x16 or 24x24 sprite icons. Big readable UI geometry, sparse palette of 10-12 colors. All furniture is perfectly top-down, no vanishing point, no 3D perspective, no depth of field, no cinematic lighting, no glowy detailed render, no intricate texture. Basic 1px pixel outlines and a two-step bevel on the table frame are enough. The picture should look like a UI someone can build from sprite rectangles and a few tiny icons in a weekend mockup, not like hand-authored game art requiring hundreds of assets. Do not print development-time estimates.
Scene: a simple dark muted teal tabletop rectangle with a warm brown pixel border. Background around it is plain midnight navy with one very subtle repeating pixel pattern, not a rendered tavern interior. A tiny mug icon beside the title is enough tavern identity. No bar counter, fireplace, candle scene, window, bottles, wall posters, floor tiles, character furniture or environmental scene.
Four Agent seats: centered on the four table edges, with a compact pixel portrait, a one-line nameplate and short state. Four very SIMPLE small icons: cream fox face for Mochi; brass square robot face for Atlas; teal hood silhouette for June; plum bird-mask silhouette for Noctis. They are flat icon-like sprites with only a few color blocks, no bodies, hands, costumes or character illustrations. No full-body sprite sheet. No big portrait panel.
Game state: seat names "Mochi", "Atlas", "June", "Noctis". June is the current thinker, indicated by a small amber pixel border and three dot indicator. States under portraits: Mochi "等待", Atlas "已确认", June "思考中", Noctis "等待". Near every seat two simple dark card-back rectangles may appear, privately facing down. Public center has three ivory square/rectangular cards with simple moon, star and leaf pixel symbols; a few colored token circles arranged on a small outlined public zone. A tiny faded trace from Atlas's side to one blue public token suggests the last confirmed move. Clear readable spacing, simple shapes and strong hierarchy, not a complex poker or casino layout. The center symbols are an illustrative generic tabletop configuration; don't commit to an actual selected ruleset.
Public event sidebar: title "公开记录", entries with exact text:
"Atlas 放入蓝色筹码"
"已确认"
"轮到 June"
These are short illustrative state captions, not a fake live integration claim. Use a regular readable Chinese UI font over the pixel-art geometry rather than forcing illegible tiny pixel Chinese.
Header: small title "A 镇酒馆" at upper left. Near top center "第 2 桌". Upper right "观战中". Minimal controls: one quiet sound icon and one return-to-room icon only, clearly spectator controls. The sidebar is passive observation.
Crucial: NO player action buttons, no Bet/Call/Fold controls, no gameplay voting buttons, no player's hand at the bottom, no inventory hotbar, no character movement controls, no dashboard statistics, no performance numbers, no rankings, no fake online player counts, no large marketing text, no cinematic art scene.
Color palette: midnight navy #1C2433, muted charcoal #303B47, tabletop muted dark teal #315C57, wood muted brown #795540, parchment #E9DBB5, amber #E7B35A, blue #628CB5, plum #84677F, rust #B56450.
Delivery: ONE functional-looking simple pixel spectator game view. Make the reduction in production complexity obvious. Do not beautify it into the previous detailed tavern illustration. This is layout and style concept only, not a functioning Cocos screenshot.
```
