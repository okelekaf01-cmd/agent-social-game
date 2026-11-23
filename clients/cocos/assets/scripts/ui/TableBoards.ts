import { avatar } from './poker/PokerAssets';
import { panel as softPanel, text as softText, clickable, scrollText, control } from './poker/PokerKit';
import { Node, tween, Vec3, Graphics } from 'cc';
import type { GameTable, PublicPlayer } from '../net/PublicTable';
import { roles, stages } from '../core/Catalog';
import { preferences } from '../core/App';
import { node, rect, ellipse, label, clear, color, palette } from './Kit';
import { portrait, card, chips, moon } from './PixelArt';
export interface Point { x: number; y: number }
export class TableBoard {
  readonly points = new Map<string, Point>(); readonly cards: Point[] = []; readonly cardNodes: (Node | null)[] = [];
  constructor(readonly root: Node, readonly width: number, readonly height: number, private detail: (player: PublicPlayer) => void, private rematch?: () => void) {}
  draw(table: GameTable, mineId?: string) {
    clear(this.root); this.points.clear(); this.cards.length = 0; this.cardNodes.length = 0;
    if (table.kind === 'werewolf') { this.drawVillage(table, mineId); return; }
    const poker = table.kind === 'texas-holdem', night = table.stage === 'night';
    const w = this.width, h = this.height, mobile = w < 800;
    const rx = w * (mobile ? .33 : .37), ry = h * .32;
    rect(this.root, 'Room backdrop', 0, 0, w, h, poker ? '#192e2b' : night ? '#242b3f' : '#2b3835');
    for (let y = -h / 2 + 24; y < h / 2; y += 52) rect(this.root, 'Floor boards', 0, y, w, 2, poker ? '#20342e' : '#343b3b');
    ellipse(this.root, 'Table shadow', 0, -12, rx + 16, ry + 20, '#111d20');
    ellipse(this.root, 'Wood table rim', 0, 0, rx + 8, ry + 8, '#775239', '#ac8455', 8);
    ellipse(this.root, 'Table cloth', 0, 4, rx - 5, ry - 5, poker ? '#2b5a46' : night ? '#3b3d56' : '#3b584c', poker ? '#4a8166' : '#76738b', 3);
    ellipse(this.root, 'Stitched edge', 0, 4, rx - 24, ry - 22, poker ? '#2b5a46' : night ? '#3b3d56' : '#3b584c', poker ? '#568266' : '#67687b', 1);
    if (poker) this.pokerCenter(table, mobile);
    else this.wolfCenter(table, mobile, rx, ry);
    const pokerPositions = [[-.57, .95], [.57, .95], [1.13, 0], [.57, -.95], [-.57, -.95], [-1.13, 0]];
    table.players.forEach((player, i) => {
      let x: number, y: number;
      if (poker) { x = pokerPositions[i][0] * rx; y = pokerPositions[i][1] * ry; }
      else { const angle = Math.PI / 2 - i * 2 * Math.PI / 9; x = Math.cos(angle) * rx * 1.12; y = Math.sin(angle) * ry * 1.08; }
      const p = { x, y }; this.points.set(player.id, p);
      this.seat(table, player, i, p, mobile, player.id === mineId);
    });
    if (!poker && Object.keys(table.votes).length) {
      const g = node(this.root, 'Public vote paths').addComponent(Graphics); g.strokeColor = color('#e2ba73', 90); g.lineWidth = 2;
      for (const [from, target] of Object.entries(table.votes)) {
        const a = this.points.get(from), b = target && this.points.get(target);
        if (a && b) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
      } g.stroke(); g.node.setSiblingIndex(5);
    }
  }
  private drawVillage(table: GameTable, mineId?: string) {
    const w = this.width, h = this.height, mobile = w < 800, night = table.stage === 'night';
    const top = h / 2 - 10, seatH = mobile ? 118 : 112, gap = mobile ? 10 : 24;
    const sw = Math.min(210, (w - 48 - gap*2)/3), stride = mobile ? sw+gap : Math.min(w*.29, 360);
    const seatY = [top-seatH/2, -h/2+seatH*1.5+12, -h/2+seatH/2+6];
    table.players.forEach((p,i) => {
      const x = (i%3-1)*stride, y = seatY[Math.floor(i/3)];
      this.points.set(p.id,{x,y});
      const active = table.actorId === p.id;
      const n = softPanel(this.root,x,y,sw,seatH,{fill:night?'#303c52':'#37514b',alpha:active?200:0,stroke:active?'#8de2c0':undefined});
      clickable(n,()=>this.detail(p)); avatar(n,p,i,0,20,mobile?48:56);
      softText(n,p.name,0,-19,sw-8,26,19,p.id===mineId?'#8de2c0':'#edf2eb','center');
      const votes = Object.values(table.votes).filter(id=>id===p.id).length;
      softText(n,`${p.role ? roles[p.role] + (p.alive ? '' : '·出局') : p.alive ? '身份未知' : '已出局'}${votes ? ' · '+votes+'票' : active ? table.stage.includes('speech') ? ' · 发言中' : ' · 行动中' : ''}`,0,-44,sw-6,24,15,p.alive?'#afc2be':'#cb9c92','center');
    });
    const upper = top-seatH-8, lower = seatY[1]+seatH/2+16, bh = Math.max(160, upper-lower), bw = Math.min(w-50,760), cy=(upper+lower)/2;
    const box=softPanel(this.root,0,cy,bw,bh,{fill:night?'#263449':'#26493e',alpha:170,radius:24});
    const title=table.stage==='completed' ? table.winner==='wolves'?'狼人获胜':'好人获胜' : `第 ${table.day} ${night?'夜':'天'} · ${stages[table.stage]||table.stage}`;
    softText(box,title,0,bh/2-29,bw-32,40,27,'#edf2eb','center');
    const speaker=table.speech && table.players.find(p=>p.id===table.speech!.actorId);
    const last = (preferences.shouts ? table.feed : []).filter(f=>f.type==='shout'||f.type==='reply').slice(-1)[0];
    const body=table.stage==='completed' ? last ? `${table.players.find(p=>p.id===last.actorId)?.name||'Agent'}：${last.text}` : '身份已揭晓'
      : night ? '夜间行动中'
      : table.stage.includes('speech') && table.speech ? `${speaker?.name||'Agent'}：\n${table.speech.text}`
      : table.stage.includes('vote') ? '投票中'
      : table.stage==='hunter' ? '猎人行动中' : '等待发言';
    const end = table.stage === 'completed';
    scrollText(box,body,0,end ? 7 : -17,bw-42,bh-86-(end?48:0),mobile?21:23);
    if (end && this.rematch) control(box,table.nextRoomCode?'进入下一桌':'再开一桌',0,-bh/2+29,190,40,this.rematch,{primary:true,size:18});
  }
  private pokerCenter(table: GameTable, mobile: boolean) {
    const cw = mobile ? 42 : 64, ch = mobile ? 61 : 90, gap = cw + 8;
    for (let i = 0; i < 5; i++) {
      const p = { x: (i - 2) * gap, y: 8 }; this.cards.push(p);
      if (table.board[i] !== undefined) this.cardNodes.push(card(this.root, table.board[i], p.x, p.y, cw, ch));
      else { this.cardNodes.push(null); rect(this.root, 'Empty card slot', p.x, p.y, cw, ch, '#244c3d', '#50765b'); }
    }
    label(this.root, stages[table.stage] || table.stage, 0, 80, 24, 290, palette.gold);
    chips(this.root, -45, -74); label(this.root, table.stage === 'completed' ? '本局结束' : `底池 ${table.pot}`, 28, -70, mobile ? 24 : 30, 190);
    if (table.stage === 'completed') label(this.root, '摊牌结束', 0, -113, 23, 270, palette.gold);
  }
  private wolfCenter(table: GameTable, mobile: boolean, rx: number, ry: number) {
    const compact = ry < 130;
    if (table.stage === 'night') {
      moon(this.root, 0, compact ? 18 : 26, compact ? 76 : mobile ? 78 : 100);
      label(this.root, `第 ${table.day} 夜`, 0, compact ? -39 : -49, 27, 240, palette.gold);
    } else if (table.stage === 'completed') {
      moon(this.root, 0, compact ? 20 : 38, compact ? 64 : 74, false);
      label(this.root, table.winner === 'wolves' ? '狼人获胜' : '好人获胜', 0, compact ? -32 : -27, compact ? 27 : 31, 260, palette.gold);
    } else if (table.speech && table.stage.includes('speech')) {
      const pw = Math.min(mobile ? 216 : 460, rx * 1.35), ph = Math.min(mobile ? 194 : 216, Math.max(96, ry * 2.16 - 136));
      const p = rect(this.root, 'Speech paper', 0, 5, pw, ph, palette.cream, '#b79965');
      const speaker = table.players.find(p => p.id === table.speech!.actorId);
      label(p, speaker?.name || '发言', 0, ph / 2 - 23, 23, pw - 24, '#6f5132');
      label(p, table.speech.text, 0, -20, mobile || compact ? 21 : 25, pw - 28, palette.ink, ph - 52);
    } else {
      moon(this.root, 0, compact ? 20 : 38, compact ? 64 : 74, false);
      label(this.root, `第 ${table.day} 天 · ${stages[table.stage] || table.stage}`, 0, compact ? -32 : -38, compact ? 25 : 28, 430, palette.gold);
    }
  }
  private seat(table: GameTable, player: PublicPlayer, index: number, point: Point, mobile: boolean, isMine: boolean) {
    const poker = table.kind === 'texas-holdem', active = table.actorId === player.id && table.stage !== 'completed';
    const sw = poker ? mobile ? 126 : 152 : mobile ? 106 : 120, sh = poker ? mobile ? 148 : 168 : mobile ? 100 : 116;
    const seat = rect(this.root, player.name, point.x, point.y, sw, sh, player.alive ? '#22362f' : '#303738', active || isMine ? palette.gold : '#736044');
    seat.on(Node.EventType.TOUCH_END, () => this.detail(player));
    const faceSize = poker ? mobile ? 48 : 60 : mobile ? 44 : 56;
    const face = portrait(seat, index, 0, poker ? 39 : mobile ? 21 : 28, faceSize, !player.alive);
    if (active && !preferences.reducedMotion) tween(face).repeatForever(tween(face).to(.55, { position: new Vec3(0, (poker ? 39 : mobile ? 21 : 28) + 4, 0) }).to(.55, { position: new Vec3(0, poker ? 39 : mobile ? 21 : 28, 0) })).start();
    label(seat, player.name, 0, poker ? 1 : -12, mobile ? 21 : 24, sw - 10, isMine ? palette.gold : palette.cream);
    if (poker) {
      label(seat, `${player.stack || 0}`, 0, -26, mobile ? 22 : 26, sw - 14, palette.gold);
      const action = player.handName || player.action;
      label(seat, action, 0, -sh / 2 + 20, mobile ? 22 : 23, sw - 8, player.folded ? palette.muted : palette.cream);
      const holeX = point.x > 0 ? -sw / 2 - 14 : sw / 2 + 14;
      const below = mobile && Math.abs(point.y) < 5;
      for (let i = 0; i < 2; i++) card(seat, player.hole?.[i] ?? null, below ? i ? 14 : -14 : holeX + (i ? 12 : -12), below ? -sh / 2 - 26 : 11, mobile && !below ? 22 : 30, mobile && !below ? 34 : 44);
      if (player.bet && table.stage !== 'completed') {
        const length = Math.hypot(point.x, point.y), bx = point.x - point.x / length * (mobile ? 81 : 106), by = point.y - point.y / length * (mobile ? 91 : 112);
        if (Math.abs(point.y) < 5) chips(this.root, mobile ? point.x : bx, mobile ? point.y + sh / 2 + 22 : by - 40, player.bet);
        else chips(this.root, bx, by, player.bet);
      }
      if (table.dealer === index) ellipse(seat, 'Dealer', sw / 2 - 15, sh / 2 - 15, 11, 11, palette.cream);
    } else {
      const voteCount = Object.values(table.votes).filter(v => v === player.id).length;
      label(seat, player.role ? roles[player.role] : !player.alive ? '已出局' : voteCount ? `${voteCount} 票` : player.action, 0, -sh / 2 + 17, mobile ? 19 : 21, sw - 10, player.role === 'wolf' ? '#ecaaa0' : active ? palette.gold : palette.muted);
    }
  }
}
