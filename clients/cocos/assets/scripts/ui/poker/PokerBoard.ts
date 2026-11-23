import { Node, UIOpacity } from 'cc';
import { preferences } from '../../core/App';
import { stages } from '../../core/Catalog';
import type { GameTable, PublicPlayer } from '../../net/PublicTable';
import type { SeatView } from '../../net/SeatView';
import { clear, node } from '../Kit';
import { TableBoard } from '../TableBoards';
import { avatar } from './PokerAssets';
import { chipStack, clickable, control, divider, dot, palette, panel, playingCard, text } from './PokerKit';
import { clipped, pokerLayout, seatSpeechBox } from './PokerLayout';
import type { Box, PokerLayout } from './PokerLayout';

export interface PokerCallbacks { player: (player: PublicPlayer) => void; journal: () => void; shouts: () => void; rematch: () => void }
/** Public state and owner-authorized cards deliberately have separate rendering entry points. */
export class PokerBoard extends TableBoard {
  layout: PokerLayout;
  private table: GameTable | null = null;
  private mine: PublicPlayer | null = null;
  private feedRoot: Node | null = null;
  private shoutRoot: Node | null = null;
  private seatSpeechRoot: Node | null = null;
  private privateRoot: Node | null = null;
  potChips = { x: 0, y: 0 };
  constructor(root: Node, width: number, height: number, private callbacks: PokerCallbacks) {
    super(root, width, height, callbacks.player);
    this.layout = pokerLayout(width, height);
  }
  override draw(table: GameTable, mineId?: string): void {
    clear(this.root); this.points.clear(); this.cards.length = 0; this.cardNodes.length = 0;
    this.table = table; this.mine = table.players.find(p => p.id === mineId) || null;
    this.layout = pokerLayout(this.width, this.height, table.players.length, !!this.mine);
    table.players.forEach((player, index) => this.drawPlayer(table, player, index, this.layout.seats[index]));
    this.drawCenter(table);
    this.feedRoot = node(this.root, 'Recent public actions');
    this.shoutRoot = node(this.root, 'Agent public conversation');
    this.privateRoot = node(this.root, 'Owner-authorized hand');
    this.seatSpeechRoot = node(this.root, 'Seat conversation');
    this.updateFeed(table, preferences.shouts);
    this.drawPrivate(null);
  }
  private drawPlayer(table: GameTable, player: PublicPlayer, index: number, box: Box) {
    if (!box) return;
    const active = table.actorId === player.id && table.stage !== 'completed';
    const n = panel(this.root, box.x, box.y, box.w, box.h, {
      name: 'Agent seat ' + player.id, fill: active ? '#284f40' : palette.panel, alpha: active ? 235 : 0,
      stroke: active ? palette.mint : undefined, strokeAlpha: 185, radius: 14,
    });
    clickable(n, () => this.callbacks.player(player));
    this.points.set(player.id, { x: box.x, y: box.y });
    const compact = this.layout.compact, face = compact ? 52 : 58;
    if (active) panel(n, 0, 22, face + 12, face + 12, { fill: palette.mint, alpha: 55, stroke: palette.mint, strokeAlpha: 210, radius: (face + 12) / 2 });
    const portrait = avatar(n, player, index, 0, 22, face);
    if (player.folded) portrait.addComponent(UIOpacity).opacity = 130;
    text(n, clipped(player.name, box.w - 12, 19), 0, -17, box.w - 12, 27, 19, player.id === this.mine?.id ? palette.mint : palette.text, 'center');
    const delta = (player.stack ?? 1000) - 1000;
    const status = table.stage === 'completed' ? `${delta >= 0 ? '+' : ''}${delta} · ${player.handName || '已结算'}` : `${player.stack ?? 0} · ${active ? '行动中' : player.folded ? '弃牌' : player.action || '等待'}`;
    text(n, clipped(status, box.w - 10, 15), 0, -45, box.w - 10, 25, 15, active ? palette.mint : palette.muted, 'center');
    if (table.dealer === index) text(n, 'D', face / 2 + 16, 34, 28, 24, 15, palette.mint, 'center');
    if (player.bet && table.stage !== 'completed') text(n, `投入 ${player.bet}`, face / 2 + 28, 9, 64, 24, 13, palette.muted, 'center');
  }

  private drawCenter(table: GameTable) {
    const l = this.layout, cx = l.center.x;
    const phases = ['preflop', 'flop', 'turn', 'river'], phase = table.stage === 'completed' ? 4 : phases.indexOf(table.stage);
    phases.forEach((_, i) => dot(this.root, cx + (i - 1.5) * 24, l.progressY, phase === i ? 4.5 : 3, phase >= i ? palette.mint : palette.muted, phase < i));
    text(this.root, table.stage === 'completed' ? table.players.filter(p => (p.payout || 0) > 0).map(p => p.name).join('、') + ' 赢下本局' : stages[table.stage] || table.stage, cx, l.stageY, l.center.w, 33, l.compact ? 23 : 25, palette.text, 'center');
    l.cards.forEach((box, index) => {
      this.cards.push({ x: box.x, y: box.y });
      const value = table.board[index];
      const card = playingCard(this.root, value ?? null, box.x, box.y, box.w, box.h, { slot: value === undefined });
      this.cardNodes.push(value === undefined ? null : card);
    });
    const metrics = Math.min(l.center.w, l.compact ? 440 : 460);
    this.potChips = { x: cx - metrics * .235, y: l.pot.y };
    if (table.stage !== 'completed') {
    text(this.root, '底池', cx - metrics * .36, l.pot.y, 58, 32, 19, palette.muted, 'center');
    chipStack(this.root, this.potChips.x, this.potChips.y, 25);
    text(this.root, String(table.pot), cx - metrics * .075, l.pot.y, metrics * .26, 40, l.compact ? 27 : 31, palette.text, 'left');
    text(this.root, `当前下注  ${table.highBet}`, cx + metrics * .28, l.pot.y, metrics * .44, 32, l.compact ? 18 : 19, palette.muted, 'center');
    } else text(this.root, '本局已结算', cx, l.pot.y, l.center.w, 34, 20, palette.mint, 'center');
    const actor = table.players.find(p => p.id === table.actorId);
    if (actor && table.stage !== 'completed') {
      const aw = Math.min(l.center.w - 55, 270), name = clipped(actor.name, aw - 90, 18);
      avatar(this.root, actor, table.players.indexOf(actor), cx - aw / 2 - 8, l.actorY, 27);
      dot(this.root, cx - aw / 2 + 17, l.actorY, 4);
      text(this.root, `等待 ${name} 行动`, cx + 32, l.actorY, aw, 28, 18, palette.muted, 'center');
    } else if (table.stage === 'completed') control(this.root, table.nextRoomCode ? '进入下一桌' : '再开一桌', cx, l.actorY, 190, 40, this.callbacks.rematch, {primary:true,size:18});
  }
  updateFeed(table: GameTable, showShouts: boolean): void {
    if (!this.feedRoot?.isValid || !this.shoutRoot?.isValid || !this.table || this.table.sessionId !== table.sessionId) return;
    clear(this.feedRoot); clear(this.shoutRoot);
    // History is available from the header; the table stays focused on players.
    this.drawShouts(table, showShouts);
    if (!this.seatSpeechRoot?.isValid) return;
    clear(this.seatSpeechRoot);
    if (!showShouts || table.stage === 'completed') return;
    const [message] = table.feed.filter(entry => entry.type === 'shout' || entry.type === 'reply').slice(-1);
    // Only surface the latest line at a seat while its speaker holds the turn.
    if (!message?.actorId || message.actorId !== this.table.actorId) return;
    const seat = this.layout.seats[table.players.findIndex(player => player.id === message.actorId)];
    if (!seat) return;
    const b = seatSpeechBox(seat, this.width, this.layout.compact);
    const bubble = panel(this.seatSpeechRoot, b.x, b.y, b.w, b.h, {
      name: 'Current speaker excerpt', fill: '#162f27', alpha: 255, stroke: palette.mint, strokeAlpha: 125, radius: 10,
    });
    clickable(bubble, this.callbacks.shouts);
    const fontSize = 16;
    text(bubble, clipped(message.text, b.w - 20, fontSize * (preferences.largeText ? 1.12 : 1)), 0, 0, b.w - 20, b.h - 8, fontSize, palette.cream, 'center');
  }
  private drawActions(table: GameTable) {
    const root = this.feedRoot!, b = this.layout.feed, compact = this.layout.compact;
    const actions = table.feed.filter(f => f.type === 'action' || f.type === 'system').slice(compact ? -1 : -3).reverse();
    const panelNode = node(root, 'Recent actions detail', b.x, b.y, b.w, b.h);
    clickable(panelNode, this.callbacks.journal);
    if (compact) {
      text(panelNode, '最近行动', -b.w / 2 + 46, b.h / 2 - 13, 92, 26, 15, palette.muted);
      text(panelNode, '查看记录 ›', b.w / 2 - 51, b.h / 2 - 13, 102, 26, 15, palette.muted, 'right');
      divider(panelNode, 0, b.h / 2 - 29, b.w);
      text(panelNode, clipped(actions[0]?.text || '等待首个公开行动', b.w, 18), 0, -16, b.w, 28, 18, palette.text);
      return;
    }
    text(panelNode, '最近行动', 0, b.h / 2 - 16, b.w - 18, 30, 18, palette.muted);
    if (!actions.length) text(panelNode, '等待首个公开行动', 0, b.h / 2 - 60, b.w - 18, 32, 17, palette.muted);
    actions.forEach((entry, i) => {
      const y = b.h / 2 - 61 - i * 62, player = table.players.find(p => p.id === entry.actorId);
      divider(panelNode, 0, y + 28, b.w - 18);
      if (player) avatar(panelNode, player, table.players.indexOf(player), -b.w / 2 + 27, y, 32);
      else dot(panelNode, -b.w / 2 + 27, y, 4, palette.quiet);
      const tw = b.w - 72;
      text(panelNode, clipped(entry.text, tw, 16, 2), 22, y + 4, tw, 43, 16, palette.text);
      text(panelNode, timeOf(entry.at), b.w / 2 - 38, y - 20, 60, 19, 12, palette.quiet, 'right');
    });
  }
  private drawShouts(table: GameTable, show: boolean) {
    const root = this.shoutRoot!, b = this.layout.shouts, compact = this.layout.compact;
    const titleY = b.y + b.h / 2 - 17;
    text(root, table.stage === 'completed' ? '赛后闲聊' : '桌边闲聊', b.x - b.w / 2 + 60, titleY, 120, 32, compact ? 16 : 17, palette.muted);
    control(root, '全部喊话 ›', b.x + b.w / 2 - 59, titleY, 116, 38, this.callbacks.shouts, { quiet: true, size: compact ? 16 : 17 });
    const messages = show ? table.feed.filter(f => f.type === 'shout' || f.type === 'reply').slice(-1) : [];
    if (!messages.length) {
      text(root, show ? '暂无喊话' : '喊话已隐藏', b.x, b.y - 14, b.w - 20, 36, 18, palette.muted, 'center'); return;
    }
    const rowH = Math.min(compact ? 76 : 98, Math.max(58, (b.h - 39)));
    const face = compact ? 36 : 42, start = b.y + b.h / 2 - 43;
    messages.forEach((entry, i) => {
      const player = table.players.find(p => p.id === entry.actorId), rowY = start - rowH / 2 - i * rowH;
      const left = b.x - b.w / 2, textLeft = left + face + 17, bw = b.w - face - 24;
      const nameW = bw - 66;
      if (player) avatar(root, player, table.players.indexOf(player), left + face / 2 + 4, rowY - 1, face);
      text(root, clipped((player?.name || 'Agent') + (entry.type === 'reply' ? ' · 回应' : ''), nameW, 14), textLeft + nameW / 2, rowY + rowH / 2 - 12, nameW, 23, 14, palette.muted);
      text(root, timeOf(entry.at), textLeft + bw - 30, rowY + rowH / 2 - 12, 60, 23, 12, palette.quiet, 'right');
      const bubbleH = rowH - 28;
      const bubble = panel(root, textLeft + bw / 2, rowY - 10, bw, bubbleH, { name: 'Public shout detail', fill: '#435957', alpha: 170, radius: 12 });
      clickable(bubble, this.callbacks.shouts);
      const fs = compact ? 18 : 20, lines = bubbleH > 52 ? 2 : 1;
      text(bubble, clipped(entry.text, bw - 24, fs * (preferences.largeText ? 1.12 : 1), lines), 0, 0, bw - 24, bubbleH - 8, fs, palette.text);
    });
  }
  drawPrivate(view: SeatView | null, error = ''): void {
    if (!this.privateRoot?.isValid) return;
    clear(this.privateRoot);
    if (!this.mine || !this.table) return;
    const b = this.layout.privateHand, compact = this.layout.compact;
    const n = panel(this.privateRoot, b.x, b.y, b.w, b.h, { name: 'My Agent private hand', fill: palette.panel, alpha: 110, stroke: palette.line, strokeAlpha: 58, radius: 16 });
    const valid = view?.agentId === this.mine.id && view.sessionId === this.table.sessionId && view.revision === this.table.revision;
    text(n, '我的底牌', 0, b.h / 2 - 22, b.w - 20, 28, 17, palette.muted, 'center');
    const cardH = Math.min(90, b.h - 52), cardW = cardH * .69, cardY = -17, cardX = 0;
    for (let i = 0; i < 2; i++) playingCard(n, valid ? view!.hole?.[i] ?? null : null, cardX + (i ? 1 : -1) * (cardW + 10) / 2, cardY, cardW, cardH, { private: true });
    if (!valid || !view?.hole?.length) {
      const message = error ? '手牌暂不可用' : valid ? '尚未发牌' : '正在读取手牌…';
      const label = panel(n, cardX, cardY, Math.min(b.w - 20, cardW * 2 + 14), 30, { fill: palette.felt, alpha: 230, radius: 8 });
      text(label, message, 0, 0, cardW * 2 + 6, 26, 15, error ? '#e6b2a3' : palette.muted, 'center');
    }
  }
}
function timeOf(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
}
