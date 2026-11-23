import { panel, control } from './poker/PokerKit';
import { Node } from 'cc';
import type { GameTable } from '../net/PublicTable';
import type { SeatView } from '../net/SeatView';
import { roles } from '../core/Catalog';
import { rect, label, button, palette } from './Kit';
import { card } from './PixelArt';
export function drawSeatDock(parent: Node, table: GameTable, mineId: string, view: SeatView | null, width: number, clues: () => void, error = '') {
  const mine = table.players.find(p => p.id === mineId); if (!mine) return;
  const mobile = width < 800, w = Math.min(width - 24, 700), h = table.kind === 'texas-holdem' ? 128 : 98;
  const active = view?.isYourTurn && table.stage !== 'completed';
  const p = panel(parent, 0, 0, w, h, {fill:'#26493e',alpha:190,stroke:active?'#8de2c0':undefined,radius:16});
  const nameX = mobile ? -w * .35 : -w * .36;
  label(p, table.kind === 'texas-holdem' ? '我的手牌' : '我的身份', nameX, 20, mobile ? 23 : 26, mobile ? 120 : 170, '#8de2c0');
  label(p, active ? '正在行动' : !mine.alive ? table.kind === 'texas-holdem' ? '已弃牌' : '已出局' : table.stage === 'completed' ? '本局结束' : '等待行动', nameX, -24, 21, mobile ? 120 : 180);
  if (table.kind === 'texas-holdem') {
    const cw = mobile ? 60 : 70, ch = mobile ? 86 : 102, cx = mobile ? -8 : 0;
    card(p, view?.hole?.[0] ?? null, cx - cw * .6, 0, cw, ch); card(p, view?.hole?.[1] ?? null, cx + cw * .6, 0, cw, ch);
    label(p, String(mine.stack || 0), w * .35, 25, mobile ? 30 : 34, mobile ? 105 : 150, '#8de2c0');
    label(p, table.stage === 'completed' ? `${mine.handName || '本局结束'}\n${(mine.stack || 0) - 1000 >= 0 ? '+' : ''}${(mine.stack || 0) - 1000}` : view?.toCall ? `待跟 ${view.toCall}` : mine.action, w * .35, -16, 23, mobile ? 120 : 175, palette.cream, 64);
    if (!view) label(p, error ? '手牌暂不可用' : '读取手牌…', cx, -48, 18, 180);
  } else {
    label(p, view?.role ? roles[view.role] || view.role : error ? '身份暂不可用' : '读取身份…', 0, 15, mobile ? 30 : 34, w * .35, '#8de2c0');
    label(p, table.stage === 'completed' ? '身份已公开' : view?.role === 'witch' ? `解药 ${view.antidote ? 1 : 0} / 毒药 ${view.poison ? 1 : 0}` : '', 0, -23, 20, w * .45);
    control(p, '私有线索', w * .34, 0, mobile ? 124 : 176, 48, clues, { enabled:!!view, quiet:true });
  }
}
