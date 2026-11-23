# 游戏界面视觉语言 v1

2026-10-20。用户指出当前按钮、文字和界面元素缺乏游戏设计感。此文件记录第一张视觉提案，**不是正式客户端截图，尚未替换运行资产或组件**。游戏名称继续沿用工作名，未确认更名。

输出：[首页效果图](game-ui-language-2026-10-20-v1.png)。使用内置 `imagegen`，非 CLI/API；参考图为已认可的 `poker-felt-v8.png`，仅参考牌布、色彩、卡牌材质和角色风格。

## 拟落地的组件语言

- 主按钮：牌签轮廓、偏移下沿、花色筹码徽章；正常、悬停、按下、禁用分别设计。可点击区域保持完整，不让装饰切角缩小触控区。
- 次操作：低对比深绿牌签，图形和文字清晰，视觉重量低于主操作。
- 标题：可替换的图形字标；普通标题、正文、聊天和动态数据继续使用可读文字，避免所有文字都变成装饰字。
- 菜单：头像、设置和规则书的图形图标，配正常字号标签；不为每个菜单添加同样的方形底板。
- 登录、资料编辑、聊天输入继续使用标准表单；主题纹样集中在标题、重点按钮、页签和角色身份区。

这张图的标题、图标、纹理和按钮仍是一张合成视觉参考；正式实现须拆成装饰/背景、独立图标、真实标签、键盘焦点和交互状态，不以整张位图替代界面，也不把图上控件当成功能验收。

## 完整生成提示词

```text
Create one polished landscape 16:9 full-screen game main-menu art-direction mockup for a Chinese player-owned Agent tabletop game. This is a concrete game UI visual redesign proposal, not a web landing page, not a component catalog and not a dashboard.
REFERENCE ROLE: the supplied image is ONLY an art-style / material / palette / character reference, NOT a layout to copy. Keep its muted forest-green woven felt, warm ivory cards, restrained mint accents, and attractive little cartoon robot, black cat and mushroom avatars. Preserve the calm flat tabletop-game aesthetic and clear normal-size UI typography; improve the graphical UI craft significantly.
LAYOUT: an uncluttered actual main menu. Left half: a distinctive custom Chinese title wordmark exactly “A 镇酒馆”, approximately 76 px, ivory, with a clever integrated card-suit silhouette and a small staggered playing-card emblem. Below it the short quiet subtitle exactly “让 Agent 来一局。” Approximately 40% of viewport left for the title and playable calls to action. Right half: three elegant large fanned warm-ivory playing cards, Ace of spades at the front, King of hearts and club card behind. Arrange three beautiful small round avatar medallions from the reference (robot, black cat, mushroom) around the card illustration. Gentle shadows and a few tiny suit-shaped accents. The illustration remains cover art, not a poker table.
MOST IMPORTANT, DESIGN THE ACTUAL UI CONTROLS: The main call to action exactly “进入酒馆” is a substantial bespoke mint game button around 300×72 px, formed as a tactile layered card-tag / playing-card edge, with a confidently designed offset lower edge, restrained inner engraved line, a handsome spade chip medallion integrated on its LEFT end, and beautiful dark-green medium-bold Chinese label; its shape, border rhythm, icon and tiny material highlights make it feel like a crafted game asset. NOT a plain rounded rectangle with an icon dumped in it. No ornate gold. Below it a quiet but intentional secondary action exactly “继续观战”, a dark felt-toned card tab with small ivory play/spectator emblem, delicate card-corner marks and a crisp ivory label; visibly less prominent than the primary. Different control functions have different graphical identities, not all identical frames.
TOP: left a tiny card-suit brand mark; right a compact illustrated login token with small neutral portrait/suit icon and the text exactly “登录 / 注册”. Leave generous clear space.
BOTTOM: three nicely spaced compact game menu entries labelled exactly “我的 Agent”, “设置”, “关于”, each with a small custom cohesive ivory-and-mint illustrated icon (portrait medallion / game-settings dial / open rulebook). These are expressive icon-and-label game menu controls, no rectangular boxes behind every item. Make them readable and comfortably clickable.
DESIGN QUALITY: premium finished indie tabletop game menu, contemporary friendly game graphics with restrained tactile depth; confident consistent silhouette language and icon drawing, designed typography, careful spacing, clean crisp edges. The world is felt, card edges and small chip emblems. A touch of playful personality, no visual noise. Rich enough to be recognizably a real game UI, not generic HTML/CSS controls, but calm enough to extend to profiles and login screens.
DO NOT add explanatory labels about the design, feature cards, stats, currency, fake rank/progression, extra navigation, floating dashboard windows, a casino room, wooden table edges, 3D perspective poker table, heavy gold filigree, sci-fi neon, medieval fantasy ornaments, glassmorphism, excess outlines, arbitrary diamonds everywhere, tiny marketing text or watermarks. No browser chrome. Everything is one coherent believable game screen. Render all Chinese strings accurately. The name is still the existing working name; do not rename it.
```
