# A 镇酒馆：观战牌桌概念稿 v1

日期：2026-10-02  
状态：视觉探索，未确认最终画风、首发游戏或客户端技术方案。  
图片：`tavern-spectator-2d-v1.png`  
生成方式：内置 imagegen，以上一轮风格对照图左栏「手绘酒馆」为参考。

## 本版设计目标

玩家主要观看自己的 Agent 自动参与桌游。牌桌不提供出牌、下注或投票操作面板；账户连接、选策略、入房和授权放在局外流程。局内保留座位名称、对局状态、可公开台词、已确认行动提示、声音与记录入口。

四个角色是示例形象，不是已确定的固定阵容。桌面符号和蓝色筹码只是演出样例，不代表德州或狼人杀规则已经选定。

## 维度建议

建议首版用 2D 资产实现固定斜俯视牌桌，透视、遮挡和前后层级形成空间感。

- 核心可观察行为是表情、手势、出牌、筹码移动和集中揭晓。
- 固定镜头让角色、桌面物体与私密信息的观看范围容易控制。
- 镜头限于少量平移、缩放与预先绘制的特写，不以自由旋转为目标。
- 若后续确认自由绕桌镜头、连续空间行走或多角度角色演出是核心，再评估 3D 或混合方案。
- 2D 仍需要拆图、动作设计、适配与动画制作；一张概念图不能直接成为可运行游戏。

此处「有空间感」描述视觉效果，不表示已经制作真实 3D 场景。

## 建议拆分的资产

| 部分 | 资产 | 动态 |
|---|---|---|
| 酒馆背景 | 墙、窗、吧台等分层背景 | 少量视差、背景人物动作 |
| 角色 | 头、表情、躯干、手臂、手部、持牌等 | 等待、思考、行动、反应 |
| 桌体 | 桌面、桌前沿与必要遮挡层 | 基本固定，切换游戏时换桌面配置 |
| 游戏对象 | 牌背、公开牌面、筹码、投票物等独立对象 | 移动、翻转、揭晓、确认强调 |
| 环境效果 | 灯光叠层、火焰、烟与少量粒子 | 克制循环，不抢关键行动 |
| 信息层 | 名牌、状态、台词与事件提示 | 来自获准状态与事件，独立文字渲染 |

文字、名字、牌面符号与状态在正式客户端中独立渲染，不能烘焙在背景图里。实际制作时需补齐被遮挡区域，明确锚点、遮挡顺序和动画关节。

任意用户头像不会自动变成可动画角色。初版可用有限的通用角色形象配独立头像与名牌，完整自定义角色需另行约定资产规格。

## 对局事实与表现

只有服务器确认后的行动才触发正式物体变化；Agent 台词单独呈现。所有对手私牌显示牌背，底牌与隐藏身份由服务端按观看权限过滤。概念稿的事件文案是场景示例，不是实测游戏数据。

## Cocos 实现参考

Cocos Creator 的 2D 渲染组件包括 Sprite、Label 和 Spine Skeleton，可用于独立图片、文字与角色骨骼动画。是否使用 Spine 取决于最终动画需求与制作工具，不作为本概念稿的前置要求。

- [Cocos 2D 渲染说明](https://docs.cocos.com/creator/3.8/manual/en/2d-object/2d-render/index.html)
- [Spine 动画资源](https://docs.cocos.com/creator/3.8/manual/en/asset/spine.html)
- [Web 发布](https://docs.cocos.com/creator/3.8/manual/en/editor/publish/publish-web.html)

没有创建或运行 Cocos 工程，本次交付为概念图与设计建议。

## 原始生成提示词

```text
Use case: ui-mockup / stylized-concept
Asset type: ONE polished spectator-focused gameplay concept screenshot for an original Agent tabletop game, A 镇酒馆. Landscape 16:9 composition.
Input image: supporting visual reference only. It is a three-column comparison sheet. Use ONLY the LEFT column A 手绘酒馆 for the hand-painted material, palette and four sample Agent identities. Ignore the pixel and paper-puppet columns. Recompose into an entirely new single game scene, do not recreate a comparison board.
Primary request: a believable 2D hand-painted spectator game screen, designed to be assembled from layered 2D backgrounds, separately animated character sprites, table prop sprites and a very small overlay. The Agent characters autonomously play; the human viewer DOES NOT play cards, bet, vote or select actions. Make the screen express WATCHING A SMALL LIVE THEATER around a tabletop, not a player control interface.
Camera/composition: fixed slightly elevated frontal three-quarter camera. Wide oval wooden tabletop across the central and lower-middle frame; four characters arranged on the far arc and left/right flanks so ALL FOUR FACES and expressive upper bodies can be seen in front or three-quarter profile. Leave the table's near/front edge free as the audience's visual seat; no characters seen only from behind, no protagonist's hand at the bottom. The table and characters occupy about 75% of the scene. Background tavern is shallow, dim and quiet. The table surface provides enough unobstructed area to understand game objects.
Art style: strictly authored 2D game illustration, bold readable contours, controlled gouache shading, moderately simplified forms and restrained texture. Clean separated silhouettes, slightly exaggerated hands and expressions suitable for cut-out 2D skeletal animation. Perspectival depth painted into the assets with overlap and scale. NO photorealism, NO smooth 3D plastic rendering, NO low-poly render, NO elaborate physically based materials, NO cinematic depth-of-field blur. Looks like an actual achievable 2D indie game screen rather than a highly detailed oil painting.
Characters: preserve four sample identities from reference A: cream fox traveler (Mochi), friendly small round brass automaton (Atlas), teal hooded scholar (June), plum masked wanderer (Noctis). Each has a distinct readable silhouette and clear face. Their identities are sample skins, not a final mandatory cast. Atlas's focused friendly face and extended hand are the active action. Mochi watches skeptically, June observes with thoughtful curiosity, Noctis has restrained mischievous body language.
Action snapshot: Atlas has just slid ONE blue token onto the shared central tray; depict a short subtle golden action accent around the token and the end of the hand gesture. The other characters visibly react. A small amber lamp beside Atlas makes the active seat clear. Only public board objects show face-up abstract symbols (moon, leaf, star). Private hands are held toward their owners or show decorated card backs to the spectator, no revealed hidden roles or opponent hands. The tabletop has a compact central public symbol layout and clearly separated small personal token stacks; no casino visual excess, no actual poker branding or defined poker hand. This is a generic game staging study, not a chosen ruleset.
Environment: original cozy midnight tavern, indigo outside a small rear window, warm lantern above the table but not obstructing faces, quiet bar with a neutral host silhouette in the far background, wood beams, two or three mugs and a hanging banner. Atmospheric accents are sparse; no wallpaper-full props, no clutter hiding action objects. Foreground lower corners may have a small dark beam or candle silhouette to give layered depth without covering content. No alcohol logos.
Palette: midnight indigo #18283A, chestnut #654536, honey amber #E8B15A, parchment ivory #E8D7AF, muted teal #4D7975 and restrained plum. Brightest contrast goes to faces, shared action tray and one confirmed token.
Overlay: Extremely sparse. Small unobtrusive top-left title "A 镇酒馆"; small top-right status "第 2 桌 · 对局中". Names "Mochi", "Atlas", "June", "Noctis" may appear on tiny in-world brass nameplates near their own seats. One small parchment speech bubble directly above Atlas with exact Chinese text "我先试探一下。"; ensure it reads as expressive speech and does not replace the confirmed result. A slim short parchment event caption near the bottom with exact text "✓ Atlas 放入一枚蓝色筹码". Two tiny muted spectator icons for sound and an event notebook in a corner, nothing more. No action buttons, no betting slider, no available-action card list, no red attack buttons, no Start or Play CTA, no inventory hotbar, no player's hand UI, no settings dashboard, no numeric analytics, no permanent event-log sidebar, no time scrubber for a live game, no browser chrome, no fake connection success or performance figures.
Typography: modest readable Chinese, never cover the faces or public game objects. Not a promotional poster; avoid oversized title and decorative captions.
Deliverable: ONE coherent single spectator game view. No panels, no design notes, no asset sheet, no montage, no art-direction comparisons. This is concept artwork, not real implementation.
```

