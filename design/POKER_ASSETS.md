# 德州观察台运行资产

2026-10-04。视觉依据为已确认的 v8 牌布风格与 v9 本人手牌布局。以下资源进入 Cocos `resources/poker`；概念图不作为运行背景。

| 资源 | 用途 |
| --- | --- |
| `clients/cocos/assets/resources/poker/felt.png` | 1672×941 独立低饱和墨绿牌布，无 UI、文字或人物 |
| `clients/cocos/assets/resources/poker/avatars.png` | 1536×1024，3 列×2 行，六个 512×512 默认头像；顺序为黑猫、蓝机器人、蘑菇、红鸟、紫色精灵、白幽灵 |
| `ui/poker/PokerAssets.ts` | 加载缓存、头像图集切片、圆角裁切与未加载占位 |
| `ui/poker/PokerKit.ts` | 可缩放圆角组件、字体、牌面、花色、筹码与按钮；动态数据不烘焙进图片 |

默认头像是示例皮肤，按名字或席位稳定映射。实际资料上传接口未在本轮实现；头像显示容器与游戏规则分开，未来可使用授权后的资料资源替换默认图集。

2026-10-11：首页 `MainMenu` 复用上述牌布、头像图集与矢量牌面，替换旧木屋封面。首页头像采用圆形裁切，背景不包含烘焙 UI；标题、按钮及弹窗仍为运行时组件。封面卡牌和三个默认人物只是装饰，无实时数据或私牌含义。实际界面见 [首页截图](previews/home-cover-2026-10-11.png)，本轮没有新增生成图片。

两张 PNG 均使用内置 imagegen 生成，原图保留。未经裁切整页 UI，没有第三方图库依赖。下方是本轮最终生成提示词。

## 牌布

```text
Production game texture asset, landscape 16:9. A pristine continuous sheet of desaturated dark forest-green poker felt, color #233D34 at center fading extremely gently to #1B302A outer edge. Subtle very fine textile fibres visible only up close, uniformly matte, restrained and sophisticated. Straight-on orthographic flat 2D surface edge to edge. NO characters, letters, symbols, UI, cards, chips, table, table edge, seams, creases, objects or decoration whatsoever. This is only the background material for a calm minimal poker game. Avoid strong spotlight, gradients, noise, stains, vivid green, realism overdetail. Highest quality fine cloth texture.
```

## 头像图集

```text
Production avatar sprite atlas for a calm minimal cartoon poker game. EXACT canvas ratio 3:2, EXACT grid 3 columns by 2 rows, each cell a square exactly one third width and one half height, no gutters, no margins, no separator lines. Uniform solid muted slate-gray background throughout. Six charming high-quality simplified animation-style avatar head-and-shoulders portraits, smooth round shapes, restrained pastel palette, exquisite soft shading, clean silhouettes, not pixel art, not photorealistic. Each character centered inside its cell with same 65% size and generous padding; no character crosses cell. Top row from left: cute black cat with yellow eyes; small rounded blue robot with black face screen and bright pale blue eyes; cute peach mushroom with tiny friendly face and red spotted cap. Bottom row from left: simple round red bird looking slightly sideways; friendly lavender round spirit/orb with eyes; small warm-white chubby ghost with tiny eyes. No UI frames, no text, no words, no symbols, no labels, no cards, no extra objects. Entire outer canvas has square corners, images not already in rounded tiles. This is a runtime six-avatar atlas for slicing, precise equal-cell grid crucial.
```
