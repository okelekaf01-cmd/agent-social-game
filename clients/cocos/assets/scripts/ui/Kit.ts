import { Node, UITransform, Graphics, Color, Label, Layers, tween, Vec3 } from 'cc';
import { preferences } from '../core/App';
export const palette = { ink: '#142526', cream: '#f5e8c9', gold: '#e2ba73', wood: '#52382b', edge: '#99704b', felt: '#2e654e', violet: '#655575', muted: '#afa58f' };
export const color = (hex: string, alpha = 255) => { const c = new Color(); Color.fromHEX(c, hex); c.a = alpha; return c; };
export function node(parent: Node, name: string, x = 0, y = 0, w = 1, h = 1): Node {
  const n = new Node(name); n.layer = Layers.Enum.UI_2D; parent.addChild(n); n.setPosition(x, y); n.addComponent(UITransform).setContentSize(w, h); return n;
}
export function rect(parent: Node, name: string, x: number, y: number, w: number, h: number, fill: string, stroke?: string, alpha = 255) {
  const n = node(parent, name, x, y, w, h); const g = n.addComponent(Graphics); g.fillColor = color(fill, alpha); g.rect(-w / 2, -h / 2, w, h); g.fill();
  if (stroke) { g.lineWidth = 3; g.strokeColor = color(stroke); g.rect(-w / 2, -h / 2, w, h); g.stroke(); } return n;
}
export function ellipse(parent: Node, name: string, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, line = 3) {
  const n = node(parent, name, x, y, rx * 2, ry * 2); const g = n.addComponent(Graphics); g.fillColor = color(fill); g.ellipse(0, 0, rx, ry); g.fill();
  if (stroke) { g.strokeColor = color(stroke); g.lineWidth = line; g.ellipse(0, 0, rx, ry); g.stroke(); } return n;
}
export function label(parent: Node, text: string, x: number, y: number, size = 24, width = 320, fill = palette.cream, height = size * 1.6) {
  const n = node(parent, text.slice(0, 22), x, y, width, height); const l = n.addComponent(Label);
  l.string = text; l.fontFamily = 'Microsoft YaHei'; l.fontSize = size * (preferences.largeText ? 1.12 : 1); l.lineHeight = size * 1.4;
  l.color = color(fill); l.horizontalAlign = Label.HorizontalAlign.CENTER; l.verticalAlign = Label.VerticalAlign.CENTER; l.overflow = Label.Overflow.SHRINK; l.enableWrapText = true;
  return l;
}
interface FocusItem { node: Node; action: () => void }
let items: FocusItem[] = []; let focusIndex = -1; let scope: Node | null = null; let focusMark: Node | null = null;
export function registerFocus(n: Node, action: () => void) {
  items = items.filter(item => item.node.isValid); items.push({ node: n, action });
}
export function resetFocus() { items = []; focusIndex = -1; scope = null; focusMark = null; }
export function focusScope(n: Node | null) { scope = n; focusIndex = -1; focusMark?.destroy(); focusMark = null; }
function visible(n: Node) { if (!n.isValid || !n.activeInHierarchy) return false; if (!scope) return true; for (let p: Node | null = n; p; p = p.parent) if (p === scope) return true; return false; }
export function keyboardFocus(activate: boolean, backwards = false) {
  const active = items.filter(i => visible(i.node)); if (!active.length) return;
  if (activate) { if (focusIndex >= 0) active[focusIndex % active.length].action(); return; }
  focusIndex = (focusIndex + (backwards ? -1 : 1) + active.length) % active.length;
  focusMark?.destroy(); const target = active[focusIndex].node, s = target.getComponent(UITransform)!.contentSize;
  focusMark = rect(target, 'Keyboard focus', 0, -s.height / 2 + 5, s.width - 12, 4, palette.cream);
}
export function button(parent: Node, text: string, x: number, y: number, w: number, h: number, action: () => void, primary = false, enabled = true) {
  const n = rect(parent, text, x, y - 4, w, h, '#251d18');
  rect(n, 'Face', 0, 4, w, h, enabled ? primary ? palette.gold : palette.wood : '#3e3932', enabled ? primary ? '#f6d69b' : palette.edge : '#5b5447');
  label(n, text, 0, 4, 24, w - 16, primary ? palette.ink : enabled ? palette.cream : palette.muted, h - 8);
  if (enabled) {
    n.on(Node.EventType.TOUCH_START, () => { n.setScale(.97, .97, 1); });
    n.on(Node.EventType.TOUCH_CANCEL, () => n.setScale(1, 1, 1));
    n.on(Node.EventType.TOUCH_END, () => { n.setScale(1, 1, 1); action(); });
    items = items.filter(item => item.node.isValid); items.push({ node: n, action });
  }
  return n;
}
export function clear(n: Node) { for (const child of n.children.slice()) child.destroy(); }
export function enter(n: Node) { if (preferences.reducedMotion) return; n.setScale(.96, .96, 1); tween(n).to(.18, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start(); }
