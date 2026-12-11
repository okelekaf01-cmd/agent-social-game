import { savePortrait } from '../ui/poker/TablePortrait';
import { TavernBoard, drawTavernHeader, tavernTab, loadTavern, tavernReady } from '../ui/poker/TavernBoard';
import { Node, Label, tween, Vec3 } from 'cc';
import { SceneBase } from './SceneBase';
import { catalog, stages, roles } from './Catalog';
import { route, navigate, lobbyRoute, preferences, remember } from './App';
import type { GameKind, GameTable, PublicPlayer } from '../net/PublicTable';
import { TableSession } from '../net/TableSession';
import { readTable, readRoom, roomAction } from '../net/TableClient';
import { FrameQueue } from '../animation/FrameQueue';
import { frameEffects } from '../animation/FrameDiff';
import { TableEffects } from '../animation/TableEffects';
import { TableBoard } from '../ui/TableBoards';
import { node, rect, label, button as legacyButton, clear, enter, palette } from '../ui/Kit';
import { ensureProfile, readSeat, refreshProfile } from '../net/PlayerClient';
import type { SeatView } from '../net/SeatView';
import { seatMatchesFrame } from '../net/SeatViewGuard';
import { drawSeatDock } from '../ui/SeatDock';
import { PokerBoard } from '../ui/poker/PokerBoard';
import { PokerEffects } from '../animation/PokerEffects';
import { loadPokerAssets, feltSprite } from '../ui/poker/PokerAssets';
import { text as calmText, control, panel, palette as calm, playingCard, scrollText } from '../ui/poker/PokerKit';
function button(...args: Parameters<typeof legacyButton>) {
  const [parent, value, x, y, w, h, action, primary = false, enabled = true] = args;
  return control(parent, value, x, y, w, h, action, { primary, enabled, size: 20 });
}
export abstract class MatchScene extends SceneBase {
  abstract kind: GameKind;
  private session: TableSession | null = null; private id = '';
  private live: GameTable | null = null; private shown: GameTable | null = null;
  private receivedRevision = -1;
  private board: TableBoard | null = null; private effects: TableEffects | PokerEffects | null = null;
  private queue = new FrameQueue((frame, animate) => this.present(frame, animate));
  private connected = false; private error = ''; private statusLabel!: Label; private actorLabel!: Label;
  private footer!: Node; private shouts!: Node; private replayControls!: Node;
  private replayStep: number | null = null; private replayAbort: AbortController | null = null;
  private playing = false; private playClock = 0; private loadingReplay = false; private replayError = '';
  private hudClock = 0;
  private journalPage = 0; private journalMode: 'all' | 'shouts' = 'all';
  private mineId = ''; private seatView: SeatView | null = null; private privateAbort: AbortController | null = null;
  private dock!: Node; private layoutOwnInfo = false; private privateError = '';
  private cluesOpen = false;
  private get hasOwnSeat() { return !!this.live?.players.some(p => p.id === this.mineId); }
  protected begin() {
    void this.startSession();
  }
  private async startSession() {
    this.id = route().sessionId || ''; if (!this.id) { navigate(lobbyRoute(this.kind)); return; }
    try {
      const initial = await readTable(this.id, AbortSignal.timeout(10_000));
      if (this.closed) return;
      if (initial.status === 'waiting') { navigate({ ...lobbyRoute(this.kind), roomCode: initial.roomCode }); return; }
      if (initial.status === 'cancelled') { navigate(lobbyRoute(this.kind)); return; }
    } catch { /* The normal transport handles a failed initial read and reconnection. */ }
    await Promise.all([loadPokerAssets(), this.kind === 'texas-holdem' ? loadTavern() : Promise.resolve()]);
    try { await ensureProfile(); this.mineId = (await refreshProfile()).agentId; } catch { /* Public viewing still works without a local identity. */ }
    if (this.closed) return;
    this.redraw();
    remember(this.kind, this.id);
    this.session = new TableSession(this.kind, this.id, {
      frame: (table, snapshot) => {
        const sameRevision = this.receivedRevision === table.revision; this.receivedRevision = table.revision;
        this.live = table;
        if (this.replayStep === null) {
          if (!sameRevision || snapshot) this.queue.push(table, snapshot);
          else if (this.shown?.revision === table.revision) {
            this.shown = table; this.refreshHud(); this.drawReplay(); this.syncPokerFeed(table);
            if (this.hasOwnSeat && this.seatView?.revision !== table.revision && !this.privateAbort) void this.refreshPrivate(table);
          }
        }
      },
      feed: table => {
        if (!this.live || table.cursor >= this.live.cursor) this.live = table;
        this.syncPokerFeed(table);
        if (this.replayStep === null && this.shown && this.hasOwnSeat && !this.privateAbort && this.seatView?.revision !== this.shown.revision) void this.refreshPrivate(this.shown);
      },
      shout: (actor, text, reply) => { if (this.replayStep === null && preferences.shouts) this.showShout(actor, text, reply); },
      connection: (connected, error) => { this.connected = connected; this.error = error; this.refreshHud(); },
    });
    void this.session.start();
  }
  protected draw() {
    this.queue.reset(); this.effects?.reset();
    this.drawPoker();
  }
  private drawPoker() {
    const w = this.width, h = this.height, compact = w < 1000;
    if (this.kind === 'texas-holdem' && tavernReady()) rect(this.screen, 'Tavern dark backing', 0, 0, w, h, '#20160f');
    else feltSprite(this.screen, 0, 0, w, h);
    const useTavern = this.kind === 'texas-holdem' && tavernReady();
    const top = useTavern ? 48 : this.mobile ? 112 : 76, bottom = useTavern ? (this.replayStep === null ? 0 : 72) : (this.kind === 'werewolf' && this.hasOwnSeat ? 100 : 16) + (this.replayStep === null ? 0 : 74);
    if (useTavern) drawTavernHeader(this.screen,w,h/2);
    const arenaHeight = h - top - bottom, cy = (bottom - top) / 2;
    if (!useTavern) control(this.screen, '‹', -w / 2 + 32, h / 2 - 34, 40, 44, () => this.menu(), { quiet: true, size: 30 });
    const hdr = calmText(this.screen, useTavern ? 'A 镇酒馆 · 德州' : this.mobile ? catalog[this.kind].title : 'A 镇酒馆   /   ' + catalog[this.kind].title, -w / 2 + (useTavern ? 125 : this.mobile ? 150 : 180), h / 2 - (useTavern ? 24 : 34), useTavern ? 202 : this.mobile ? 180 : 285, 44, 22, useTavern ? '#f2c46b' : calm.text);
    if (useTavern) {
      hdr.getComponent(Label)!.string='德州';
      hdr.setPosition(-w/2+292,h/2-24);
    }
    this.statusLabel = calmText(this.screen, '', 0, this.mobile ? h / 2 - 83 : h / 2 - 34, this.mobile ? w - 48 : Math.max(190, Math.min(420,w-680)), 32, 16, calm.muted, this.mobile ? 'center' : 'left').getComponent(Label)!;
    this.footer = node(this.screen, 'Poker header actions', w / 2 - (this.mobile ? 120 : 145), h / 2 - (useTavern ? 24 : 34));
    this.actorLabel = label(this.screen, '', 0, 0); this.actorLabel.node.active = false;
    const arena = node(this.screen, 'Poker observation surface', 0, cy, w, arenaHeight);
    this.board = this.kind === 'werewolf' ? new TableBoard(arena, w, arenaHeight, p => this.playerDialog(p), () => { void this.rematch(); }) : new (useTavern ? TavernBoard : PokerBoard)(arena, w, arenaHeight, {
      player: p => this.playerDialog(p),
      rematch: () => { void this.rematch(); },
      journal: () => { this.journalMode = 'all'; this.journalPage = 0; this.journal(); },
      shouts: () => { this.journalMode = 'shouts'; this.journalPage = 0; this.journal(); },
    });
    this.effects = new PokerEffects(node(this.screen, 'Poker feedback', 0, cy));
    this.layoutOwnInfo = this.hasOwnSeat;
    if (this.shown) this.board.draw(this.shown, this.mineId);
    else calmText(arena, this.error || '正在进入牌局…', 0, 0, w - 60, 40, 24, calm.muted, 'center');
    this.shouts = node(this.screen, 'Poker communication lifecycle');
    this.dock = node(this.screen, 'Private seat', 0, -h/2+65+(this.replayStep===null?0:74));
    this.replayControls = node(this.screen, 'Poker replay controls', 0, -h / 2 + 44);
    this.refreshHud(); this.drawFooter(); this.drawReplay(); this.drawDock();
    if (this.shown && this.board instanceof PokerBoard) this.board.updateFeed(this.shown, preferences.shouts);
  }
  private syncPokerFeed(table: GameTable) {
    if (!this.shown || this.replayStep !== null) return;
    // Messages are immediate; confirmed action records follow the displayed game frame.
    const feed = table.feed.filter(f => f.type === 'shout' || f.type === 'reply' || f.cursor <= this.shown!.cursor);
    this.shown = { ...this.shown, feed, ...(table.revision === this.shown.revision ? { postgameUntil: table.postgameUntil, nextRoomCode: table.nextRoomCode } : {}) };
    this.refreshHud();
    if (this.board instanceof PokerBoard) this.board.updateFeed(this.shown, preferences.shouts);
    else if (this.shown.stage === 'completed') this.board?.draw(this.shown, this.mineId);
  }
  private present(table: GameTable, animate: boolean) {
    if (this.closed || !this.board) return;
    if (this.replayStep === null && this.live?.revision === table.revision && this.live.cursor >= table.cursor) table = this.live;
    const previous = this.shown; this.shown = table;
    if (this.layoutOwnInfo !== this.hasOwnSeat) this.redraw();
    if (!previous || previous.revision !== table.revision || previous.cursor !== table.cursor && this.replayStep !== null) {
      if (!animate) this.effects?.reset();
      this.board.draw(table, this.mineId); if (animate) { const events = frameEffects(previous, table); if (this.board instanceof TavernBoard) this.board.animate(events); else this.effects?.play(events, this.board); }
    }
    this.refreshHud(); this.drawFooter(); this.drawReplay(); this.drawDock();
    if (this.board instanceof PokerBoard) {
      this.board.updateFeed(table, preferences.shouts);
      if (this.replayStep === null && this.live) this.syncPokerFeed(this.live);
    }
    if (this.hasOwnSeat) void this.refreshPrivate(table);
  }
  private refreshHud() {
    if (!this.statusLabel) return;
    const table = this.shown;
    this.statusLabel.string = this.error || this.replayError || (table ? `${table.roomCode}  ·  ${this.replayStep !== null ? '回放' : table.stage === 'completed' ? table.postgameUntil && Date.now() < Date.parse(table.postgameUntil) ? `赛后交流 ${Math.max(0, Math.ceil((Date.parse(table.postgameUntil)-Date.now())/1000))}秒` : '已结束' : this.connected ? '直播' : '重连中'}` : '连接规则服务器');
    if (this.board instanceof TavernBoard && table && this.connected && !this.error && !this.replayError) this.statusLabel.string = '';
    const actor = table?.players.find(p => p.id === table.actorId);
    this.actorLabel.string = this.loadingReplay ? '正在读取回放…' : table?.stage === 'completed' ? this.kind === 'werewolf' ? table.winner === 'wolves' ? '狼人获胜' : '好人获胜' : `胜者 ${table.players.filter(p => (p.payout || 0) > 0).map(p => p.name).join('、')}` : actor ? `${actor.name} · ${actor.action}` : table?.stage === 'night' ? '夜间行动中' : '';
  }
  private drawFooter() {
    if (!this.footer) return; clear(this.footer);
    {
      const size = this.mobile ? 66 : 84, gap = size + 4;
      const tab=(title:string,x:number,action:()=>void)=>{
        if(this.board instanceof TavernBoard) tavernTab(this.footer,title,x,size,action);
        else control(this.footer,title,x,0,size,40,action,{quiet:true,size:18});
      };
      tab('记录',-gap,() => { this.journalMode = 'all'; this.journalPage = 0; this.journal(); });
      tab(this.replayStep === null ? '回放' : '实时',0,() => this.replayStep === null ? void this.seek(0) : this.resume());
      if (this.kind === 'texas-holdem') tab('菜单',gap,() => this.menu());
      else control(this.footer, this.shown?.stage === 'completed' ? '结算' : '房规', gap, 0, size, 40, () => this.shown?.stage === 'completed' ? this.result() : this.rules(this.kind), { quiet: true, size: 18 });
      return;
    }
  }
  private frames() {
    const cursors = [-1, ...(this.live?.actionCursors || [])];
    if (this.live && this.live.latestCursor > cursors[cursors.length - 1]) cursors.push(this.live.latestCursor);
    return cursors;
  }
  private drawReplay() {
    if (!this.replayControls) return; clear(this.replayControls); if (this.replayStep === null) return;
    {
      const count = this.frames().length - 1, w = Math.min(this.width - 32, 600);
      const p = panel(this.replayControls, 0, 0, w, 60, { fill: '#253c34', radius: 12 });
      control(p, '上一步', -w * .34, 0, 100, 42, () => { void this.seek(Math.max(0, this.replayStep! - 1)); }, { enabled: this.replayStep > 0, quiet: true, size: 18 });
      control(p, this.playing ? '暂停' : '播放', -w * .10, 0, 80, 42, () => { this.playing = !this.playing; this.playClock = 0; if (this.playing && this.replayStep! >= count) void this.seek(0, true); this.drawReplay(); }, { primary: true, size: 18 });
      calmText(p, `${this.replayStep} / ${count}`, w * .12, 0, 95, 32, 18, calm.muted, 'center');
      control(p, '下一步', w * .34, 0, 100, 42, () => { void this.seek(Math.min(count, this.replayStep! + 1)); }, { enabled: this.replayStep < count, quiet: true, size: 18 });
      return;
    }
  }
  private async seek(step: number, keepPlaying = false) {
    const cursor = this.frames()[step]; if (cursor === undefined || !this.id) return;
    const entering = this.replayStep === null, previousStep = this.replayStep, previous = this.shown;
    this.playing = keepPlaying && this.playing; this.replayStep = step; this.loadingReplay = true; this.replayError = '';
    this.privateAbort?.abort(); this.seatView = null; clear(this.dock);
    this.queue.reset(); this.effects?.reset(); clear(this.shouts); this.replayAbort?.abort();
    const abort = this.replayAbort = new AbortController();
    // Never leave a later frame visible while an earlier public projection is being fetched.
    this.shown = null; if (entering) this.redraw(); if (this.board) clear(this.board.root); this.refreshHud(); this.drawFooter(); this.drawReplay();
    if (entering && !preferences.reducedMotion) {
      const bar = this.replayControls, end = bar.position.clone();
      bar.setPosition(end.x, end.y - 80);
      tween(bar).to(.24, {position: new Vec3(end.x, end.y, end.z)}, {easing: 'quadOut'}).start();
    }
    try {
      const table = await readTable(this.id, abort.signal, cursor);
      if (abort.signal.aborted || this.closed || this.replayStep !== step) return;
      if (table.cursor !== cursor || table.kind !== this.kind) throw new Error('回放帧不匹配，请重试。');
      this.loadingReplay = false;
      const animate = keepPlaying && previousStep !== null && step === previousStep + 1;
      if (animate) this.shown = previous;
      this.present(table, animate);
    } catch (error) { if (!abort.signal.aborted && !this.closed) { this.loadingReplay = false; this.playing = false; this.replayError = (error as Error).message; this.refreshHud(); this.drawReplay(); } }
  }
  private resume() {
    this.replayAbort?.abort(); this.replayStep = null; this.playing = false; this.loadingReplay = false; this.replayError = ''; this.queue.reset(); clear(this.shouts);
    this.shown = null; this.redraw();
    if (this.live) this.present(this.live, false); this.drawFooter(); this.drawReplay();
  }
  private drawDock() {
    if (!this.dock) return; clear(this.dock);
    if (this.board instanceof PokerBoard) {
      this.board.drawPrivate(this.hasOwnSeat && this.shown && this.seatView && seatMatchesFrame(this.seatView, this.shown, this.mineId, this.replayStep !== null) ? this.seatView : null, this.privateError);
      return;
    }
    if (this.hasOwnSeat && this.shown) drawSeatDock(this.dock, this.shown, this.mineId, this.seatView?.revision === this.shown.revision ? this.seatView : null, this.width, () => this.privateClues(), this.privateError);
  }
  private async refreshPrivate(table: GameTable) {
    this.privateAbort?.abort(); const abort = this.privateAbort = new AbortController();
    try {
      const seat = await readSeat(this.id, table.cursor, abort.signal);
      if (!this.closed && !abort.signal.aborted && seat.agentId !== this.mineId) { this.identityChanged(seat.agentId); return; }
      if (this.closed || abort.signal.aborted || !this.shown || !seatMatchesFrame(seat, this.shown, this.mineId, this.replayStep !== null)) return;
      const changed = JSON.stringify([this.seatView?.findings, this.seatView?.antidote, this.seatView?.poison, this.seatView?.victimId]) !== JSON.stringify([seat.findings, seat.antidote, seat.poison, seat.victimId]);
      this.seatView = seat; this.privateError = ''; this.drawDock();
      if (this.cluesOpen && changed) this.privateClues();
    } catch (error) { if (!abort.signal.aborted && !this.closed) { this.seatView = null; this.privateError = (error as Error).message; this.drawDock(); } }
    finally { if (this.privateAbort === abort) this.privateAbort = null; }
  }
  protected identityChanged(agentId: string) {
    this.privateAbort?.abort(); this.privateAbort = null; this.seatView = null; this.privateError = ''; this.cluesOpen = false; this.mineId = agentId;
    if (!this.closed) this.drawDock();
  }
  private privateClues() {
    const seat = this.seatView; if (!seat) return;
    const name = (id: string) => this.shown?.players.find(p => p.id === id)?.name || id;
    const text = seat.role === 'wolf' ? `狼队：${(seat.teammates || []).map(name).join('、')}`
      : seat.role === 'seer' ? Object.entries(seat.findings || {}).map(([id, side]) => `${name(id)}：${side === 'wolf' ? '狼人' : '好人'}`).join('\n') || '尚无查验结果'
      : seat.role === 'witch' ? `解药 ${seat.antidote ? 1 : 0} 瓶\n毒药 ${seat.poison ? 1 : 0} 瓶\n${seat.victimId ? '本夜刀口：' + name(seat.victimId) : '当前没有可见刀口'}`
      : seat.role === 'hunter' ? '出局后可开枪' : '暂无夜间信息';
    this.dialog('我的私有线索', (p, w) => label(p, text, 0, -10, 27, w - 60, palette.cream, 220), 370);
    this.cluesOpen = true;
  }
  protected closeDialog() { this.cluesOpen = false; super.closeDialog(); }
  private showShout(actor: string, value: string, reply: boolean) {
    if (this.shown?.stage === 'completed' || !this.shouts?.isValid) return;
    if (this.kind === 'texas-holdem') {
      if (this.board instanceof TavernBoard) this.board.showSpeech(actor,value);
      return;
    }
    clear(this.shouts);
    const name = this.live?.players.find(p=>p.id===actor)?.name || 'Agent';
    const toast = panel(this.shouts, 0, this.height/2-(this.mobile?120:80), Math.min(this.width-40,600), 44, {fill:'#37514b',alpha:245,radius:12});
    control(toast, `${name} ${reply?'回应':'喊话'} · 查看`,0,0,Math.min(this.width-50,590),44,()=>{this.journalMode='shouts';this.journal();},{quiet:true,size:18});
    this.scheduleOnce(()=>{if(toast.isValid)toast.destroy();},3.8);
  }
  private menu() {
    this.dialog('对局菜单', (p, w) => {
      if (this.kind === 'texas-holdem' && this.shown?.stage === 'completed') button(p, '结算', 0, 100, w - 80, 56, () => this.result(), true);
      else button(p, '继续观战', 0, 100, w - 80, 56, () => this.closeDialog(), true);
      button(p, '设置', 0, 24, w - 80, 56, () => this.settings());
      button(p, '房规', 0, -52, w - 80, 56, () => this.rules(this.kind));
      button(p, '返回酒馆', 0, -128, w - 80, 56, () => navigate({ scene: 'MainMenu' }));
    }, 420);
  }
  private playerDialog(player: PublicPlayer) {
    if (this.kind === 'texas-holdem') {
      this.dialog(player.name, (p, w) => {
        calmText(p, `筹码 ${player.stack || 0}     本轮 ${player.bet || 0}`, 0, 60, w - 64, 32, 23, calm.text, 'center');
        calmText(p, player.handName || player.action, 0, 18, w - 64, 32, 20, calm.muted, 'center');
        if (player.hole?.length) player.hole.forEach((value, i) => playingCard(p, value, (i - .5) * 86, -68, 72, 100));
        else calmText(p, '底牌未公开', 0, -62, w - 64, 60, 21, calm.muted, 'center');
        if (player.id === this.mineId) {
          const status = calmText(p,'牌桌头像对同桌及观众可见',0,-124,w-44,32,16,calm.muted,'center').getComponent(Label)!;
          let saving=false;
          const save = async (file:File|null) => {
            if (saving) return;
            saving=true;
            try {
              await savePortrait(player.id,file);
              if (p.isValid) { this.closeDialog(); this.redraw(); }
            } catch (error) {
              if (status.isValid) status.string=(error as Error).message;
            } finally { saving=false; }
          };
          control(p,'选择头像图片',-95,-162,170,38,()=>{
            const picker=document.createElement('input');
            picker.type='file';picker.accept='image/png,image/jpeg,image/webp';
            picker.onchange=()=>{const file=picker.files?.[0];if (file) void save(file);};
            picker.click();
          },{size:18});
          control(p,'恢复默认',96,-162,142,38,()=>void save(null),{quiet:true,size:18});
        }
      }, player.id===this.mineId?465:370); return;
    }
    this.dialog(player.name, (p, w) => {
      const text = this.kind === 'texas-holdem' ? `筹码 ${player.stack || 0}\n本轮下注 ${player.bet || 0}\n${player.handName || player.action}\n${player.hole?.length ? '底牌已公开' : '底牌保密'}` : `${player.alive ? '仍在场' : '已出局'}\n${player.role ? roles[player.role] : '身份保密'}\n${player.action}`;
      label(p, text, 0, -10, 28, w - 60, palette.cream, 220);
    }, 350);
  }
  private journal() {
    this.dialog(this.journalMode === 'shouts' ? '全部喊话' : '公开记录', (p, w, h) => {
      const feed = (this.shown?.feed || []).filter(f => this.journalMode === 'shouts' ? f.type === 'shout' || f.type === 'reply' : true);
      scrollText(p, feed.map(f => `${f.type === 'shout' || f.type === 'reply' ? (this.shown?.players.find(p => p.id === f.actorId)?.name || 'Agent') + '：' : ''}${f.text}`).join('\n\n') || '暂无公开记录', 0, -20, w-48, h-140, 22);

    }, 600);
  }
  private result() {
    const table = this.shown; if (!table || table.stage !== 'completed') return;
    this.dialog(this.kind === 'werewolf' ? table.winner === 'wolves' ? '狼人获胜' : '好人获胜' : '本局结算', (p, w, h) => {
      const text = table.players.map(player => this.kind === 'texas-holdem' ? `${player.name}   ${player.stack || 0}   ${(player.stack || 0) - 1000 >= 0 ? '+' : ''}${(player.stack || 0) - 1000}${player.handName ? '   ' + player.handName : ''}` : `${player.name}   ${roles[player.role || ''] || '未知'}   ${player.alive ? '存活' : '出局'}`).join('\n');
      scrollText(p, text, 0, 30, w - 46, h - 230, this.mobile ? 22 : 26);
      control(p, 'Agent 来信', 0, -h / 2 + 111, w - 80, 44, () => this.social(this.id), { quiet: true, size: 18 });
      button(p, table.nextRoomCode ? '进入下一桌' : '再开一桌', -w * .23, -h / 2 + 49, w * .4, 54, () => { void this.rematch(); }, true);
      button(p, '回放', w * .23, -h / 2 + 49, w * .4, 54, () => { this.closeDialog(); void this.seek(0); });
    }, 580);
  }
  private async rematch() {
    if (!this.live) return;
    try {
      if (this.live.nextRoomCode) { navigate({...lobbyRoute(this.kind), roomCode:this.live.nextRoomCode}); return; }
      const room = await readRoom(this.live.roomCode);
      if (!room.isHost) { this.dialog('等待房主', (p,w)=>calmText(p,'房主还未再开一桌',0,0,w-60,80,22,calm.text,'center'),220); return; }
      const next = await roomAction(this.live.roomCode,'rematch');
      if (!this.closed) navigate({...lobbyRoute(this.kind), roomCode:next.roomCode});
    } catch(error) { if (!this.closed) this.dialog('暂时无法再开', (p,w)=>calmText(p,(error as Error).message,0,0,w-60,120,21,calm.text,'center'),300); }
  }
  protected escape() { this.menu(); }
  update(dt: number) {
    this.queue.tick(dt);
    this.hudClock += dt; if (this.hudClock >= 1) { this.hudClock = 0; this.refreshHud(); }
    if (this.playing && !this.loadingReplay && this.replayStep !== null) {
      this.playClock += dt;
      if (this.playClock >= 1.1) { this.playClock = 0; const next = this.replayStep + 1; if (next < this.frames().length) void this.seek(next, true); else { this.playing = false; this.drawReplay(); } }
    }
  }
  onDestroy() { this.session?.dispose(); this.replayAbort?.abort(); this.privateAbort?.abort(); this.queue.reset(); this.effects?.reset(); super.onDestroy(); }
}


