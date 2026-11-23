# 游戏设计与界面工具

安装与核对日期：2026-10-14。当前项目为 Cocos Creator 3.8.8，服务端规则、HTTP 合同及既有墨绿美术继续沿用。

## Codex 技能

三款新增技能安装于 `C:/Users/30829/.codex/skills/`，使用 skill-installer 的 GitHub 安装脚本，按以下提交下载。入口与配套参考文件均已检查存在；新增技能将在下一回合的技能目录发现中可用。

| 技能 | 来源 | 安装提交 | 本项目用途 |
| --- | --- | --- | --- |
| game-design | [morbeo/ai-skills](https://github.com/morbeo/ai-skills/tree/master/game-design) | 548d3d22eb58eb3ec1f4ab526f317e48b753298a | 核心循环、赛后交流、观众体验与试玩假设 |
| cocos-creator | [hsiaozzz/cocos-creator-skill](https://github.com/hsiaozzz/cocos-creator-skill/tree/master/skills/cocos-creator) | 759ed2b5c3d3fd476096c89a6d8340e61ce012f8 | Creator UI、资源与场景实施、验证 |
| eval-driven-game-development | [edhahn/agent-skills](https://github.com/edhahn/agent-skills/tree/main/eval-driven-game-development) | ffc6fc4bf1408bc3cac522916bb58e603f39ab45 | 可复查的试玩指标和规则／策略评估 |

frontend-design 与 ui-ux-pro-max 已在本机安装，本轮没有重复覆盖。上述社区技能提供方法和参考，API 仍以 Creator 3.8 官方文档及本项目引擎声明为准。设计时需明确 Agent 是行动者、主人是观众；人物表达和策略来自真实 Agent。

## FairyGUI SDK

- SDK：`fairygui-cc@1.2.2`，精确固定在 `clients/cocos/package.json` 与根 `pnpm-lock.yaml`。
- Cocos 项目已纳入 `pnpm-workspace.yaml`，在仓库根执行 `pnpm install` 即可安装其依赖。
- 安装命令：`pnpm --filter a-town-tavern-cocos add fairygui-cc@1.2.2 --save-exact --ignore-scripts --registry=https://registry.npmjs.org`。
- 公共入口：`clients/cocos/assets/scripts/ui/FairyGui.ts`，其 `.meta` 由 Creator 导入生成。入口导出 GRoot、GComponent、GList、GGraph、GTextField、Window、UIConfig 与 UIPackage。
- [官方仓库](https://github.com/fairygui/FairyGUI-cocoscreator) 的 `ccc3.0` 分支适用于 Creator 3.4 以上；本轮实际验证的是 npm SDK 1.2.2，而非复制分支源码。
- Cocos 的 Layout、Widget、ScrollView 等为引擎内置组件，无需另外安装。

导入示例：

```ts
import { GRoot, UIPackage } from '../ui/FairyGui';
```

安装 SDK 不会建立 FairyGUI 根画布或把当前游戏 UI 改为 FairyGUI。下一次实际接入需要明确根节点归属、与现有 Canvas 的交互、场景销毁、包加载与释放，以及已确认的视觉样式。

FairyGUI Editor 是独立桌面设计工具；本轮仅安装组件 SDK，没有安装编辑器，也没有导入 `.fui` 界面资源包。

## 本次验证

- 三款技能入口及配套文件存在：game-design 3 文件、cocos-creator 10 文件、eval-driven-game-development 5 文件。
- `pnpm typecheck`、`pnpm client:typecheck` 通过。
- `pnpm exec vitest run --reporter=dot`：108 项测试／17 文件通过；日志 `.data/fairygui-install-tests-20261014.log`。
- `pnpm client:build`：Creator 3.8.8 Web 构建成功。输出 `assets/main/index.js` 包含 FairyGui 与 SDK 模块；浏览器实际首页正常启动，无错误／警告。
- 构建器把 Babel 的大模块格式输出提示记为 Error；内容为 SDK 超过 500KB 后停用美化格式，构建仍成功，本轮未把它当作业务故障。
- `cocos_doctor.py`：0 errors；已有牌布大文件与节点事件启发式检查产生 2 类 warning，未把静态提示当作已证实泄漏，也未改动这些既有组件。

这些验证覆盖 SDK 安装、类型导入、构建与现有首页启动。尚未验证 FairyGUI 实际控件布局、交互、Spine／DragonBones／音频功能、编辑器资源包或原生平台；相关引擎模块按具体使用需求再启用和验收。本轮无规则改动、模型试玩或线上部署。
