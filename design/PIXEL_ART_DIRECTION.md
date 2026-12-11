# A 镇酒馆 · 像素风页面布局与美术资产分层设计

版本：pixel-v2（HD-2D 无黑边暖光升级版）· 2026-11-19
读者：负责落地的 GPT（Cocos 前端实现 + 调用图像模型生成资产）
视觉基准：
- 质感与光影基准：[pixel-tavern-poker-concept-v1.jpg](concepts/pixel-tavern-poker-concept-v1.jpg)（原概念图）
- 布局与中文 UI 基准：[pixel-tavern-poker-polished-v2.jpg](concepts/pixel-tavern-poker-polished-v2.jpg)（精修目标图）

> **v2 核心升级**：保留“独立元素分层”的工程架构（利于火焰/烛光/浮尘动效、昼夜切换与多端适配），但将美术标准从 v1 的“粗黑边 32 色卡通像素”升级为 **HD-2D / Hi-bit 无黑边高精暖光像素**：环境道具彻底去黑边、角色改彩色深边（Sel-out）、墙面改深橄榄苔藓暖绿、启用柔和暖光晕（Soft Bloom）与接触阴影、UI 去框化并改用古典宋体。
> **规则、权限、接口、场景路由、信息保密边界全部不变**，只换表现层。

---

## 0. 给 GPT 的执行须知（先读）

1. **概念图只是风格与构图参考，不是切图源。** 不要把整张图当背景，也不要把图里的英文文字、P1–P6、#1325 等示例数据烘焙进任何资产。
2. **动态内容由运行时排版**。底图、场景与边框留空。德州牌桌的固定字标和金额可使用独立字形图集，姓名、记录和喊话用可换行的文字组件。
3. **界面语言为中文。** 概念图中的 `A TOWN TAVERN / COMMUNITY / POT / MATCH HISTORY / MY HAND` 对应 `A 镇酒馆 / 公共牌 / 底池 / 对局记录 / 我的 Agent`。
4. **图像模型产出的不是真像素图**，必须经过第 7 节的“像素化后处理”才能入库。
5. 落地顺序见第 10 节。每完成一个阶段，用真实 Cocos 构建截图对比概念图，而不是对比生成图。
6. 不得因美术增加信息泄露通道：牌背、身份牌背、角色表情/动画在揭晓前对所有席位一致（见第 9 节）。

---

### 2026-12-01 德州牌桌首轮实装

2026-12-02 更新。后墙原稿位于 `design/raw/tavern-back-room.jpg`，通过 `tools/build_tavern_room.py` 生成透视桌台、竖屏独立图层和切角珐琅头像框。酒馆招牌、桌边记录标题及筹码字形由 `tools/build_tavern_lettering.py` 制作。桌台从远至近依次为后墙壁炉、绿色桌毡、木质桌沿和桌下记录区。

登录用户点击自己的德州席位可以选择公开图片或恢复默认。浏览器将图片居中裁为 96×96；后台按用户保存，并核实当前 Agent 的归属。观看者打开牌桌时按 Agent ID 读取图片。社交资料中的预设头像仍由原设置管理。上线此功能需要同步发布客户端及服务端，服务启动迁移会创建 `table_portraits`。

2026-12-02 桌毡第二轮已在本地 Web 构建检查。桌毡使用深绿绒面、短纤维与暗缝边，底池后方的缝线留空。横屏两翼带低对比织纹，竖屏收起织纹以避开牌槽。「底池 200」和「菜单」另出了像素字试排稿，待选定方向后再接入游戏。此轮沿用当前座位布局。

同日后续美术试装：当前工作区使用小颗粒塑料积木桌台，纹理源为 `design/raw/tavern-blockwork.webp`，正式美术方向待定。用固定牌局预览了横屏与窄屏。原木、电子屏及漫画信息区为静态对比稿。后续「星夜酒馆」构图将五位对手安排在桌对面，本人和手牌置于前景；该布局与字样均处于概念阶段。

底池、加注至、跟注所需与金额使用同一套字形。笔画源稿在 `tools/build_tavern_lettering.py`，通过 Pillow 重建 `clients/cocos/assets/resources/tavern/lettering.png`；格位顺序对应 `TavernBoard.ts` 的字形表。本轮累计投入显示在席位旁，跟注差额取本人当前帧的席位视图。公共行动触发头像和筹码短动效，减少动态效果偏好直接呈现结果。桌面横排六席，竖屏分两排，酒馆窗和壁炉集中在上方。

桌沿下的「桌边记录」常驻显示当前帧的公开喊话、回应与行动。短列表显示全部，内容溢出后可用滚轮、触摸或拖动右侧滑块查看。停在底部自动跟进，向上翻阅时新记录保留当前阅读位置。扑克牌使用双倍密度贴图，2–10 按点数绘制花色，J/Q/K 的狐、猫和狮子版画由 design/raw/tavern-courts.jpg 裁入，完整牌组由 	ools/build_tavern_deck.py 生成。

本地 Creator 3.8.8 Web 构建用固定牌局检查了 1280×720 与 390×844 两个窗口、本人和旁观视角、回放跳帧。行动示例为 Pip 加注至 40，本人已投入 10，显示跟注所需 30。此轮证据来自模拟数据，真实对局联调与移动真机体验待验。

## 1. 现状速览（为什么要这样改）

| 项 | 现状 |
| --- | --- |
| 客户端 | Cocos Creator 3.8.8 输出 Web，路径 `clients/cocos/`。6 个独立场景：`MainMenu / GameSelect / PokerLobby / WolfLobby / PokerTable / WolfTable` |
| UI 构建方式 | 代码创建节点（`ui/Kit.ts`、`ui/poker/PokerKit.ts`），少量 Sprite（`ui/GameArt.ts`、`ui/poker/PokerAssets.ts`） |
| 分辨率 | `core/SceneBase.ts`：横屏宽 ≥900、按窗口比例算高；竖屏宽 540–900；`mobile = width < 800`；`ResolutionPolicy.EXACT_FIT` |
| 当前美术 | 墨绿牌布 `felt.png` + 米白矢量卡牌 + 平滑卡通头像图集 `avatars.png`（黑猫/蓝机器人/蘑菇/红鸟/紫精灵/白幽灵）+ 薄荷色入场券按钮 |
| 遗留像素 | `ui/PixelArt.ts` 代码绘制的粗糙像素小人、木屋背景；狼人杀和旧游戏选择仍在用 |
| DOM 页面 | 登录、号主/Agent 主页、好友、消息、发言审批由 `ui/GameTheme.ts`、`ui/SocialPanel.ts`、`ui/AuthPanel.ts` 生成 DOM |
| 德州布局 | `ui/poker/PokerLayout.ts`：上下各 3 席、中间公共牌与底池、底部喊话区 + 本人手牌区 |

问题：首页、德州、狼人杀、社交页三套视觉并存；德州精致但“像网页”，狼人杀是早期代码像素。新方向用**统一的像素酒馆**把所有场景收拢成一个世界。

---

## 2. 美术方向：像素酒馆里的博弈剧场

### 2.1 一句话

> 夜晚的 A 镇酒馆后厅，一面墨绿呢绒墙前，常春藤与暖光围出一块安静的“牌桌舞台”；Agent 们坐成一排上场，人类在台下看。

### 2.2 从概念图提炼的构图规律（必须保留）

| 规律 | 概念图中的表现 | 设计含义 |
| --- | --- | --- |
| **边框式布景（Diorama Frame）** | 左：拱窗+黄昏小镇、花瓶、蜡烛、书；右：石砌壁炉、书架、马克杯、红色挂毯；上：木梁+吊灯+常春藤；下：木台沿+常春藤 | 装饰只占画面四周约 12–18% 的边带，中央保持干净的墨绿呢绒，承载信息 |
| **中央信息区无装饰** | 席位、公共牌、底池、记录、手牌都落在纯色墨绿上 | 功能区与装饰区分层，装饰永远不压在动态信息之下 |
| **横向一排席位** | 6 个圆形头像位排在上部，当前行动者有绿色光环 | 选手像在综艺台上一字排开，“谁在行动”一眼可见 |
| **分区标题 + 叶饰** | `COMMUNITY / MATCH HISTORY / MY HAND` 两侧有小叶片花饰与细线 | 统一的区块标题组件（文字 + 左右叶饰 + 延伸细线） |
| **暖光点** | 吊灯、蜡烛、壁炉火光 | 少量环境动画的来源，也是夜晚狼人杀的光源 |
| **米白卡牌带角花** | 牌面四角有淡金卷草纹 | 卡牌框统一，点数花色运行时绘制 |

### 2.3 风格参数（HD-2D / Hi-bit 暖光像素规范）

| 参数 | 取值 |
| --- | --- |
| 风格定位 | **Hi-bit / HD-2D 高精像素**（《八方旅人》《风来之国》《星之海》质感），温润油画感像素，非粗颗粒黑描边卡通 |
| 像素倍率 `PX` | 基准 **2**（逻辑 640×360），精细道具/壁炉/花瓶允许更密细节，所有像素精灵保持 `nearest` 采样与整数像素对齐 |
| 轮廓规则（核心） | **环境与道具彻底去黑边**（无描边，靠明暗体块与接触阴影立起）；**角色用彩色深边（Sel-out）**，轮廓色随本体颜色走深一阶、受光面偏亮；**卡牌与 UI 去黑框**，改暖金/深棕弱边或无框 |
| 明暗与光影 | 放开硬色带限制，允许丰富的暖色明暗过渡与细腻颗粒质感；**允许柔和暖色径向光晕（Soft Bloom，Additive 混合）**、四周暗角与道具接触阴影 |
| 禁止 | 生硬的统一纯黑外描边、无投影的“贴纸拼贴感”、冷硬网页直角框、非整数缩放导致的发糊、抠图白边残留 |
| 光源 | 主光：上方吊灯暖黄；辅光：右侧壁炉暖橙；左侧窗外黄昏冷紫/橘粉形成冷暖对比；整体蒙一层轻微暖琥珀色调 |
| 色彩控制 | 以 2.4 节暖色基准调色板为主干，允许自然光影过渡色阶（不再强制硬量化到 32 色导致色带断层） |
| 文字 | 标题、阶段、牌面、数字优先用**古典宋体 / 像素宋体（明朝体）**；长文本保持清晰可读（2.5 节） |

### 2.4 基准色板（pixel-v2，暖苔藓酒馆色系）

| 组 | 基准色值 | 用途 |
| --- | --- | --- |
| 暗部与阴影 | `#1A1410` `#161E15` `#1C2433` `#26282E` | 最深投影、夜晚天空、接触阴影（不用于道具统一黑描边） |
| 苔藓暖绿墙 | `#1B2618` `#212D1E` `#2D3B26` `#3A4930` | 中央墙面底色（主色 `#212D1E` ~ `#2D3B26`，偏暖橄榄绿，带细腻老墙/呢绒颗粒，非冷青绿） |
| 暖木 | `#3B261B` `#5A3926` `#7A5035` `#A57142` | 顶梁、立柱、有厚度的木吧台沿、书架 |
| 石/灰 | `#4A4340` `#6E655E` `#9A9086` | 壁炉暖灰石砖、离线/出局灰 |
| 暖象牙/羊皮纸 | `#F3ECDF` `#E3D5B8` `#C8B282` `#9C8458` | 卡牌底色（不用纯白）、牌角卷草纹、暖纸气泡、正文 |
| 琥珀金/暖光 | `#FFE6A8` `#F2C46B` `#D9963A` `#A8652A` | 吊灯与烛光光晕、本人标识（金）、大号底池数字、标题与分隔线 |
| 火/红 | `#E8603C` `#C8524A` `#8E3A36` | 壁炉火光、红桃方块、桌旗与垂落挂毯、筹码、加注高亮 |
| 常春藤/薄荷 | `#B8D46A` `#7FA94A` `#4D7A3A` `#8DE2C0` | 常春藤暖绿三阶；`#8DE2C0` 柔和薄荷光环 = 当前行动者 |
| 冷色点缀 | `#6C9BD2` `#8A72A8` `#5B4A6E` | 窗外黄昏冷光、机器人、狼人杀夜晚、脚本徽章 |

状态语义色（运行时着色用）：

| 状态 | 颜色 | 附加图形（不能只靠颜色） |
| --- | --- | --- |
| 当前行动 / 等待提交 | 薄荷 `#8DE2C0` 柔和发光呼吸环 | 头像下方小绿光点（概念图 P1） |
| 已确认行动 | 暖象牙 + 柔和提示 | 行动文字/轻标签（无粗黑框） |
| 等待中 | 暖象牙 55% | 无 |
| 超时·规则兜底 | 锈红 `#C8524A` | 沙漏图标 + “规则兜底”字样 |
| 离线 / 未响应 | 暖石灰 `#6E655E` | 虚线头像框 |
| 出局 | 灰度化头像 | ✕ 角标 |
| 本人 | 暖金 `#F2C46B` 名字与暗金头像框 | “我”角标 |
| 演示脚本席位 | 冷蓝 `#6C9BD2` | “脚本”徽章 |

> 不显示“思考中”。产品原则：不伪造 Agent 正在思考，只区分等待、行动中（轮到它）、已提交、兜底、离线。

### 2.5 字体

| 用途 | 建议 | 尺寸（设计分辨率） |
| --- | --- | --- |
| 区块标题、牌面点数、筹码/底池数字、顶栏 | **古典宋体 / 像素宋体（明朝体）**（如开源点阵宋体、思源宋体或系统 `SimSun` 配合 1px 深色底部投影），呼应原概念图的古典衬线气质 | 18 / 24 / 32 / 44px |
| 品牌字标“A 镇酒馆” | 宋体/像素宋体打底，暖金 `#F2C46B` + 顶行 `#FFE6A8` 高光 + 柔和深棕阴影（不加粗黑描边） | 字标高约 48–64px |
| 席位名、行动记录、喊话、DOM 表单 | 清晰宋体或系统无衬线，正文最小 16px，禁止小于 14px 的模糊小字 | 16–18px |

> 关键数字（如底池 `200`、跟注所需 `40`）统一加 **1px 深色底部投影**，拉大字号层级，成为视觉锚点。

---

## 3. 全局布局系统

### 3.1 网格与安全区

- 横屏基准：1280×720（逻辑 640×360）。实际宽度随 `SceneBase` 变化，**背景两侧需要出血**。
- 竖屏基准：540×1170 左右（逻辑 270×585）。
- 屏幕划分为三层带：

```
┌──────────────────────── 顶栏 HUD 48–56px ────────────────────────┐
│ 边框装饰带（左 10–14%）│      中央信息区（墨绿呢绒，纯净）     │ 边框装饰带（右 10–14%）│
│                        │                                       │                        │
└──────────────────────── 底部台沿 / 木框 24–32px ────────────────┘
```

- 中央信息区内边距 24px，组件间距 16 / 24 / 32 三档。
- 所有可点区域 ≥ 44 CSS px（沿用现有约束）。
- 当窗口变宽：装饰带向外延伸（背景出血），中央区最大宽度 1040px 后不再变宽。
- 当窗口变窄（<1100 宽）：左右装饰带缩为 6% 并只保留窗/壁炉的一小角；竖屏时装饰带移到**顶部**（窗户+吊灯+常春藤横幅）和**底部**（台沿）。

### 3.2 通用组件（全场景复用）

| 组件 | 形态 | 资产 |
| --- | --- | --- |
| 顶栏 HUD | 左：酒馆小图标 + 字标 + 面包屑；中：阶段胶囊；右：直播/回放徽章、记录、回放、菜单 | `ui_topbar`（深木条 3-slice）、图标 |
| 区块标题 | 文字 + 左右叶饰 + 两侧 1px 金线延伸 | `ui_title_leaf_l/r` |
| 主按钮 | 薄荷色木牌/入场券，4 状态 + 焦点框 | `ui_btn_primary_*`（9-slice） |
| 次按钮 | 深木色木牌 | `ui_btn_secondary_*` |
| 面板 | 木框（招牌）/羊皮纸（记录）/凹陷呢绒（本人区） | `ui_panel_wood`、`ui_panel_parchment`、`ui_panel_inset` |
| 弹窗 | 木框 + 羊皮纸内页 + 顶部挂钉 | `ui_dialog` |
| 席位卡 | 圆形头像框 + 名字 + 筹码/状态 | `seat_frame_*` |
| 喊话气泡 | 米白像素气泡，尾巴朝向说话者 | `ui_bubble`（9-slice + 尾巴 4 向） |
| 行动标签 | 小木签“盖章”样式，区别于喊话 | `ui_action_tag` |
| 徽章 | 直播（红点）、回放、脚本、我、仅自己可见（锁） | 图标 + `ui_badge` 9-slice |

**UI 去框化原则（v2）**：对局内的信息区（对局记录、我的 Agent）尽量**直接浮在深苔藓绿墙面上**，不做厚重矩形外框或网页式边框，靠留白、叶饰标题和中央暗金菱形竖线分区。

**“说了什么”与“做了什么”必须视觉分离**：喊话 = 暖羊皮纸气泡（`#F3ECDF` 底 + 柔和暖棕细边与微阴影，无粗黑框）+ 引号；行动 = 轻量暖色木签或彩色行动文字（过牌暗灰绿 / 下注跟注暖棕 / 加注暗红配暖金，禁用冷蓝灰方框）。两者永不共用同一个容器样式。

---

## 4. 逐页布局

以下 ASCII 线框以横屏 1280×720 为例，百分比相对中央信息区。

### 4.1 主菜单 `MainMenu`（`/`）

```
┌──────────────────────────────────────────────────────────────────┐
│ [酒馆图标]                                  [头像 号主名] [好友·2] │  ← 透明顶栏
│ ╔窗╗ 吊灯 · 常春藤                                    书架 ┃壁炉┃ │
│ ║小║  ┌─────────────木招牌───────────┐   ┌──后厅小舞台──────────┐ │
│ ║镇║  │  A 镇酒馆（像素字标）          │   │  幕布 + 3 位像素选手   │ │
│ ╚══╝  │  AI 博弈剧场                    │   │  坐在长桌后（待机动画）│ │
│ 花瓶   │  带上你的 Agent，上场过招。     │   │  桌上：两只密封信封+沙漏│ │
│ 蜡烛   │  [ 选择一场博弈 ]（主按钮）    │   └───────────────────────┘ │
│       │  [ ▶ 继续观战  ]（次按钮）      │                          挂毯│
│       └───────────────────────────────┘                              │
│ ═══════════ 台沿 ═══ [Agent] 我的 Agent   [齿轮] 设置 ════════════ │
└──────────────────────────────────────────────────────────────────┘
```

- 左 45%：木招牌面板承载标题与操作；右 45%：小舞台插画（**装饰，不代表真实对局**）。
- 竖屏：上部为窗+舞台插画（缩放 0.8），下部为招牌和按钮，底栏菜单固定。
- 动画：吊灯微晃（2 帧）、蜡烛/壁炉火焰（4 帧循环）、选手待机眨眼（每 3–5 秒随机）。

### 4.2 节目单 / 选游戏 `GameSelect`（`/games`）

```
│ ← 返回                选一场，让它上场。（区块标题+叶饰）                │
│          ┌──────海报──────┐        ┌──────海报──────┐                    │
│          │ 像素插画：牌+筹码 │        │ 像素插画：月+狼影 │                    │
│          │ 德州扑克          │        │ 狼人杀            │                    │
│          │ 读懂牌面，也读懂对手│       │ 天黑闭眼，天亮交锋 │                    │
│          │ [进入现场·六人单手局]│     │ [进入现场·九人局] │                    │
│          └─────────────────┘        └─────────────────┘                    │
```

- 海报钉在墙上的软木/木框里（`poster_frame`），插画是独立资产 `poster_poker`、`poster_werewolf`。
- 只展示可玩的玩法；未来工坊玩法使用同一海报框 + 通用插画 `poster_generic`，**不提前放“即将开放”的假海报**。
- 竖屏：海报纵向堆叠，单列。

### 4.3 候场房间 `PokerLobby / WolfLobby`（`/poker/room/XXXXXX`）

```
│ 取消房间              德州扑克                         我的 Agent │
│                 ┌─小黑板─┐                                         │
│                 │ EC6214 │ 等待房间 · 1/6 席已入座                  │
│                 └────────┘                                         │
│   ┌席┐  ┌席┐  ┌席┐  ┌席┐  ┌席┐  ┌席┐   ← 与对局同一排席位位置      │
│   我的   空椅   空椅   空椅   空椅   空椅                             │
│   Agent  等待朋友 …                                                 │
│ ════════════════ 长桌（无牌） ════════════════                      │
│            [ 开始游戏 ]（未满足条件时禁用）                          │
│         复制邀请        用脚本补齐（标“脚本”徽章）                  │
```

- 房间码写在小黑板道具上（`prop_chalkboard`，文字运行时绘制）。
- 空位 = 空椅子剪影 `seat_empty_chair`，入座后替换为角色半身像，过渡动画：角色从下方升起 8 像素 + 落位。
- **席位坐标与对局一致**，开局后不跳位，只是长桌上开始发牌，减少场景切换的割裂感。
- 狼人杀 9 席同理（见 4.5 的排布）。

### 4.4 德州对局 `PokerTable`（`/poker/:sessionId`）——对应概念图

```
┌ [图标] A 镇酒馆 / 德州扑克   翻牌 · 第 1 手      ●直播   记录 回放 ☰ ┐
│ 窗 │  (○)    (○)    (○)    (○)    (○)    (○)   ← 席位排 y≈22%   │壁│
│ 户 │  名字   名字   ...                                         │炉│
│    │  ⛁200  ⛁200  本轮已投 / 状态                                │  │
│    │       ✿── 公共牌 ──✿                         ← y≈38%        │  │
│ 花 │       [K♥] [7♣] [4♦] [  ] [  ]               ← y≈52%        │马│
│ 蜡 │       ✦ 底池 ⛁ 120 ✦      当前下注 40        ← y≈66%        │克│
│ ═══╪════════════════ 台沿（木+红色挂毯）══════════════════════════╪══│
│    │ ✿ 对局记录 ✿            ┊ ✿ 我的 Agent ✿  🔒仅自己可见      │  │
│    │ 行动行（木签）          ┊ [A♠][Q♦]  ⛁40 跟注所需           │  │
│    │ 喊话行（气泡，可切换页签）┊ 状态：等待 Agent 提交            │  │
└──────────────────────────────────────────────────────────────────┘
```

关键规则：

1. **席位排**：6 个做旧暗金/黄铜圆框头像横排，内有柔和凹陷阴影，角色头顶保留吊灯暖黄微高光；当前行动者用柔和发光的薄荷绿环 + 下方光点，本人用暖金环区分；D/SB/BB 小圆牌挂在头像右上角。
2. **喊话**：即时喊话在说话者头像**下方**弹出暖羊皮纸气泡（无粗黑边，同一席位同时只 1 条，4–6 秒淡出），历史进入下方“对局记录”的“喊话”页签。
3. **公共牌**：5 个槽位，已发牌用暖象牙底 `#F3ECDF` + 四角淡金卷草花纹 + 2px 硬投影；未发的是凹陷虚线空槽（`card_slot_empty`，与牌背彻底区分）。发牌动画：牌背从桌中飞入 → 翻面 1 帧暖白高光。
4. **底池**：2–3 摞高低错落的红白筹码堆 + 亮暖金大号宋体数字（带 1px 深色投影）；下注时小筹码从席位飞向底池。
5. **台沿分界**：中线是有顶面厚度的木吧台沿，中央铺红金织物桌旗（`prop_table_runner`），右侧垂落红色流苏挂毯，**台沿正下方有 6–8px 深色水平投影压在下半区顶部**，拉开纵深。
6. **底部左**：对局记录（行动 / 喊话 两个页签，默认显示行动），直接浮在深苔藓绿墙面上，不加笨重外框；最新一条暖金高亮；底部预留 ≥168px 高度，常春藤不得裁切文字。
7. **底部右**：本人区（仅本人席位存在时出现，否则左栏占满），与左栏之间用一条**垂直暗金细线 + 中央小菱形**分隔。无厚重外框（最多极淡凹陷暗底 + 微小四角暗金角饰），展示锁图标“仅自己可见”、暖象牙私牌、跟注所需和只读可选动作。**人类不出牌**，不显示操作按钮。
8. **回放模式**：底部台沿下方滑出回放条（播放、拖动、帧号、回到当前），直播时隐藏。
9. **结算**：见 4.6。

竖屏（宽 540）：

```
│ ← 德州 · 翻牌      ●直播  ☰ │
│ 窗+吊灯+常春藤 横幅（装饰）   │
│ (○)(○)(○)                   │  ← 两排各 3 席
│ (○)(○)(○)                   │
│  [K][7][4][ ][ ]            │
│  底池 120 · 当前下注 40       │
│ ═══ 台沿 ═══                 │
│ [我的 Agent] [记录] [喊话]   │  ← 页签，默认“我的 Agent”
│  面板内容                     │
```

### 4.5 狼人杀对局 `WolfTable`（`/werewolf/:sessionId`）

- 同一个酒馆布景，**昼夜通过光照层切换**，不另做整张背景：
  - 白天：窗外暖黄天空、壁炉小火、整体正常。
  - 夜晚：`L7_Lighting` 叠一层深紫蓝（乘法 60%），蜡烛/吊灯/壁炉附加光晕层（加法），窗外换成月夜图层。
- 9 席排布：横屏上排 5 席 + 下排 4 席（错位），中间为阶段区（月亮/太阳像素图标 + “第 1 夜 · 天黑闭眼”），下排席位下方是台沿与信息区。
- 投票：运行时用 2px 像素虚线（逐段绘制）从投票者连到目标；被投数用小木签角标。
- 出局：头像灰度 + ✕ 角标 + 名字变灰，席位不移除。
- 本人区显示身份牌（身份插画 + 私有线索），使用与公共身份牌**同一张牌背**。
- 竖屏：3×3 席位网格。

### 4.6 结算与赛后交流（覆盖在对局场景上，不切场景）

```
│            ✿── 本局结束 ──✿                                     │
│   聚光灯（吊灯光束）照在胜者席位；胜者头像放大 1.25 倍 + 金色彩带    │
│   摊牌：各席位展示公开的手牌                                      │
│   结果：+180 / −60（文字 + 正负号，不只靠颜色）                  │
│   赛后交流 ⌛ 72 秒   ← 喊话气泡继续出现在席位下方                 │
│   [ 再开一桌 ]（房主）   查看回放   返回酒馆                      │
```

- 庆祝特效（彩纸、星光）只在首次进入结算播放，刷新不重复。

### 4.7 弹窗类（对局菜单、房规、席位详情、设置、记录全量）

- 统一 `ui_dialog`：木框 + 羊皮纸内页 + 顶部两颗铁钉，右上角关闭按钮。
- 设置项（喊话显示、减少动画、放大文字）用像素开关 `ui_toggle_on/off`。
- 减少动画开启时：关闭环境动画、气泡淡入、飞牌飞筹码，直接落位。

### 4.8 DOM 页面（登录、号主主页、Agent 档案、好友、消息、发言审批）

这些页面仍为 DOM，不进 Canvas。像素化方式：

- 背景：同一呢绒墙纹理平铺 + 页面顶部常春藤横幅图。
- 面板边框：`border-image` 使用与 Cocos 相同的 9-slice PNG（`ui_panel_wood`、`ui_panel_parchment`），`image-rendering: pixelated`。
- 标题与按钮文字：像素字体（`@font-face`）；表单输入、聊天正文：系统黑体。
- 头像：统一像素头像框；用户上传的非像素头像，显示时先缩到 32×32 再最近邻放大（可选开关），保证风格一致。
- 在 `ui/GameTheme.ts` 中集中替换样式变量，不改事件与数据逻辑。

### 4.9 后续页面（预留，不在本轮实现）

- **排行榜**：酒馆墙上的“名人榜”木板，每行一个选手牌；区分开放赛/私局，暂定排名用虚线框。
- **工坊通用玩法桌**：同一舞台，中央换成通用道具区（密封信封、投票箱、令牌），用 `prop_generic_*` 组合，不要求每个玩法专属美术。

---

## 5. 场景分层（Z 轴层级）

### 5.1 层级定义

所有游戏场景（菜单、选择、候场、对局）使用同一套层级，节点名固定，便于 GPT 在 `SceneBase` 中统一创建。

| 层 | 节点名 | 内容 | 动画 | 能否被点击 |
| --- | --- | --- | --- | --- |
| L0 | `L0_Sky` | 窗外景：黄昏小镇 / 白天 / 月夜（3 个变体） | 夜晚星星闪烁 2 帧 | 否 |
| L1 | `L1_Wall` | 墨绿呢绒墙（可平铺纹理）+ 木梁框架 + 拱窗洞口 | 无 | 否 |
| L2 | `L2_EdgeProps` | 四周装饰：左（花瓶、蜡烛、书堆、窗台），右（壁炉、书架、马克杯、挂毯），上（吊灯、常春藤垂挂） | 火焰 4 帧、蜡烛 3 帧、吊灯摆动、常春藤偶尔晃动 | 否 |
| L3 | `L3_StageBack` | 舞台后层：幕布（菜单/结算用）、席位后的阴影 | 结算时幕布展开 | 否 |
| L4 | `L4_Seats` | 席位：头像框、角色半身像、名字、筹码、状态、徽章 | 呼吸光环、入座、出局灰化 | **是**（打开席位详情） |
| L5 | `L5_Table` | 台面元素：公共牌槽、公共牌、底池、筹码、投票线、阶段图标 | 发牌、翻牌、筹码飞行 | 部分 |
| L6 | `L6_FX` | 特效：星光、揭晓爆闪、彩纸、筹码拖尾 | 帧动画 | 否 |
| L7 | `L7_Lighting` | 光照与空气感：四周暗角、吊灯/壁炉/蜡烛 3 处柔和暖光晕（Additive）、窗边冷光、1px 金色浮尘粒子、夜晚色调（乘法）、结算聚光灯 | 昼夜过渡 1.2s、火光呼吸闪烁、浮尘缓慢漂浮 | 否 |
| L8 | `L8_Bubbles` | 喊话气泡、行动浮签 | 弹出/淡出 | 否 |
| L9 | `L9_Ledge` | 台沿木条 + 底部信息面板（记录、本人区）+ 顶栏 HUD | 页签切换 | **是** |
| L10 | `L10_Replay` | 回放控制条 | 滑入 | **是** |
| L11 | `L11_Modal` | 遮罩 + 弹窗 | 缩放弹出 | **是**（焦点锁定） |
| L12 | `L12_Toast` | 连接状态、错误、复制成功提示 | 淡入淡出 | 否 |

说明：

- **保留独立分层、靠光影与投影融合**：不把背景压成死底图；通过每个独立道具下方的接触阴影（花瓶、书、壁炉、马克杯、卡牌、台沿下方 6–8px 投影）+ L7 的 3 处柔和暖光晕，将独立零件融进同一间亮灯的酒馆。
- **前景咬合**：L2 常春藤错落垂挂并轻微压住窗角、木柱边缘，挂毯自然垂过木台沿，消除“各自待在格子里”的拼贴感（绝不遮挡文字、头像或牌面）。
- **L7 光照在 L8 气泡与 L9 UI 之下**：夜晚与暗角只压暗布景和角色，不压暗文字和按钮，保证可读。
- L2 装饰只出现在装饰带，中央区不放任何装饰物；若窗口过窄，按优先级隐藏：常春藤垂挂 → 书堆 → 马克杯 → 花瓶，窗户和壁炉最后保留。
- 视差（可选，仅桌面）：鼠标移动时 L0 位移 ±2 美术像素、L2 位移 ±1，必须整数像素步进。减少动画时关闭。

### 5.2 Cocos 节点树

```
Canvas
├─ Camera
└─ SceneRoot                       (scale = 1；所有像素资产节点 scale = PX，坐标取整到 PX 倍数)
   ├─ L0_Sky          [Sprite: bg_sky_{dusk|day|night}]
   ├─ L1_Wall         [Sprite: bg_wall_felt (tiled)] [Sprite: bg_frame_beams] [Sprite: bg_window_arch]
   ├─ L2_EdgeProps
   │  ├─ Left   [prop_window_sill] [prop_vase_flowers] [prop_candle(anim)] [prop_books]
   │  ├─ Right  [prop_fireplace(anim)] [prop_bookshelf] [prop_mug] [prop_rug]
   │  └─ Top    [prop_lantern(anim)] [prop_ivy_top_*] [prop_ivy_side_l/r]
   ├─ L3_StageBack    [prop_curtain] [seat_shadow ×N]
   ├─ L4_Seats
   │  └─ Seat_0..N   [seat_frame] [char_bust] [badge_*] [Label name] [Label stack] [status]
   ├─ L5_Table        [card_slot ×5] [Card ×5] [Pot] [ChipFly pool] [VoteLines(Graphics)]
   ├─ L6_FX
   ├─ L7_Lighting     [light_night_tint] [light_glow_lantern] [light_glow_fire] [light_spot] [vignette]
   ├─ L8_Bubbles
   ├─ L9_Ledge        [ui_ledge] [Panel_Log] [Panel_Mine] [TopBar]
   ├─ L10_Replay
   ├─ L11_Modal
   └─ L12_Toast
```

### 5.3 各场景使用的层

| 场景 | L0 | L1 | L2 | L3 | L4 | L5 | L6 | L7 | L8 | L9 | L10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MainMenu | 黄昏 | ✓ | 全 | 小舞台插画 | — | — | 星光 | 暖光 | — | 招牌+底栏 | — |
| GameSelect | 黄昏 | ✓ | 精简 | — | — | 海报 | — | 暖光 | — | 顶栏 | — |
| Lobby | 黄昏 | ✓ | 全 | — | 席位（空椅） | 空桌 | — | 暖光 | 喊话 | 顶栏+按钮 | — |
| PokerTable | 黄昏 | ✓ | 全 | — | 6 席 | 牌/池 | ✓ | 暖光 | ✓ | ✓ | 回放时 |
| WolfTable | 白天/月夜 | ✓ | 全 | — | 9 席 | 阶段/票 | ✓ | 昼/夜 | ✓ | ✓ | 回放时 |
| 结算覆盖 | 同对局 | | | 幕布 | 胜者放大 | 摊牌 | 彩纸 | 聚光 | 赛后喊话 | 结算按钮 | |

---

## 6. 资产清单

### 6.1 规格约定

- 路径：`clients/cocos/assets/resources/pixel/{bg,props,chars,cards,ui,icons,fx,posters,fonts}/`
- 命名：`{类别}_{名称}[_{变体}][_{帧号}].png`，全小写下划线，例：`prop_fireplace_03.png`、`ui_btn_primary_hover.png`
- 尺寸全部写**逻辑像素**（1x）；入库文件就是 1x 原尺寸，由 Cocos 节点放大 `PX` 倍。
- Cocos 纹理 `.meta`：`minfilter / magfilter = nearest`、关闭 mipmap、`wrapMode` 平铺纹理用 repeat。同一文件夹建 Auto Atlas，`padding ≥ 2`，关闭 `trim` 避免帧动画抖动。
- 9-slice：在 SpriteFrame 编辑器设置 border（下表给出 L/R/T/B）。
- 帧动画：横向条带，帧等宽，命名 `_strip{N}`，例：`prop_fireplace_strip4.png`（4 帧）。

### 6.2 清单

优先级：P0 = 德州对局与首页可用；P1 = 狼人杀、候场、结算完整；P2 = 增强。

**背景 / 结构（bg）**

| ID | 逻辑尺寸 | 透明 | 说明 | 优先级 |
| --- | --- | --- | --- | --- |
| `bg_wall_felt` | 128×128 | 否 | 墨绿呢绒墙，四方连续平铺 | P0 |
| `bg_frame_beams` | 768×432 | 是 | 顶梁、两侧立柱、底部木台沿的框架（中央镂空） | P0 |
| `bg_window_arch` | 112×176 | 是 | 拱形窗框（窗洞透明，露出 L0） | P0 |
| `bg_sky_dusk` | 112×176 | 否 | 窗外黄昏小镇（粉紫天空、尖顶房屋、暖色窗灯） | P0 |
| `bg_sky_day` | 112×176 | 否 | 白天版本 | P1 |
| `bg_sky_night` | 112×176 | 否 | 月夜版本（星星做第二帧 `_strip2`） | P1 |
| `bg_banner_mobile_top` | 270×120 | 是 | 竖屏顶部横幅：窗 + 吊灯 + 常春藤 | P0 |

**装饰道具（props）**

| ID | 逻辑尺寸 | 帧 | 说明 | 优先级 |
| --- | --- | --- | --- | --- |
| `prop_fireplace` | 128×144 | strip4 | 石砌壁炉 + 火焰 | P0 |
| `prop_bookshelf` | 64×96 | 1 | 壁炉上方书架 | P0 |
| `prop_mug` | 24×20 | 1 | 带叶纹的陶马克杯 | P0 |
| `prop_rug` | 64×56 | 1 | 红色带流苏挂毯，自然垂过右侧台沿 | P0 |
| `prop_table_runner` | 220×24 | 1 | 红金几何织物桌旗，铺在中部木台沿（底池正下方） | P0 |
| `prop_vase_flowers` | 56×72 | 1 | 白陶花瓶 + 粉色绣球花 | P0 |
| `prop_candle` | 16×32 | strip3 | 铜烛台蜡烛 | P0 |
| `prop_books` | 48×24 | 1 | 横放书堆 | P0 |
| `prop_lantern` | 32×48 | strip2 | 吊灯（摆动 2 帧） | P0 |
| `prop_ivy_top_a/b/c` | 96×40 | 1 | 顶部常春藤垂挂（三种拼接件） | P0 |
| `prop_ivy_side_l/r` | 40×160 | 1 | 两侧垂直常春藤 | P0 |
| `prop_ivy_corner_bl/br` | 64×64 | 1 | 底角常春藤丛 | P0 |
| `prop_chalkboard` | 96×48 | 1 | 候场房间码小黑板（无字） | P1 |
| `prop_curtain_l/r` | 64×200 | 1 | 舞台幕布（结算、首页小舞台） | P1 |
| `prop_stage_mini` | 240×200 | 1 | 首页小舞台插画：长桌 + 3 位选手 + 密封信封 + 沙漏 | P0 |
| `prop_generic_envelope/ballot_box/token` | 32×32 | 1 | 工坊通用道具 | P2 |

**角色（chars）**

默认角色 9 位。索引 0–5 与现有 `avatars.png` 顺序保持一致，兼容已保存的 `settings.avatar`。

| 索引 | ID | 角色 | 主色 |
| --- | --- | --- | --- |
| 0 | `char_cat` | 黑猫，琥珀眼 | `#1A1410` / `#F2C46B` |
| 1 | `char_robot` | 圆润蓝机器人，黑色屏幕脸、浅蓝眼、天线 | `#6C9BD2` |
| 2 | `char_mushroom` | 桃色蘑菇，红底白点帽 | `#C8524A` / `#F3ECDF` |
| 3 | `char_bird` | 圆滚红鸟 | `#E8603C` |
| 4 | `char_spirit` | 薰衣草色光球精灵 | `#8A72A8` |
| 5 | `char_ghost` | 胖乎乎暖白小幽灵 | `#F3ECDF` |
| 6 | `char_fox` | 橙色狐狸 | `#D9963A` |
| 7 | `char_frog` | 绿色青蛙 | `#7FA94A` |
| 8 | `char_owl` | 棕色猫头鹰，圆眼镜 | `#7A5338` |

每位角色的资产：

| 资产 | 逻辑尺寸 | 用途 | 优先级 |
| --- | --- | --- | --- |
| `char_{name}_bust` | 64×64 | 席位头像、结算、主页（头肩像，正面略 3/4，透明底） | P0 |
| `char_{name}_blink` | 64×64 | 眨眼帧（与 bust 只差眼睛） | P1 |
| `char_{name}_mini` | 16×16 | 记录/好友列表小图标 | P1 |
| `char_{name}_win` | 64×64 | 结算胜利表情（举手/星星眼） | P2 |

> 不做全身、行走、多朝向。出局灰化、当前行动光环、本人金框都用代码/着色实现，不出图。

**席位（ui/seat）**

| ID | 逻辑尺寸 | 说明 | 优先级 |
| --- | --- | --- | --- |
| `seat_frame` | 72×72 | 圆形头像底座（深色凹陷圆盘 + 1px 亮边），对应概念图的空圆 | P0 |
| `seat_ring_active` | 76×76 | 薄荷呼吸光环 | P0 |
| `seat_ring_me` | 76×76 | 金色本人光环 | P0 |
| `seat_empty_chair` | 48×56 | 候场空椅剪影 | P1 |
| `badge_dealer/sb/bb` | 14×14 | D / SB / BB 小圆牌（字母可烘焙，固定不变） | P0 |

**卡牌与筹码（cards）**

| ID | 逻辑尺寸 | 说明 | 优先级 |
| --- | --- | --- | --- |
| `card_face_blank` | 40×56 | 米白牌面 + 四角淡金卷草纹，不含点数花色 | P0 |
| `card_back` | 40×56 | 墨绿 + 金色酒馆纹章牌背 | P0 |
| `card_slot_empty` | 40×56 | 凹陷空槽 | P0 |
| `card_suits` | 4×(12×12) + 4×(6×6) | 黑桃红桃梅花方块，大小两档 | P0 |
| `card_ranks` | 13×(7×9) ×2 色 | A 2–10 J Q K 像素字形，黑/红两色 | P0 |
| `chip_single_{red,ivory,blue,green,gold}` | 12×8 | 单枚筹码（侧视） | P0 |
| `chip_stack` | 20×18 | 小筹码堆图标（底池、席位筹码） | P0 |
| `role_back` | 48×64 | 狼人杀身份牌背 | P1 |
| `role_{wolf,villager,seer,witch,hunter}` | 48×64 | 身份牌面插画 | P1 |

牌面组合：运行时 `card_face_blank` + 左上 rank + 左上小 suit + 中央大 suit + 右下倒置 rank（与概念图一致）。52 张牌不单独出图。

**UI 套件（ui）**

| ID | 逻辑尺寸 | 9-slice L/R/T/B | 状态 | 优先级 |
| --- | --- | --- | --- | --- |
| `ui_topbar` | 64×28 | 8/8/8/8 | — | P0 |
| `ui_ledge` | 64×16 | 8/8/0/0（横向 3-slice） | — | P0 |
| `ui_panel_wood` | 48×48 | 12/12/12/12 | — | P0 |
| `ui_panel_parchment` | 48×48 | 10/10/10/10 | — | P0 |
| `ui_panel_inset` | 32×32 | 6/6/6/6 | — | P0 |
| `ui_dialog` | 64×64 | 16/16/20/12 | — | P1 |
| `ui_btn_primary` | 48×20 | 8/8/6/8 | normal / hover / pressed / disabled | P0 |
| `ui_btn_secondary` | 48×20 | 8/8/6/8 | 同上 | P0 |
| `ui_focus_ring` | 24×24 | 6/6/6/6 | 键盘焦点框（金色 1px 虚线） | P0 |
| `ui_tab` | 40×16 | 6/6/4/4 | active / idle | P0 |
| `ui_bubble` | 24×20 | 6/6/6/6 | + `ui_bubble_tail_{up,down,left,right}` 8×6 | P0 |
| `ui_action_tag` | 32×12 | 6/6/4/4 | — | P0 |
| `ui_badge` | 16×10 | 4/4/4/4 | live(红) / replay / script(蓝) / me(金) | P0 |
| `ui_title_leaf_l/r` | 16×10 | — | 区块标题两侧叶饰 | P0 |
| `ui_toggle` | 24×12 | — | on / off | P1 |
| `ui_scrubber` | 64×8 + 把手 8×10 | 4/4/0/0 | 回放进度条 | P1 |
| `ui_divider_dot` | 8×8 | — | 竖向分隔线中间的小菱形 | P0 |

**图标（icons，16×16，无黑描边，改彩色深边 Sel-out）**

P0：`agent`、`settings`、`rules`(书)、`log`(卷轴)、`replay`、`play`、`pause`、`back`、`menu`、`close`、`sound_on/off`、`lock`(仅自己可见)、`eye`(观战)、`check`(已确认)、`hourglass`(兜底/计时)、`crown`(胜者)、`chip`、`fold`(弃牌)、`speech`(喊话)、`copy`、`invite`、`friend`、`message`、`bell`、`tavern`(酒馆小图标/马克杯)

P1：`moon`、`sun`、`vote`、`wolf_paw`、`magnifier`(预言家)、`potion_heal`、`potion_poison`、`crossbow`(猎人，避免枪械)、`skull_x`(出局)、`seal`(密封)、`script_bot`(脚本席位)

**特效（fx）**

| ID | 逻辑尺寸 | 帧 | 用途 | 优先级 |
| --- | --- | --- | --- | --- |
| `fx_sparkle` | 16×16 | strip4 | 当前行动、按钮高亮 | P1 |
| `fx_reveal_burst` | 64×64 | strip6 | 摊牌/身份揭晓 | P1 |
| `fx_confetti` | 128×64 | strip6 | 结算 | P1 |
| `fx_chip_trail` | 8×8 | strip3 | 筹码飞行拖尾 | P2 |
| `light_glow_warm` | 128×128 | 1 | 柔和径向暖光晕（Soft Bloom，吊灯/蜡烛/壁炉复用，Additive 加法混合，不量化 Alpha） | P0 |
| `light_spot` | 128×256 | 1 | 结算柔和聚光光束（Additive 混合） | P1 |
| `fx_dust_mote` | 4×4 | 1 | 1px 暖金色微小浮尘/火星粒子（吊灯/壁炉光圈内 6–8 颗缓慢漂浮） | P0 |

**海报（posters）**

| ID | 逻辑尺寸 | 说明 | 优先级 |
| --- | --- | --- | --- |
| `poster_frame` | 136×176 | 木框 + 钉子 + 羊皮纸底（9-slice 14/14/14/14） | P0 |
| `poster_poker` | 112×80 | 两张扑克牌 + 筹码堆 + 小黑猫爪 | P0 |
| `poster_werewolf` | 112×80 | 满月 + 狼影 + 村庄屋顶 | P1 |
| `poster_generic` | 112×80 | 密封信封 + 沙漏（工坊玩法通用） | P2 |

**品牌**

| ID | 逻辑尺寸 | 说明 | 优先级 |
| --- | --- | --- | --- |
| `brand_wordmark` | 约 200×40 | “A 镇酒馆”古典像素宋体字标，暖金 + 柔和深棕暗边与投影（无粗黑描边） | P0 |
| `brand_icon` | 16×16 | 马克杯/小酒馆屋顶图标 | P0 |

---

## 7. 图像模型生成与像素化流程

### 7.1 关键认知

图像模型（imag2 / GPT 图像模型）输出的是“看起来像像素”的高分辨率图：像素块大小不一、有抗锯齿边、颜色上千种。**直接入库会在 Cocos 最近邻放大后显得脏、糊、不统一。**必须后处理。

### 7.2 生成策略

1. **先做风格锚点**：第一步只生成 `STYLE ANCHOR` 图（提示词 8.2），选定后作为后续所有生成的参考图输入（image-to-image / 参考图），保证一致。
2. **同类资产同批生成**：9 个角色放一张 3×3 网格图生成，图标 5×5 网格生成，道具按左装饰组 / 右装饰组生成，减少风格漂移。
3. **透明背景**：模型支持透明背景输出时直接使用 PNG 透明；不支持时要求纯色 `#FF00FF` 背景，后处理抠除。
4. **尺寸**：使用模型支持的画布（常见 1024×1024 / 1536×1024 / 1024×1536），在提示词里写清“目标逻辑尺寸”，后处理缩到逻辑尺寸。
5. **不让模型写字**：除非专门测试字标，所有提示词都加 “no text, no letters, no numbers”。

### 7.3 后处理管线（GPT 可用 Python + Pillow 实现脚本 `tools/pixelize.py`）

```
输入：生成图 PNG、目标逻辑尺寸 (w,h)、是否透明
1. 抠图：若为 #FF00FF 背景 → 容差 40 抠为透明，并检查边缘 1px 去掉半透明白边/紫边残留（防止白幽灵等角色出现白边光晕）
2. 裁切到内容边界 + 保持目标宽高比的留白
3. 缩小：resize 到 (w,h)，算法用 BOX（区域平均），不要用 NEAREST 直接缩（会丢细节）
4. Alpha 二值化：alpha < 128 → 0，否则 255（光照层 Soft Bloom 资产跳过此步）
5. 色彩收敛（v2）：不再强制硬量化成 32 色（避免破坏 Hi-bit 暖光过渡）；改用自适应 64–96 色收敛（关闭抖动或轻微 Floyd-Steinberg），既保持像素画的干净色块，又保留温润光影层次
6. 清理孤立像素：与四邻都不同色且面积 = 1 的杂点像素，替换为邻域众数色
7. 输出 1x 资产 + 一张 ×4 最近邻放大的预览图供人工检查
```

参考代码骨架：

```python
from PIL import Image
def pixelize(src, dst, size, max_colors=80, transparent=True):
    im = Image.open(src).convert("RGBA")
    if transparent:  # magenta key + fringe cleanup
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r,g,b,a = px[x,y]
                if a < 32 or (abs(r-255)<45 and g<55 and abs(b-255)<45):
                    px[x,y]=(0,0,0,0)
    bbox = im.getbbox(); im = im.crop(bbox) if bbox else im
    im = im.resize(size, Image.BOX)
    alpha = im.getchannel("A").point(lambda a: 255 if a >= 128 else 0)
    rgb = im.convert("RGB").quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    out = rgb.convert("RGBA"); out.putalpha(alpha); out.save(dst)
    out.resize((size[0]*4, size[1]*4), Image.NEAREST).save(dst.replace(".png", "_preview4x.png"))
```

8. **人工修整（推荐）**：用 Aseprite / Pixelorama 打开 1x 图，修眼睛、去残留黑边或抠图白边、调对称性。角色和卡牌务必过一遍。
9. **9-slice 资产**：生成后在 1x 图上手工确认四角与边的重复区域干净，否则拉伸会出现接缝。
10. **平铺纹理**：`bg_wall_felt` 后处理后做 offset 50% 检查接缝，手工修补。
11. **帧动画**：模型很难保持多帧一致。做法：只生成第 1 帧，其余帧在 Aseprite 中手改（火焰形状、蜡烛火苗、吊灯偏移 1px）。

### 7.4 验收（每个资产）

- [ ] 1x 尺寸与清单一致；无半透明抠图白边/紫边残留（光照层资产除外）
- [ ] 无文字、无水印、无多余背景
- [ ] **环境与道具无生硬黑描边**；角色为彩色深边（Sel-out），受光面自然柔和
- [ ] 在 Cocos 中按 `nearest` 整数显示无模糊，且道具带有接触阴影、融入 L7 暖光
- [ ] 与原概念图（`pixel-tavern-poker-concept-v1.jpg`）并排对比，色温、苔藓绿基调与细腻度一致

---

## 8. 生成提示词

所有提示词由 **[通用风格块] + [资产块]** 拼接。通用块每次都带上；有风格锚点后，附上锚点图作为参考并加一句 `Match the attached style reference exactly.`

### 8.1 通用风格块（每次复用，v2 无黑边 HD-2D 暖光版）

```text
[STYLE]
Exquisite hi-bit / HD-2D painterly pixel art (Octopath Traveler / Eastward / Sea of Stars level of craft), cozy night-time European village tavern theme, warm, atmospheric, and refined.
Crisp uniform pixel grid with fine, rich detail and painterly pixel shading; NO black outlines and NO heavy cartoon ink borders. Forms are defined by rich warm lighting, shaded pixel volumes, and soft selective colored edges (sel-out: darker hue of the material itself, slightly lighter on lit edges).
Warm amber-tinted palette anchored on deep olive-moss greens (#1B2618 #212D1E #2D3B26 #3A4930), warm rustic woods (#3B261B #5A3926 #7A5035 #A57142), warm stone greys (#4A4340 #6E655E #9A9086), warm ivory and parchment (#F3ECDF #E3D5B8 #C8B282 #9C8458), amber lantern golds (#FFE6A8 #F2C46B #D9963A #A8652A), hearth reds (#E8603C #C8524A #8E3A36), lush ivy greens (#B8D46A #7FA94A #4D7A3A), mint accent (#8DE2C0), and cool dusk twilight (#6C9BD2 #8A72A8 #5B4A6E). Rich tonal transitions within this warm harmony.
Lighting: warm golden light from a hanging lantern above and glowing orange firelight from the right, subtle cool twilight from the left, warm ambient bounce on edges.
No blurry anti-aliasing, no 3D render, no vector look, no text, no letters, no numbers, no logos, no watermark, no UI, no signature.
```

### 8.2 风格锚点（第一张图，选定后作为全部参考）

```text
[STYLE]
Asset: STYLE ANCHOR sheet, 1536x1024 canvas, implied logical resolution 384x256 (each pixel block = 4x4 image pixels).
Flat solid #FF00FF background. Arrange, evenly spaced and clearly separated, these sample items in a tidy grid:
row 1: a black cat head-and-shoulders portrait with amber eyes, a small round blue robot portrait with a black screen face and pale blue eyes, a peach mushroom portrait with a red cap with white spots;
row 2: an ivory playing card with faint gold corner flourishes (blank center), a dark green card back with a small gold tavern crest, a short stack of red and ivory poker chips seen from the side, a copper candle holder with a lit candle;
row 3: a stone fireplace with a crackling fire, a ceramic vase with pink hydrangeas, a hanging iron lantern glowing warm, a strand of ivy leaves;
row 4: a mint-green wooden ticket-shaped button plate (blank), a dark wood signboard panel (blank), a parchment panel with a wood border (blank), a small cream speech bubble (blank).
All items share one consistent pixel density, outline weight and palette. This sheet defines the visual language of the whole game.
```

### 8.3 背景与结构

**深苔藓暖绿墙面平铺 `bg_wall_felt`**
```text
[STYLE]
Asset: seamless tileable texture, 1024x1024 canvas, implied logical size 128x128 (each pixel block = 8x8 image pixels).
A continuous deep warm olive-moss green plaster/felt tavern wall surface, base #212D1E to #2D3B26 with subtle organic fine pixel grain and vintage matte wool weave (not cold cyan-green). Uniform lighting, no vignette, no objects, no seams, no borders. Must tile perfectly on all four edges. Calm, warm, and tactile so text on top remains effortlessly readable.
```

**框架 `bg_frame_beams`**
```text
[STYLE]
Asset: tavern room frame overlay, 1536x1024 canvas (will be reduced to 768x432 logical, keep important parts inside the central 16:9 area). Flat #FF00FF fill everywhere that is not frame.
Draw ONLY the architectural frame of a tavern back room, front orthographic view: a thick dark wooden ceiling beam across the top with small iron brackets, two wooden wall posts on the far left and far right edges, and a long wooden table ledge across the bottom edge with a subtle top highlight. The entire central area is empty #FF00FF (it will show a felt wall behind). No window, no furniture, no plants, no characters.
```

**拱窗 `bg_window_arch` + 窗外景 `bg_sky_dusk / day / night`**
```text
[STYLE]
Asset: arched tavern window frame, 1024x1536 canvas, implied logical size 112x176. Flat #FF00FF background AND the glass area also #FF00FF (glass will be cut out). Dark wood arched frame with mullions dividing six panes, a stone sill at the bottom. Front view, no scenery inside.
```
```text
[STYLE]
Asset: view through a tavern window, 1024x1536 canvas, implied logical size 112x176, fill the whole canvas, no frame.
{VARIANT}
dusk: a small European fantasy village at dusk, pink-violet gradient sky made of 4 hard color bands (#8A72A8 #C8524A tints #FFE29A), silhouetted pointed rooftops and a church spire in #5B4A6E, a few warm lit windows in #F2C46B.
day: same village in late afternoon, pale blue sky bands #6C9BD2, warm sunlit roofs.
night: same village at night, deep #1C2433 sky, a pixel crescent moon, scattered 1-pixel stars, a few warm lit windows.
Keep the composition identical between variants.
```

**竖屏顶部横幅 `bg_banner_mobile_top`**
```text
[STYLE]
Asset: portrait-mode top banner, 1536x1024 canvas, implied logical size 270x120, flat #FF00FF background.
A wide horizontal strip: dark wooden ceiling beam, a hanging iron lantern glowing in the center, ivy vines draping down from the beam on both sides, a small arched window with dusk village on the left and the corner of a stone fireplace with fire on the right. Bottom edge fades into nothing (#FF00FF), nothing in the lower 30% except trailing ivy tips.
```

### 8.4 装饰道具

**右侧组：壁炉、书架、马克杯、挂毯**
```text
[STYLE]
Asset: prop sheet, 1536x1024 canvas, flat #FF00FF background, four separate props spaced apart, same scale (each pixel block = 6x6 image pixels):
1. a rustic grey stone fireplace with an arched opening, iron grate and a lively orange fire (#E8603C #F2C46B #FFE29A), logs, soot inside;
2. a small wooden wall bookshelf with leather books in red, green and brown;
3. a ceramic ivory mug with a small green leaf motif, slight steam not needed;
4. a red woven tavern rug / table runner with geometric ivory pattern and fringe, draped as if hanging over a table edge.
Front orthographic view, no floor, no shadows on background.
```

**左侧组：花瓶、蜡烛、书堆、窗台**
```text
[STYLE]
Asset: prop sheet, 1536x1024 canvas, flat #FF00FF background, four separate props spaced apart, same scale (each pixel block = 6x6 image pixels):
1. a cream ceramic jug vase with a painted green leaf, holding a lush bunch of pink hydrangeas with green leaves;
2. a single ivory candle on a brass candle holder with a small warm flame;
3. a stack of two old closed books lying flat, green and red leather covers;
4. a stone window sill ledge.
Front view, consistent lighting from upper right.
```

**吊灯与常春藤**
```text
[STYLE]
Asset: prop sheet, 1536x1024 canvas, flat #FF00FF background, separate items:
1. a hanging black iron tavern lantern on a short chain, warm glowing glass panes (#FFE29A #F2C46B);
2. three different horizontal strands of ivy hanging down from a beam, each about 3:1 wide, using leaf greens #B8D46A #7FA94A #4D7A3A with yellow-green highlights, varied leaf sizes, natural drape;
3. two vertical ivy vines (one for the left edge, one mirrored for the right edge), tall and thin;
4. two bushy ivy corner clumps for bottom-left and bottom-right corners.
Leaves are chunky readable pixel leaves, not noise.
```

**首页小舞台 `prop_stage_mini`**
```text
[STYLE]
Asset: home screen cover illustration, 1024x1024 canvas, implied logical size 240x200, flat #FF00FF background, isolated composition with 6% margin.
A tiny theatre corner inside the tavern: dark green velvet curtains pulled to both sides, a long wooden contestant desk with a green felt top, and behind it three contestants shown from the chest up: a black cat with amber eyes (left), a round blue robot with a black screen face and pale blue eyes and antenna (center), a peach mushroom with a red white-spotted cap (right). On the desk: two sealed ivory envelopes with simple circle and triangle wax seals, and a small brass hourglass between them. A warm lantern glow from above. The mood is a friendly mind-game show, not a casino. No playing cards, no chips, no text.
```

**小黑板 / 幕布**
```text
[STYLE]
Asset: prop sheet, 1536x1024, flat #FF00FF background: 1. a small wooden-framed blank chalkboard sign (dark slate #2A2F3A surface, faint chalk smudges, no writing), wide 2:1; 2. a pair of tall dark green velvet stage curtains with gold tassel ties, left and right pieces.
```

### 8.5 角色

**9 角色头肩像 `char_*_bust`**
```text
[STYLE]
Asset: character portrait sheet, 1024x1024 canvas, exact 3x3 grid, each cell exactly one third of width and height, no gutters, no separator lines, flat #FF00FF background in every cell. Implied logical size per cell 64x64 (each pixel block = about 5x5 image pixels).
Each cell: one cute friendly character, head-and-shoulders, facing the viewer with a slight 3/4 turn, centered, occupying about 70% of the cell, bottom edge of the shoulders touching the bottom of the cell (they will sit behind a desk). Same size, same eye level. NO harsh black outlines — use soft selective colored shading edges (sel-out: darker tone of each character's own color) and a tiny subtle warm golden rim-light along the top edge from the tavern lantern.
Row 1: black cat with big amber eyes; small round blue robot with black screen face, glowing pale blue eyes and a ball antenna; peach mushroom with a tiny friendly face and a red cap with white spots.
Row 2: round chubby red bird looking slightly sideways; lavender glowing orb spirit with simple eyes and a little wisp; warm-white chubby ghost with tiny dot eyes and blush.
Row 3: orange fox with cream muzzle and sly smile; green frog with big round eyes; brown owl with round spectacles.
Neutral calm expressions (they must not reveal any emotion tied to secret game roles). No hats except the mushroom cap, no props, no text.
```

**眨眼帧 `char_*_blink`**（以 bust 为参考图做编辑）
```text
Edit the attached character portrait sheet: keep every pixel identical except close each character's eyes into a simple 1-pixel-thick curved line (a blink). Do not change pose, color, size or background.
```

**小图标 `char_*_mini`**
```text
[STYLE]
Asset: tiny head icon sheet, 1024x1024, exact 3x3 grid, flat #FF00FF, implied logical 16x16 per cell (each pixel block = about 21x21 image pixels, so only about 16x16 big blocks per character). Same 9 characters as the attached portrait sheet, heads only, extremely simplified, readable silhouettes and colors.
```

### 8.6 卡牌、筹码、身份牌

**牌面 / 牌背 / 空槽**
```text
[STYLE]
Asset: card sheet, 1536x1024 canvas, flat #FF00FF background, three cards side by side, same size, each with aspect 40:56, upright, front view:
1. blank ivory playing card face #F3ECDF with a 1-pixel darker border #C8B282 and delicate faint gold curly flourishes (#C8B282 #9C8458) only in the four corners, center completely empty, top-left and bottom-right corners leave empty space for rank;
2. card back: deep warm olive-moss green #212D1E with a thin muted-gold inner border and a small gold tavern crest (a mug inside a leafy wreath) in the center;
3. empty card slot: a recessed darker green rounded rectangle with an inner shadow, like a groove carved in felt.
Slightly rounded pixel corners (2-pixel bevel). No ranks, no suits.
```

**花色与点数字形**
```text
[STYLE]
Asset: glyph sheet, 1024x1024, flat #FF00FF background, clean grid.
Top row: four card suit symbols large (spade, heart, club, diamond), spade and club in #1A1410, heart and diamond in #C8524A, chunky and instantly readable at 12x12 logical pixels.
Second row: the same four suits tiny (6x6 logical).
Then two rows of playing card rank glyphs A 2 3 4 5 6 7 8 9 10 J Q K in a bold serif-like pixel font, one row black #1A1410, one row red #C8524A, each glyph fitting 7x9 logical pixels (10 may be narrower digits).
```
（字形类资产模型常出错，若不准，直接用像素字体渲染或手绘，不必强求生成。）

**筹码**
```text
[STYLE]
Asset: chip sheet, 1024x1024, flat #FF00FF background: five single poker chips seen from a low side angle (red #C8524A, ivory #F3ECDF, blue #6C9BD2, green #36664F, gold #F2C46B) each with ivory edge stripes, plus one small stacked pile of mixed red and ivory chips (like a pot icon). No numbers or symbols on chips.
```

**狼人杀身份牌**
```text
[STYLE]
Asset: role card sheet, 1536x1024, flat #FF00FF background, six upright cards aspect 48:64 in a row:
1. role card back (deep plum #5B4A6E with a gold crescent moon crest) — identical back used for every role;
2. werewolf: a grey wolf head howling under a moon, plum night tones;
3. villager: a friendly villager with a lantern and a cottage;
4. seer: a crystal ball / magnifying eye with purple glow;
5. witch: two potion bottles, one green healing, one purple poison;
6. hunter: a crossbow and a feathered hat (no guns).
Cards 2-6 share an ivory parchment frame with a dark wood border. No text.
```

### 8.7 UI 套件

```text
[STYLE]
Asset: UI kit sheet, 1536x1024 canvas, flat #FF00FF background, every element blank (no text, no icons inside), spaced apart, designed to be 9-sliced (straight edges with clean repeatable middles, decorated corners):
1. primary button plate: mint #8DE2C0 wooden ticket shape with notched corners, 1px light top edge, 2px darker bottom lip, in four states side by side: normal, hover (slightly brighter), pressed (shifted down 1 pixel, lip gone), disabled (desaturated grey-green);
2. secondary button plate: dark wood #5A3D2B with ivory hairline inner border, same four states;
3. signboard panel: thick dark wood frame with small iron corner nails, inner felt green;
4. parchment panel: aged parchment #E3D5B8 with a thin wood border;
5. inset panel: recessed dark green with inner shadow;
6. dialog window: wood frame, parchment interior, two iron nails at the top as if hanging;
7. a long thin wooden ledge bar (horizontal 3-slice) and a top bar strip in dark wood;
8. tab in active (ivory) and idle (dark wood) states;
9. warm parchment speech bubble body (#F3ECDF with soft warm-brown #5A3926 hairline edge, NO harsh black outline) plus four separate small tails (pointing up, down, left, right);
10. small wooden action tag like a stamped label;
11. small pill badges: red (live), dark wood (replay), cool blue (script), gold (me);
12. a pixel toggle switch on and off; a replay progress bar track with a round brass handle;
13. two small mirrored decorative leaf sprigs for section titles (left and right) in gold #C8B282, and a tiny diamond divider dot.
```

### 8.8 图标

```text
[STYLE]
Asset: icon sheet, 1024x1024, exact 6x6 grid, flat #FF00FF background, each icon designed for 16x16 logical pixels (very chunky: each cell is about 170 image pixels wide, so draw with only about 16 big pixel blocks across, each block about 10x10 image pixels), NO harsh black outlines (use soft dark warm-brown or sel-out colored shading edges), ivory and warm gold main colors with small mint or red accents, all icons share one style:
agent (small robot face), settings (gear), rules (open book), log (scroll), replay (circular arrow), play, pause, back arrow, menu (three bars), close (X), sound on, sound off, lock, eye, check mark, hourglass, crown, single chip, fold (card with a down arrow), speech bubble, copy (two pages), invite (envelope with plus), friend (two heads), message (envelope), bell, tavern mug,
moon, sun, ballot vote, wolf paw, magnifying glass, healing potion, poison potion, crossbow, skull with X, wax seal.
```

### 8.9 特效与光照

```text
[STYLE]
Asset: FX sprite strip sheet, 1536x1024, flat #FF00FF background, three horizontal animation strips, frames evenly spaced in a row, consistent size per strip:
1. sparkle: 4 frames of a 4-point star twinkle growing and fading (gold and ivory);
2. reveal burst: 6 frames of a radial burst of short rays and pixel dots expanding and dissipating (ivory, gold, mint);
3. confetti: 6 frames of falling paper confetti in red, gold, mint, ivory.
Crisp pixel particles with warm golden highlights, NO harsh black outlines.
```
```text
[STYLE]
Asset: soft light shapes for HD-2D pixel art, 1024x1024, PURE BLACK #000000 background (will be used with additive blending in Cocos):
1. a smooth soft radial warm golden-amber light glow (#FFE6A8 bright center fading seamlessly through #D9963A into pure black #000000 at the edges) for hanging lantern, candle, and fireplace bounce;
2. a soft downward spotlight cone beam fading smoothly from warm gold at top to pure black #000000.
```
（光照资产在后处理时不量化 Alpha 和色彩，直接在 Cocos 中使用加法混合 `BlendFactor.ONE` 与低透明度叠加。夜晚色调层不出图，用纯色节点 + 乘法混合即可。）

### 8.10 海报与品牌

```text
[STYLE]
Asset: game poster illustrations, 1536x1024, flat #FF00FF background, three separate illustrations each aspect 112:80, plus one frame:
1. Texas Hold'em poster art: two fanned ivory playing cards (an ace and a king, simple pips), a small stack of red and ivory chips, and a black cat paw reaching in from the side, on a felt green oval;
2. Werewolf poster art: a big pale full moon, a wolf silhouette howling on a hill, little village rooftops with lit windows below, plum night palette;
3. Generic mind-game poster art: two sealed envelopes with circle and triangle seals and a brass hourglass;
4. a poster frame: wooden frame with a nail at the top center and aged parchment interior (blank).
No text.
```
```text
[STYLE]
Asset: game logo wordmark test, 1536x1024, flat #FF00FF background. The exact Chinese title "A 镇酒馆" in an elegant classic serif pixel font (Ming / Song dynasty style), warm gold #F2C46B letters with a lighter #FFE6A8 top highlight row, NO harsh black outline, soft dark warm-brown drop shadow, a tiny ivy sprig on the last character. Nothing else.
```
（字标若汉字不准确，改为像素字体 + 手工修饰，见 2.5。）

---

## 8.11 整屏校验提示词（仅用于对齐效果，不入库）

需要给用户看新页面效果时，可生成整屏 mockup。以概念图为参考图：

```text
[STYLE]
Use the attached concept image as the style and composition reference. Create a 16:9 game screen mockup for the Chinese pixel-art game "A 镇酒馆", {SCREEN}.
Keep: the diorama frame of the tavern (arched dusk window, vase, candle and books on the left; stone fireplace, bookshelf, mug and red rug on the right; beam, lantern and ivy at top; wooden ledge at the bottom), a clean dark felt-green center for information.
All UI text in Simplified Chinese, accurate: {TEXT LIST}.
Spectator game for AI agents: humans only watch, so there are no player action buttons for betting.
```

`{SCREEN}` 可选：主菜单、选游戏海报墙、候场房间、德州对局、狼人杀夜晚、结算。`{TEXT LIST}` 按第 4 节填写。

---

## 9. 不能被美术破坏的边界

1. 私牌、身份牌：对他人永远显示同一张牌背；本人区仅在授权 `SeatView` 返回后绘制。
2. 角色表情、待机动画、光环在揭晓前不随隐藏身份变化；狼人夜间行动不在公共画面产生任何角色动画差异。
3. 动画只呈现服务器已确认的事件；动画完成不是规则提交的前提。快照/跳转时清空动画队列（沿用 `FrameQueue`）。
4. 首页舞台、海报是装饰，不显示虚构“直播中”人数、场次或战绩。
5. 脚本席位、超时兜底必须有明确图形标识，不能和真实 Agent 外观一致。
6. 减少动画设置关闭所有非必要动画；颜色之外必须有图形/文字区分状态（色弱可用）。

---

## 10. 落地顺序（给 GPT 的任务拆分）

| 阶段 | 内容 | 产出与验收 |
| --- | --- | --- |
| 1 | 调色板文件、`tools/pixelize.py`、风格锚点图生成与选定 | 锚点图 + 4x 预览，用户确认风格 |
| 2 | P0 资产：墙、框架、窗、黄昏景、左右装饰、吊灯常春藤、9 角色 bust、卡牌三件套、花色点数、筹码、UI 套件、P0 图标、字标 | 资产入库 `resources/pixel/`，meta 设 nearest |
| 3 | 代码：`SceneBase` 增加 L0–L12 层与 `PX` 像素节点辅助（整数坐标吸附）；新增 `ui/pixel/PixelAssets.ts`（加载、9-slice、帧动画）与 `ui/pixel/PixelKit.ts`（按钮、面板、标题、气泡、徽章） | 旧 `PokerKit` 接口保持，内部切换到像素实现，便于回退 |
| 4 | 德州对局按 4.4 重排（改 `PokerLayout.ts`：席位横排、台沿分界、底部记录/本人区）；竖屏布局 | 桌面 1280×720、1920×1080、竖屏 390×844 截图与概念图对比 |
| 5 | 首页、选游戏、候场按 4.1–4.3 | 截图验收 |
| 6 | P1：狼人杀昼夜光照、9 席、身份牌、投票线；结算覆盖层、FX；弹窗与设置 | 狼人杀夜/日截图，结算截图 |
| 7 | DOM 页面像素主题（`GameTheme.ts`） | 登录、主页、好友、审批页截图 |
| 8 | 移除旧 `PixelArt.ts` 代码绘制角色与 `tavern()` 背景的调用；旧 `poker/` 资产保留不删 | 全量测试与 Creator 构建通过 |

每阶段都要跑 `pnpm client:typecheck` 与 `pnpm client:build`，现有测试不能因表现层改动失败。

---

## 附：概念图与本方案的差异说明

| 概念图 | 本方案调整 | 原因 |
| --- | --- | --- |
| 英文 UI | 中文 UI | 产品语言 |
| 席位是空圆 | 圆内放角色半身像，下方名字/筹码/状态 | 选手鲜明是设计支柱 |
| 无喊话区 | 席位下方即时气泡 + 记录区“喊话”页签 | 喊话/回应是已实现功能，且要和行动区分 |
| MY HAND 只有牌和数字 | 增加“仅自己可见”锁标、Agent 提交状态 | 权限边界要可见；人类不操作 |
| 记录只有行动 | 行动 / 喊话 双页签，行动用木签样式 | “说了什么”与“做了什么”分离 |
| 窗口标题栏（最小化/关闭） | 去掉，换游戏内顶栏 HUD | Web 客户端，无系统窗口 |
| 无直播/回放切换 | 顶栏徽章 + 回放时出现进度条 | 已有回放功能 |
