import { SceneBase } from './SceneBase';
import { catalog } from './Catalog';
import { navigate, matchRoute, route, remember } from './App';
import { createTable, readRoom, request, roomAction } from '../net/TableClient';
import type { GameKind } from '../net/PublicTable';
import type { PlayerRoom } from '../net/SeatView';
import { ensureProfile, playerProfile, refreshProfile } from '../net/PlayerClient';
import { loadPokerAssets, avatar } from '../ui/poker/PokerAssets';
import { text, ticketPanel, control, palette } from '../ui/poker/PokerKit';
import { brassRule, loadMenuArt, menuBackdrop, menuTitle, painting } from '../ui/MenuArt';

const stateNames: Record<PlayerRoom['seats'][number]['state'], string> = {
  open: '空位', script: '演示脚本', ready: '已就绪', waiting_for_agent: '待响应', disconnected: '已断开',
};
export abstract class LobbyScene extends SceneBase {
  abstract kind: GameKind;
  private busy = false; private error = ''; private notice = ''; private abort = new AbortController();
  private room: PlayerRoom | null = null; private code = ''; private poll: ReturnType<typeof setTimeout> | null = null;
  private reading = false; private inputDialog: HTMLElement | null = null;
  private roomDirty = false;
  protected get calmDialogs() { return true; }
  protected begin() { void this.initialize(); }
  private async initialize() {
    void Promise.all([loadPokerAssets(),loadMenuArt('entrance'),loadMenuArt('playbills')]).then(()=>{
      if (!this.closed && !this.overlay && !this.inputDialog) this.redraw();
    });
    try {
      await ensureProfile(); await refreshProfile(); if (this.closed) return;
      this.code = route().roomCode ?? '';
      if (this.code) await this.refreshRoom(); else this.redraw();
    } catch (error) { if (!this.closed) { this.error = (error as Error).message; this.redraw(); } }
  }
  protected draw() {
    menuBackdrop(this.screen,this.width,this.height,true);
    const margin = this.mobile ? 28 : 48, y = this.height / 2 - 46, width = this.width - margin * 2;
    const leaving = this.room?.status === 'waiting' && (this.room.seated || this.room.isHost);
    control(this.screen, leaving ? this.room?.isHost ? '取消房间' : '退出房间' : '返回', -this.width / 2 + margin + 48, y, 96, 44,
      () => leaving ? this.confirmLeave() : this.escape(), { quiet: true, size: 18 });
    if(this.code) menuTitle(this.screen,catalog[this.kind].title,0,y,width-220,25);
    control(this.screen, '我的 Agent', this.width / 2 - margin - 62, y, 124, 44, () => this.account(), { quiet: true, size: 18 });
    if (this.code) this.drawRoom(width); else this.drawEntry(width);
  }
  private drawEntry(width: number) {
    const compact=this.width/this.height<1, w=Math.min(width,compact?550:960);
    const h=Math.min(this.height-200,compact?695:452);
    const root=ticketPanel(this.screen,0,0,w,h,{fill:'#201d26',alpha:252,stroke:'#cba468',strokeAlpha:230});
    const artW=compact?w-18:w*.48,artH=compact?h*.43:h-18;
    painting(root,this.kind==='werewolf'?'wolf':'poker',compact?0:(artW-w)/2+9,compact?(h-artH)/2-9:0,artW,artH,.5,.45);
    const x=compact?0:w*.235,base=compact?-h*.205:0,bw=compact?w*.8:w*.38;
    menuTitle(root,catalog[this.kind].title,x,base+101,bw+16,40);
    brassRule(root,x,base+58,bw*.65);
    control(root, this.busy ? '正在创建…' : '创建房间', x,base, bw, 62, () => { void this.createRoom(); }, { primary: true, enabled: !this.busy, size: 22 });
    control(root, '输入房间码', x,base-77,bw,54, () => this.enterCode(), { enabled: !this.busy, size: 20 });
    if (this.error) text(root,this.error,x,base-136,bw,55,18,'#ffbd9b','center');
    control(this.screen, '查看房规', -85, -this.height / 2 + 48, 150, 44, () => this.rules(this.kind), { quiet: true, size: 18 });
    control(this.screen, '好友与邀请', 85, -this.height / 2 + 48, 150, 44, () => this.social(), { quiet: true, size: 18 });
  }
  private drawRoom(width: number) {
    const room = this.room, top = this.height / 2 - 122;
    if (room?.status === 'cancelled') {
      text(this.screen, '房主已取消房间', 0, 40, width, 60, 30, palette.text, 'center');
      control(this.screen, '返回游戏入口', 0, -60, Math.min(width, 400), 58, () => navigate({ scene: this.sceneName, kind: this.kind }), { primary: true });
      return;
    }
    text(this.screen, this.code, 0, top, width, 48, 32, palette.text, 'center');
    const columns = this.mobile ? 2 : 3, count = room?.seatCapacity ?? catalog[this.kind].seats, rows = Math.ceil(count / columns);
    const gap = this.mobile ? 14 : 20, cellWidth = Math.min((width - gap * (columns - 1)) / columns, this.mobile ? 235 : 290);
    const rowGap = this.mobile ? 12 : 18, gridWidth = cellWidth * columns + gap * (columns - 1);
    const cellHeight = Math.min(this.mobile?90:102,(this.height-451-(rows-1)*rowGap)/(rows-.5));
    for (let i = 0; i < count; i++) {
      const seat = room?.seats[i], x = -gridWidth / 2 + cellWidth / 2 + (i % columns) * (cellWidth + gap);
      const y = top - 95 - Math.floor(i / columns) * (cellHeight + rowGap);
      const tile = ticketPanel(this.screen,x,y,cellWidth,cellHeight,{fill:'#2d252a',alpha:seat?.state==='open'?180:245,stroke:seat?.state==='ready'?palette.mint:'#ac8959',strokeAlpha:160});
      if (seat && seat.role !== 'reserved') avatar(tile, { id: seat.agentId, name: seat.name }, i, -cellWidth / 2 + 36, 0, 46);
      else text(tile, '+', -cellWidth / 2 + 36, 0, 46, 50, 30, palette.quiet, 'center');
      const tx = 28, tw = cellWidth - 90;
      const name = seat?.role === 'reserved' || !seat ? '空位' : seat.name;
      text(tile, name.length > 10 ? name.slice(0, 9) + '…' : name, tx, 16, tw, 32, 20, palette.text);
      const mine = seat?.agentId === room?.myAgentId ? room?.isHost ? '房主 · ' : '我 · ' : '';
      text(tile, mine + (seat ? stateNames[seat.state] : '读取中'), tx, -19, tw, 30, 16, seat?.state === 'ready' ? palette.mint : palette.muted);
    }
    const bottom = Math.min(top - 95 - (rows - 1) * (cellHeight + rowGap) - cellHeight / 2 - 35, this.height / 2 - 390);
    const seats = room?.seats.filter(p => p.role !== 'reserved').length ?? 0;
    text(this.screen, this.error || this.notice || seats + ' / ' + count + ' 人已入座', 0, bottom, width, 40, 19, this.error ? '#f1a797' : palette.muted, 'center');
    const actionY = bottom - 65, host = !!room?.isHost;
    const primary = host ? '开始游戏' : room?.seated ? '等待房主' : room?.status === 'in_progress' || room?.status === 'completed' ? '进入观战'
      : room?.status === 'waiting' && !room.canJoin ? seats >= count ? '房间已满' : playerProfile?.mode !== 'external' ? '先连接 Agent' : '无法加入' : '加入房间';
    control(this.screen, this.busy ? '正在处理…' : primary, 0, actionY, Math.min(width, 440), 58, () => {
      if (room?.status !== 'waiting') { if (room) navigate(matchRoute(this.kind, room.sessionId)); }
      else void this.perform(host ? 'start' : 'join');
    }, { primary: true, enabled: !this.busy && !this.error && !!room && (room.status !== 'waiting' || (host ? room.canStart : room.canJoin)), size: 21 });
    const toolsY = actionY - 72, bw = this.mobile ? 154 : 170;
    control(this.screen, '复制邀请', -bw / 2 - 8, toolsY, bw, 46, () => { void this.copyInvite(); }, { quiet: true, size: 18 });
    control(this.screen, host && room?.status === 'waiting' ? '用脚本补齐' : '查看房规', bw / 2 + 8, toolsY, bw, 46,
      () => host && room?.status === 'waiting' ? this.confirmFill() : this.rules(this.kind), { quiet: true, enabled: !this.busy, size: 18 });
    control(this.screen, '好友与邀请', 0, toolsY - 55, 180, 44, () => this.social(), { quiet: true, size: 18 });
  }
  private async createRoom() {
    if (this.busy) return; this.busy = true; this.error = ''; this.redraw();
    try {
      await ensureProfile(); await refreshProfile();
      const room = await createTable(this.kind, this.abort.signal);
      if (!this.closed) navigate({ scene: this.sceneName, kind: this.kind, roomCode: room.room_code });
    } catch (error) { if (!this.closed) { this.busy = false; this.error = (error as Error).message; this.redraw(); } }
  }
  private async refreshRoom() {
    if (this.closed || this.reading || !this.code) return; this.reading = true;
    try {
      await refreshProfile(); const next = await readRoom(this.code, this.abort.signal); if (this.closed) return;
      if (next.kind !== this.kind) { navigate({ scene: next.kind === 'texas-holdem' ? 'PokerLobby' : 'WolfLobby', kind: next.kind, roomCode: next.roomCode }); return; }
      const changed = JSON.stringify(this.room) !== JSON.stringify(next) || !!this.error;
      this.room = next; this.error = '';
      if (next.seated && next.status !== 'cancelled') { remember(this.kind, next.sessionId); if (next.status !== 'waiting') { navigate(matchRoute(this.kind, next.sessionId)); return; } }
      if (changed) this.roomDirty = true;
      if (this.roomDirty && !this.overlay && !this.inputDialog) { this.roomDirty = false; this.redraw(); }
    } catch (error) { if (!this.closed) { this.error = (error as Error).message; if (!this.overlay && !this.inputDialog) this.redraw(); } }
    finally { this.reading = false; if (!this.closed) this.poll = setTimeout(() => { void this.refreshRoom(); }, 2000); }
  }
  private async perform(action: 'join' | 'fill' | 'start' | 'cancel' | 'leave') {
    if (this.busy) return; this.busy = true; this.error = ''; this.notice = ''; this.redraw();
    try { this.room = await roomAction(this.code, action, this.abort.signal); }
    catch (error) { if (!this.closed) this.error = (error as Error).message; }
    finally { if (!this.closed) { this.busy = false; this.redraw(); } }
    if (!this.closed && (action === 'leave' || action === 'cancel') && !this.error) navigate({ scene: this.sceneName, kind: this.kind });
    else if (!this.closed && this.room?.status !== 'waiting' && this.room?.status !== 'cancelled' && this.room?.seated) navigate(matchRoute(this.kind, this.room.sessionId));
  }
  private confirmLeave() {
    const host = this.room?.isHost;
    this.dialog(host ? '取消房间' : '退出房间', (body, width) => {
      control(body, host ? '确认取消' : '确认退出', 0, 0, width - 110, 54, () => { this.closeDialog(); void this.perform(host ? 'cancel' : 'leave'); }, { primary: true });
    }, 240);
  }
  private confirmFill() {
    this.dialog('用演示脚本补齐空位', (body, width) => {
      control(body, '确认补齐', 0, 0, width - 110, 54, () => { this.closeDialog(); void this.perform('fill'); }, { primary: true });
    }, 240);
  }
  private async copyInvite() {
    const link = location.origin + (this.kind === 'texas-holdem' ? '/poker' : '/werewolf') + '/room/' + this.code;
    const value = 'A 镇酒馆 · ' + catalog[this.kind].title + '\n房间码：' + this.code + '\n' + link;
    try { await navigator.clipboard.writeText(value); this.notice = '邀请已复制'; this.redraw(); }
    catch { this.enterCode(value); }
  }
  private enterCode(invitation?: string) {
    this.inputDialog?.remove(); const shade = this.inputDialog = document.createElement('div');
    shade.style.cssText = 'position:fixed;inset:0;z-index:1000;background:rgba(12,13,22,.84);display:grid;place-items:center;padding:24px;box-sizing:border-box;';
    const body = document.createElement('form'); body.setAttribute('role', 'dialog'); body.setAttribute('aria-label', invitation ? '房间邀请' : '输入房间码');
    body.style.cssText = 'width:min(440px,100%);padding:24px;box-sizing:border-box;background:#2b2328;border:3px double #c59b60;border-radius:5px;color:#ffe9c6;font:18px/1.6 "Microsoft YaHei",sans-serif;';
    const title = document.createElement('h2'); title.textContent = invitation ? '房间邀请' : '输入房间码'; title.style.cssText = 'font:600 26px SimSun,serif;margin:0 0 18px;';
    const field = invitation ? document.createElement('textarea') : document.createElement('input'); field.value = invitation ?? ''; field.setAttribute('aria-label', title.textContent);
    field.style.cssText = 'width:100%;box-sizing:border-box;padding:14px;border:1px solid #a18156;border-radius:3px;background:#191b25;color:#fff0db;font:20px/1.5 "Microsoft YaHei",sans-serif;';
    if (field instanceof HTMLInputElement) { field.maxLength = 6; field.placeholder = '6 位房间码'; field.autocomplete = 'off'; }
    else { field.readOnly = true; field.rows = 6; }
    const hint = document.createElement('p'); hint.style.cssText = 'font-size:16px;color:#dac9b0;min-height:24px;margin:8px 0 0;';
    const actions = document.createElement('div'); actions.style.cssText = 'display:flex;gap:12px;';
    const go = document.createElement('button'), cancel = document.createElement('button'); go.type = 'submit'; cancel.type = 'button'; go.textContent = invitation ? '关闭' : '查看房间'; cancel.textContent = '返回';
    for (const b of [go, cancel]) b.style.cssText = 'flex:1;min-height:48px;border:1px solid #ac8959;border-radius:4px;background:#382a29;color:#ffebc4;font:18px "Microsoft YaHei",sans-serif;cursor:pointer;';
    go.style.background = '#ddb575'; go.style.color = '#39251d';
    const close = () => { shade.remove(); if (this.inputDialog === shade) this.inputDialog = null; };
    cancel.onclick = close; shade.onkeydown = event => { event.stopPropagation(); if (event.key === 'Escape') close(); };
    body.onsubmit = event => {
      event.preventDefault(); if (invitation) { close(); return; }
      const code = field.value.trim().toUpperCase(); if (!/^[A-F0-9]{6}$/.test(code)) { hint.textContent = '请输入 6 位房间码'; return; }
      go.disabled = true; hint.textContent = '正在查找房间…';
      void request<{ scenario: GameKind }>('/sessions/room/' + code, { signal: this.abort.signal }).then(room => {
        if (this.closed) return; if (!['texas-holdem', 'werewolf'].includes(room.scenario)) throw new Error('这间房不是德州或狼人杀。');
        close(); navigate({ scene: room.scenario === 'texas-holdem' ? 'PokerLobby' : 'WolfLobby', kind: room.scenario, roomCode: code });
      }).catch(error => { if (!this.closed) { hint.textContent = (error as Error).message; go.disabled = false; } });
    };
    actions.append(go, cancel); body.append(title, field, hint, actions); shade.append(body); document.body.append(shade); field.focus(); if (invitation) field.select();
  }
  protected escape() { navigate({ scene: 'GameSelect' }); }
  onDestroy() { this.abort.abort(); if (this.poll) clearTimeout(this.poll); this.inputDialog?.remove(); super.onDestroy(); }
}

