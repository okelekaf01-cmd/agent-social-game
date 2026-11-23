import { Node, Graphics } from 'cc';
import { node, rect, ellipse, label, color, palette } from './Kit';
const coats = ['#dea763', '#82aaac', '#7da58a', '#a295bb', '#be8c73', '#b7b982', '#bb7e7d', '#83a8b1', '#b7a68a'];
export function portrait(parent: Node, index: number, x: number, y: number, size = 68, asleep = false) {
  const n = node(parent, 'Pixel guest ' + index, x, y, size, size); const g = n.addComponent(Graphics); const k = size / 16;
  const tile = (a: number, b: number, w: number, h: number, c: string) => {
    const fill = color(c); if (asleep) { const grey = Math.round((fill.r * .3 + fill.g * .59 + fill.b * .11) * .7); fill.r = fill.g = fill.b = grey; }
    g.fillColor = fill; g.rect((a - 8) * k, (8 - b - h) * k, w * k, h * k); g.fill();
  };
  tile(4, 0, 8, 3, index === 3 ? '#313244' : '#453023'); tile(3, 2, 10, 4, '#453023');
  tile(4, 3, 8, 7, '#eac29a'); tile(3, 3, 3, 3, '#453023'); tile(10, 3, 3, index % 2 ? 5 : 3, '#453023');
  tile(5, 6, 2, 2, '#162b30'); tile(9, 6, 2, 2, '#162b30'); tile(7, 9, 2, 1, '#b47a65');
  tile(6, 10, 4, 2, '#dfae83'); tile(3, 12, 10, 4, coats[index % 9]); tile(1, 13, 3, 3, coats[index % 9]); tile(12, 13, 3, 3, coats[index % 9]);
  tile(7, 12, 2, 4, '#e8d8b1'); if (index === 1 || index === 5) { tile(4, 6, 4, 1, '#344447'); tile(9, 6, 4, 1, '#344447'); }
  if (index === 0) { tile(2, 0, 4, 3, '#e8b976'); tile(10, 0, 4, 3, '#e8b976'); }
  return n;
}
export function card(parent: Node, value: number | null, x: number, y: number, w = 54, h = 76) {
  const n = rect(parent, 'Playing card', x, y, w, h, value === null ? '#274c5a' : palette.cream, '#c8b282');
  if (value === null) {
    const g = node(n, 'Card back pattern').addComponent(Graphics); g.strokeColor = color('#6b9596'); g.lineWidth = 2;
    for (let a = -w / 2 + 6; a < w / 2; a += 9) { g.moveTo(a, -h / 2 + 6); g.lineTo(Math.min(w / 2 - 5, a + 20), h / 2 - 6); } g.stroke();
    return n;
  }
  const rank = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'][value % 13]; const suit = ['♠', '♥', '♣', '♦'][Math.floor(value / 13)]; const c = suit === '♦' || suit === '♥' ? '#a3463e' : palette.ink;
  label(n, rank, -w * .22, h * .28, w * .3, w * .5, c); label(n, suit, 0, -h * .08, w * .48, w * .9, c); return n;
}
export function chips(parent: Node, x: number, y: number, amount?: number) {
  const n = node(parent, 'Chips', x, y, 40, 36);
  for (let i = 0; i < 3; i++) ellipse(n, 'Chip', i * 5 - 5, i * 5, 13, 6, i % 2 ? '#9d5148' : '#d6b478', '#f5ddae', 2);
  if (amount !== undefined) label(n, String(amount), 0, -19, 19, 100); return n;
}
export function moon(parent: Node, x: number, y: number, size = 80, night = true) {
  const n = node(parent, night ? 'Moon' : 'Sun', x, y, size, size);
  ellipse(n, 'Moon disc', 0, 0, size / 2, size / 2, night ? '#e1d8b4' : '#dfad65');
  if (night) ellipse(n, 'Crescent', size * .24, size * .14, size * .44, size * .44, '#272d43'); return n;
}
export function tavern(parent: Node, w: number, h: number) {
  rect(parent, 'Night walls', 0, 0, w, h, '#152a30');
  rect(parent, 'Wood floor', 0, -h * .29, w, h * .42, '#3c2e28');
  for (let y = -h / 2; y < -h * .08; y += 40) rect(parent, 'Floor seam', 0, y, w, 2, '#291f1d');
  for (let x = -w / 2; x < w / 2; x += 120) rect(parent, 'Wall post', x, h * .1, 20, h * .8, '#50372a', '#725038');
  rect(parent, 'Beam', 0, h * .32, w, 26, '#563b2b', '#836040');
  const wx = w * .23, wy = h * .13, ww = Math.min(280, w * .32), wh = h * .3;
  rect(parent, 'Window frame', wx, wy, ww + 26, wh + 26, '#765639', '#b48a54');
  rect(parent, 'Window', wx, wy, ww, wh, '#233f53'); moon(parent, wx + ww * .13, wy + wh * .15, 64);
  rect(parent, 'Window mullion', wx, wy, 10, wh, '#765639'); rect(parent, 'Window mullion', wx, wy, ww, 10, '#765639');
  for (let i = 0; i < 7; i++) rect(parent, 'Star', wx + Math.sin(i * 4) * ww * .4, wy + Math.cos(i * 3) * wh * .4, 3, 3, '#e3dfc3');
  const lx = -w * .43; rect(parent, 'Lantern wire', lx, h * .39, 3, 70, '#b89769');
  ellipse(parent, 'Warm light', lx, h * .29, 48, 58, '#354037');
  rect(parent, 'Lantern', lx, h * .29, 35, 50, '#caa263', '#e9ca91'); rect(parent, 'Lantern glow', lx, h * .29, 19, 29, '#f5daa3');
  const tx = w * .22, ty = -h * .18;
  rect(parent, 'Table legs', tx, ty - 92, 190, 90, '#54382a');
  ellipse(parent, 'Tavern table', tx, ty, Math.min(260, w * .36), 120, '#7d5a37', '#b08b52', 10);
  ellipse(parent, 'Green cloth', tx, ty + 5, Math.min(230, w * .32), 92, '#2a5548', '#45806a', 4);
  card(parent, 37, tx - 36, ty + 14, 42, 58); card(parent, null, tx + 17, ty + 8, 42, 58); chips(parent, tx + 83, ty);
}
