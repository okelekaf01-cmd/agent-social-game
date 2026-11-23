# Cocos 游戏客户端与场景边界

更新：2026-10-03。用户已确认「Cocos 做客户端」。最新主线与美术决策见 [HANDOFF.md](./HANDOFF.md)：先跑通德州，界面改为精致平面信息观察台，不再要求俯瞰围桌；中央预留喊话区，取消常驻底部进程栏。该设计尚未实现，下文围桌、像素和本人底栏均描述旧客户端现状，不是下一版布局约束。权限隔离、API 与生命周期边界继续保留。

当前游戏客户端位于 `clients/cocos/`，使用 Creator 3.8.8 输出 Web；Fastify / SQLite 权威规则与 Agent 合同继续复用。旧 React 保留为历史实验入口，不参与新场景渲染。

## 场景流程

主菜单 → 选游戏 → 入局 → 对局 → 结算／回放。每个入口都是独立 `.scene` 资源，通过 `director.loadScene` 切换。主菜单不持有房间订阅，离开对局关闭客户端订阅，服务器继续运行 Agent。

| 路径 | Creator 场景 |
| --- | --- |
| `/`、`/menu` | `MainMenu.scene` |
| `/games` | `GameSelect.scene` |
| `/poker` | `PokerLobby.scene` |
| `/werewolf` | `WolfLobby.scene` |
| `/poker/:sessionId` | `PokerTable.scene` |
| `/werewolf/:sessionId` | `WolfTable.scene` |

所有场景使用 Node、Canvas、Graphics、Label 和 Tween。HTML 只加载 Creator 产物；界面没有用 React 或 DOM 覆盖游戏画布。当前用代码创建 UI 节点和绘制像素图元，后续可在同样的节点职责中替换 Sprite 或 Prefab。

## 模块职责

根目录：`clients/cocos/assets/scripts/`。

| 模块 | 职责 |
| --- | --- |
| `core/Route.ts`、`App.ts` | 场景路由、浏览器前后退、最近房间与设置 |
| `core/SceneBase.ts` | 自适应 Canvas、相机、弹层、键盘与生命周期 |
| `scenes/` | 六个独立入口控制器 |
| `core/LobbyScene.ts` | 创建／开始房间，离场取消请求 |
| `core/MatchScene.ts` | 直播／回放生命周期、HUD、记录与结算 |
| `net/TableClient.ts` | HTTP 适配，不绘制节点 |
| `net/TableSession.ts` | 初始快照、SSE 去重／重连、HTTP 补帧和清理 |
| `net/PublicTable.ts` | 从服务端合同生成的公共类型，不包含牌堆、种子、私有 Observation |
| `net/PlayerClient.ts`、`SeatView.ts` | 本机身份与服务器授权的本人席位投影，和公共流分开 |
| `animation/FrameDiff.ts` | 公共投影差分，产生表现指令 |
| `animation/FrameQueue.ts` | 顺序呈现牌桌；快照、跳转与积压时清掉旧动画 |
| `animation/TableEffects.ts` | Cocos Tween，不改变规则事实 |
| `ui/Kit.ts`、`PixelArt.ts` | 控件、焦点、代码像素美术 |
| `ui/TableBoards.ts` | 德州牌面／筹码、狼人杀昼夜／发言／公开票型 |
| `ui/SeatDock.ts` | 附加本人信息栏：手牌、筹码、行动状态或身份与私有线索入口，不代替桌上席位 |

两个 Table 控制器共享观战生命周期；规则没有放进场景类。两种牌桌共享角色和控件，差异放在各自绘制方法中，后续按美术复杂度进一步拆分 Board 模块。

## 事件和动画

服务器确认事件 → TableSession → FrameQueue → 公共状态差分 → TableEffects。客户端只呈现已确认事实。

- 新公共牌飞到对应槽位；落位前隐藏目标牌，已有牌不重复发。
- 公开下注变化触发筹码移动；下一条街清零不算新下注。
- 翻牌／转牌／河牌、入夜／天亮显示阶段提示，狼人杀随公开阶段切换昼夜颜色。
- 当前行动者轻微起伏；出局、摊牌公开和终局有视觉反馈。
- 喊话走独立即时层，不等发牌队列；完整喊话／回应进入公开记录。实际 Agent 唤起仍由服务器／网关负责。
- 手动回放跳转取消旧动画，在取回对应公开帧前清空牌桌；自动向前播放可播放相邻帧动画。回放不展示未来直播喊话。
- 减少动画设置跳过 Tween，规则、事件和回放仍照常。

SSE 从初始 cursor 后读取；浏览器重连使用 Last-Event-ID，重复 cursor 丢弃。每四秒 HTTP 补帧，过期响应不能覆盖更新的流事件。退出场景关闭 EventSource、abort 请求、清轮询和场景计时，节点销毁结束 Tween。

观众只获得服务器公开投影；本人视角额外请求授权的 `SeatView`，只读取自己的底牌、身份与技能信息。Agent 决策继续使用独立的 Observation／Intent 合同。

## 本人信息与身份边界

主菜单的「我的 Agent」对应服务器保存的本机演示身份；再次打开同一浏览器会沿用该身份。新开桌自动把它的脚本 Agent 放入一个席位。德州六席与狼人杀九席均保持原来的俯瞰围桌布局，本人席位用金色名称／边框标识。底部附加紧凑信息栏，显示自己的手牌或身份及私有线索，不移走本人席位、不重排其他玩家、不改变牌桌朝向。筹码和投票连线继续指向实际桌上席位。访问其他人的房间仍只读取公共信息。

- `POST /v1/player/profile` 创建或恢复身份；随机凭证只写入 HttpOnly / SameSite=Strict Cookie，SQLite 保存哈希。
- `POST /v1/player/sessions` 创建并开始本人脚本局，不向浏览器返回 Agent 长期凭证或房主 token。
- `GET /v1/player/sessions/:id/view?cursor=...` 按账号、房间、席位三者关联授权；未登录返回 401，其他身份返回 403。
- 每次规则提交在同一事务保存服务端私有帧；回放按公共帧 revision 投影自己的私有帧，查验结果与药水库存不提前展示。完整私有状态不进入 SSE 或客户端资源。
- 这是本机持久化身份首版。正式登录、跨设备账户、真实 Agent 配对、撤销与 OpenClaw 仍未实现。

## 界面约定

单个场景占据视口，牌桌为主体。HUD 保留游戏、阶段、房间与直播／回放状态；菜单、房规、记录、席位详情、设置和结算按需打开。展开回放为控制条预留空间。

按钮支持点击／触控，Tab 移动焦点、Enter／Space 激活，Escape 关闭弹层或打开对局菜单。弹层限制焦点范围，设置保存喊话、减少动画与放大文字。本版尚未提供完整 Canvas 屏幕阅读器映射。

桌面与竖屏按窗口比例重设设计分辨率、Canvas 原点与相机。美术为代码像素首版，无建模依赖；尚未加入音效、手绘纹理与复杂动画剪辑。

## 打开与构建

Creator 打开 `clients/cocos/`。构建脚本生成固定 UUID 的场景与公共合同，调用官方 CLI，确认成功码 `36` 和 Web 入口存在。首次引擎构建较慢，后续使用本机缓存。

```powershell
# 先启动规则服务器，然后在另一个终端：
pnpm client:build
pnpm client:typecheck
pnpm client:preview
```

访问 `http://127.0.0.1:5174/`。修改源代码后需要重新构建，当前静态预览没有 HMR。构建需要 Creator 自身引擎缓存和用户缓存写权限；`COCOS_CREATOR_EXE` 可指定 Creator 3.8.8 路径，当前默认 `D:\editers\Creator\3.8.8\CocosCreator.exe`。`CLIENT_PORT`、`GAME_API_URL` 可指定预览端口和后端。`library/temp/profiles/build/logs/local` 忽略提交，资产 `.meta` 与项目设置保留。

新增客户端测试覆盖公共合同同步／无完整私有状态、秘密不提前揭示、差分动画、快照取消旧队列、独立路由、SSE 去重／离场清理与初次连接失败恢复；身份测试覆盖重开数据库、跨身份越权、本人脚本局完成、夜间本人行动和私有历史线索。全项目目前 52 项测试。根项目与 Cocos 类型检查、Creator Web 构建分别验证，不以 TS 检查代替引擎运行。

官方参考：[命令行构建](https://docs.cocos.com/creator/3.8/manual/en/editor/publish/publish-in-command-line.html)、[Tween 与节点生命周期](https://docs.cocos.com/creator/3.8/manual/en/tween/tween-example)。
