import { ApiError } from '../net/TableClient';
import { Component, Node, Canvas, Camera, UITransform, Layers, view, screen, ResolutionPolicy, input, Input, KeyCode, EventKeyboard, Mask } from 'cc';
import { node, rect, label, button, palette, color, clear, enter, resetFocus, focusScope, keyboardFocus } from '../ui/Kit';
import { navigate, route, preferences, savePreferences } from './App';
import { catalog } from './Catalog';
import type { SceneName } from './Route';
import type { GameKind } from '../net/PublicTable';
import { connectionInstructions, decideAgent, disconnectAgent, ensureProfile, inviteAgent, playerProfile, readConnection, refreshProfile } from '../net/PlayerClient';
import type { AgentConnectionView } from '../net/SeatView';
import { portrait } from '../ui/PixelArt';
import { panel as calmPanel, text as calmText, control, ticketPanel } from '../ui/poker/PokerKit';
import { avatar } from '../ui/poker/PokerAssets';
import { openAuthPanel } from '../ui/AuthPanel';
import type { AuthDestination } from '../net/AuthReturn';
import { openSocialPanel } from '../ui/SocialPanel';
export abstract class SceneBase extends Component {
  abstract sceneName: SceneName;
  protected canvas!: Node; protected screen!: Node; protected overlay: Node | null = null;
  protected width = 1280; protected height = 800; protected camera!: Camera;
  protected closed = false;
  private pop = () => navigate(route(), false);
  private accountDialog: Node | null = null;
  private connectionSettings = false;
  private connectionLoading = false;
  private accountPoll: ReturnType<typeof setTimeout> | null = null;
  private connection: AgentConnectionView | null = null;
  private invitation: { id: string; inviteCode: string; expiresAt: string } | null = null;
  private connectionNotice = '';
  private connectionError = false;
  private connectionBusy = false;
  private confirmDisconnect = false;
  private connectionText: HTMLElement | null = null;
  private closeSocial: (() => void) | null = null;
  protected social(sessionId?: string,page?:'profile'|'requests'|'friends'|'privacy'|'agent'|'letters') {
    if(!playerProfile?.account){this.login({kind:'social',page:page||(sessionId?'letters':'profile'),...(sessionId?{sessionId}:{})});return;}
    this.closeDialog();
    this.overlay = node(this.canvas, 'Social dialog focus scope');
    this.closeSocial = openSocialPanel(room => navigate({ scene: room.kind === 'texas-holdem' ? 'PokerLobby' : 'WolfLobby', kind: room.kind, roomCode: room.roomCode }), sessionId,
      () => { this.overlay?.destroy(); this.overlay = null; this.closeSocial = null;this.scheduleOnce(()=>{if(!this.closed&&!this.overlay)this.redraw();},0); },page,{
        manageAgent:()=>{this.connectionSettings=true;this.connectionLoading=true;this.renderAccount();void this.pollAccount();},
        play:()=>navigate({scene:'GameSelect'}),
        login:()=>this.login({kind:'social',page:page||(sessionId?'letters':'profile'),...(sessionId?{sessionId}:{})}),
      });
  }
  protected login(destination:AuthDestination={kind:'social',page:'profile'}) {
    this.closeDialog();this.overlay=node(this.canvas,'Login focus scope');
    this.closeSocial=openAuthPanel(destination,()=>{this.overlay?.destroy();this.overlay=null;this.closeSocial=null;this.scheduleOnce(()=>{if(!this.closed&&!this.overlay)this.redraw();},0);});
  }
  onLoad() {
    if (route().scene !== this.sceneName) { navigate(route(), false); return; }
    resetFocus();
    this.canvas = node(this.node.scene!, 'Canvas');
    const cv = this.canvas.addComponent(Canvas), cameraNode = new Node('UI Camera'); this.canvas.addChild(cameraNode); cameraNode.setPosition(0, 0, 1000);
    this.camera = cameraNode.addComponent(Camera); this.camera.projection = Camera.ProjectionType.ORTHO; this.camera.near = 1; this.camera.far = 2000;
    this.camera.visibility = Layers.Enum.UI_2D; this.camera.clearColor = color(palette.ink); this.camera.clearFlags = Camera.ClearFlag.SOLID_COLOR; cv.cameraComponent = this.camera;
    this.screen = node(this.canvas, this.sceneName);
    this.resize(); view.on('canvas-resize', this.resize, this); input.on(Input.EventType.KEY_DOWN, this.key, this); window.addEventListener('popstate', this.pop);
    this.begin();
  }
  protected begin() {}
  protected abstract draw(): void;
  protected get mobile() { return this.width < 800; }
  protected get calmDialogs() { return true; }
  private resize() {
    if (!this.canvas?.isValid) return;
    const frame = screen.windowSize, ratio = frame.width / Math.max(1, frame.height);
    this.width = ratio < .9 ? Math.max(540, 900 * ratio) : Math.max(900, 800 * ratio); this.height = this.width / ratio;
    if (this.sceneName === 'PokerTable' && frame.width >= 960 && frame.height >= 540) { this.width = Math.round(frame.width); this.height = Math.round(frame.height); }
    view.setDesignResolutionSize(this.width, this.height, ResolutionPolicy.EXACT_FIT);
    const size = view.getVisibleSize(), origin = view.getVisibleOrigin(); this.canvas.setPosition(origin.x + size.width / 2, origin.y + size.height / 2);
    this.canvas.getComponent(UITransform)!.setContentSize(this.width, this.height); this.camera.orthoHeight = this.height / 2;
    if(!this.closeSocial)this.closeDialog();resetFocus();clear(this.screen);this.draw();if(this.closeSocial)focusScope(this.overlay);
  }
  protected redraw() { if(!this.closeSocial)this.closeDialog();resetFocus();clear(this.screen);this.draw();if(this.closeSocial)focusScope(this.overlay); }
  protected header(title: string, back: () => void) {
    rect(this.screen, 'HUD', 0, this.height / 2 - 43, this.width, 86, '#201e1a', '#775c3d');
    button(this.screen, '返回', -this.width / 2 + 77, this.height / 2 - 43, 104, 48, back);
    label(this.screen, title, 0, this.height / 2 - 43, this.mobile ? 28 : 32, this.width - 310, palette.gold);
  }
  protected dialog(title: string, content: (body: Node, width: number, height: number) => void, height = 500) {
    this.closeDialog();
    const mask = this.overlay = rect(this.canvas, 'Dialog shade', 0, 0, this.width, this.height, '#080e12', undefined, 215);
    // Consume touches before they can reach the board.
    mask.on(Node.EventType.TOUCH_END, () => {});
    const w = Math.min(this.width - 38, 740), h = Math.min(this.height - 50, height);
    const calm = this.calmDialogs;
    const panel = calm ? ticketPanel(mask, 0, 0, w, h, { fill: '#2b2328', alpha: 254, stroke: '#c79d5f', strokeAlpha: 220 }) : rect(mask, title, 0, 0, w, h, '#253330', palette.edge);
    if (calm) {
      calmText(panel, title, -24, h / 2 - 45, w - 128, 44, 25, '#e7ede9', 'center');
      control(panel, '关闭', w / 2 - 53, h / 2 - 43, 72, 42, () => this.closeDialog(), { quiet: true, size: 18 });
    } else {
      label(panel, title, 0, h / 2 - 45, 31, w - 160, palette.gold);
      button(panel, '关闭', w / 2 - 60, h / 2 - 43, 82, 44, () => this.closeDialog());
    }
    content(panel, w, h); focusScope(mask); enter(panel);
  }
  protected closeDialog() {
    this.closeSocial?.(); this.closeSocial = null;
    this.connectionText?.remove(); this.connectionText = null;
    if (this.accountPoll !== null) clearTimeout(this.accountPoll);
    this.accountPoll = null; this.accountDialog = null;
    this.overlay?.destroy(); this.overlay = null; focusScope(null);
  }
  protected settings() {
    this.dialog('设置', (p, w) => {
      const items: [keyof typeof preferences, string][] = [['shouts', '显示喊话'], ['reducedMotion', '减少动画'], ['largeText', '放大文字']];
      items.forEach(([key, text], i) => {
        const action = () => { preferences[key] = !preferences[key]; savePreferences(); this.redraw(); this.settings(); };
        if (this.calmDialogs) control(p, `${text}：${preferences[key] ? '开' : '关'}`, 0, 80 - i * 86, w - 72, 60, action);
        else button(p, `${text}：${preferences[key] ? '开' : '关'}`, 0, 80 - i * 86, w - 72, 60, action);
      });
    }, 400);
  }
  protected rules(kind: GameKind) {
    this.dialog(catalog[kind].title + ' · 房规', (p, w, h) => {
      if (kind === 'texas-holdem') calmText(p, catalog[kind].rules.join('\n\n'), 0, -10, w - 70, h - 150, 22, '#d5e0da');
      else label(p, catalog[kind].rules.join('\n\n'), 0, -10, 25, w - 70, palette.cream, h - 150);
    }, kind === 'werewolf' ? 560 : 450);
  }
  protected account() {
    if(!playerProfile?.account){this.login({kind:'agent'});return;}
    this.connectionNotice = ''; this.connectionError = false; this.confirmDisconnect = false;
    this.connectionSettings=false;this.connectionLoading=true;
    this.renderAccount(); void this.pollAccount();
  }
  private renderAccount() {
    if(this.connection?.binding&&!this.connectionSettings&&!this.connectionLoading&&!this.connectionError){this.social(undefined,'agent');return;}
    const bound = !!this.connection?.binding, claimed = this.connection?.pairing?.status === 'claimed';
    const waiting = !bound && !claimed && this.connection?.pairing?.status === 'invited';
    this.dialog(bound ? '连接设置' : '我的 Agent', (p, w, h) => {
      const top = h / 2 - 110, binding = this.connection?.binding, pairing = this.connection?.pairing;
      const safe = (value: string, limit = 22) => value.replace(/[\r\n\t]/g, ' ').slice(0, limit);
      if(this.connectionLoading){calmText(p,'正在读取 Agent…',0,0,w-80,60,23,'#afc2be','center');return;}
      if (binding) {
        control(p,'返回主页',-w/2+82,h/2-43,108,42,()=>{this.connectionSettings=false;this.renderAccount();},{quiet:true,size:18});
        avatar(p, { id: binding.agentId, name: binding.agentName }, 1, -w / 2 + 79, top - 27, 68).getComponent(Mask)!.type = Mask.Type.GRAPHICS_ELLIPSE;
        calmText(p, safe(binding.agentName), 34, top - 14, w - 210, 42, 25);
        calmText(p, '已绑定 · ' + safe(binding.runtime, 18), 34, top - 52, w - 210, 36, 18, '#afc2be');
        const activity = binding.activity;
        const activityLabel = { never_seen: '等待首次响应', recent: '最近有响应', waiting: '正在等待事件', stale: '暂未收到响应', offline: '已暂停' }[activity.state];
        const lastSeen = activity.lastSeenAt ? new Date(activity.lastSeenAt).toLocaleTimeString('zh-CN', { hour12: false }) : '';
        const online = binding.checkedAt && ['recent', 'waiting'].includes(activity.state);
        const status = this.connectionNotice || [binding.checkedAt ? '自检通过' : '等待自检', activityLabel, lastSeen ? '上次调用 ' + lastSeen : ''].filter(Boolean).join(' · ');
        calmText(p, status, 0, top - 135, w - 96, 44, 20, online || this.connectionNotice ? '#8de2c0' : '#afc2be', 'center');
        control(p, this.confirmDisconnect ? '确认解除连接' : '复制运行说明', 0, -h / 2 + 105, w - 80, 54,
          () => this.confirmDisconnect ? void this.connectionAction('disconnect') : void this.copyConnection(), { primary: true, enabled: !this.connectionBusy });
        control(p, this.confirmDisconnect ? '保留连接' : '解除连接', 0, -h / 2 + 45, w - 80, 42,
          () => { this.confirmDisconnect = !this.confirmDisconnect; this.renderAccount(); }, { quiet: true, enabled: !this.connectionBusy, size: 18 });
      } else if (pairing?.status === 'claimed') {
        calmText(p, '申请接入：' + safe(pairing.agentName || '个人 Agent', 18), 0, top - 10, w - 70, 44, 25, '#edf2eb', 'center');
        calmText(p, safe(pairing.runtime || '通用 Agent'), 0, top - 53, w - 70, 36, 18, '#afc2be', 'center');
        calmPanel(p, 0, top - 138, w - 100, 84, { fill: '#37514b', alpha: 180 });
        calmText(p, '核对码  ' + pairing.verificationCode, 0, top - 138, w - 130, 46, 28, '#8de2c0', 'center');
        if (this.connectionNotice) calmText(p, this.connectionNotice, 0, top - 225, w - 90, 44, 18, '#8de2c0', 'center');
        control(p, '确认连接', 0, -h / 2 + 116, w - 80, 54, () => { void this.connectionAction('approve'); }, { primary: true, enabled: !this.connectionBusy });
        control(p, '拒绝', 0, -h / 2 + 55, w - 80, 42, () => { void this.connectionAction('reject'); }, { quiet: true, enabled: !this.connectionBusy, size: 18 });
      } else {
        const status = this.connectionNotice || (pairing?.status === 'rejected' ? '申请已拒绝' : pairing?.status === 'expired' ? '邀请已过期' : waiting ? '邀请 5 分钟内有效' : '');
        calmText(p, waiting ? '等待 Agent 接入' : '接入个人 Agent', 0, top - 15, w - 70, 48, 27, '#edf2eb', 'center');
        if (status) calmText(p, status, 0, top - 70, w - 70, 36, 18, this.connectionNotice ? '#8de2c0' : '#afc2be', 'center');
        const canCopy = waiting && this.invitation?.id === pairing?.id;
        control(p, this.connectionBusy ? '正在准备…' : canCopy ? '复制接入邀请' : '生成接入邀请', 0, top - (status ? 140 : 120), w - 80, 58,
          () => canCopy ? void this.copyConnection(this.invitation!.inviteCode) : void this.connectionAction('invite'), { primary: true, enabled: !this.connectionBusy });
        if (waiting) {
          control(p, '查看邀请', -w / 4 + 12, -h / 2 + 75, w / 2 - 55, 42, () => this.showConnectionText(connectionInstructions(this.invitation?.inviteCode)), { quiet: true, enabled: !!canCopy && !this.connectionBusy, size: 18 });
          control(p, '重新生成', w / 4 - 12, -h / 2 + 75, w / 2 - 55, 42, () => { void this.connectionAction('invite'); }, { quiet: true, enabled: !this.connectionBusy, size: 18 });
        }
      }
    }, bound ? 480 : claimed ? 520 : waiting ? 400 : 320);
    this.accountDialog = this.overlay; this.accountPoll = setTimeout(() => { void this.pollAccount(); }, 3000);
  }
  private async pollAccount() {
    if (this.accountPoll !== null) clearTimeout(this.accountPoll);
    this.accountPoll = null;
    const current = this.accountDialog;
    if (!current || this.closed || this.connectionBusy) return;
    try {
      await ensureProfile(); const data = await readConnection();
      if (this.closed || current !== this.accountDialog) return;
      if (JSON.stringify(data) !== JSON.stringify(this.connection) || this.connectionError || this.connectionLoading) {
        if (this.connectionError) { this.connectionNotice = ''; this.connectionError = false; }
        if(!playerProfile?.account){this.login({kind:'agent'});return;}
        this.connectionLoading=false;this.connection = data; const before = playerProfile?.agentId; const profile = await refreshProfile();
        if(!profile.account){this.login({kind:'agent'});return;}
        if (before !== profile.agentId) this.identityChanged(profile.agentId);
        if (!this.closed && current === this.accountDialog) { this.redraw(); this.renderAccount(); }
      } else this.accountPoll = setTimeout(() => { void this.pollAccount(); }, 3000);
    } catch (error) {
      if(error instanceof ApiError&&error.status===401){this.login({kind:'agent'});return;}
      if (!this.closed && current === this.accountDialog) { this.connectionLoading=false;this.connectionNotice = (error as Error).message; this.connectionError = true; this.renderAccount(); }
    }
  }
  private async connectionAction(action: 'invite' | 'approve' | 'reject' | 'disconnect') {
    if (this.connectionBusy) return;
    this.connectionBusy = true; this.connectionNotice = ''; this.connectionError = false; this.renderAccount(); const current = this.accountDialog;
    try {
      await ensureProfile();
      if (action === 'invite') this.invitation = await inviteAgent();
      else if (action === 'disconnect') { await disconnectAgent(); this.invitation = null; this.confirmDisconnect = false; }
      else if (this.connection?.pairing) { await decideAgent(this.connection.pairing.id, action === 'approve'); this.invitation = null;if(action==='approve')this.connectionSettings=false; }
      this.connection = await readConnection(); const before = playerProfile?.agentId; const profile = await refreshProfile();
      if (before !== profile.agentId) this.identityChanged(profile.agentId);
    } catch (error) { this.connectionNotice = (error as Error).message; this.connectionError = false; }
    finally {
      this.connectionBusy = false;
      if (!this.closed && current === this.accountDialog) { this.redraw(); this.renderAccount(); }
    }
  }
  private async copyConnection(inviteCode?: string) {
    const invitation = connectionInstructions(inviteCode), current = this.accountDialog;
    try { await navigator.clipboard.writeText(invitation); this.connectionNotice = '已复制'; this.connectionError = false; }
    catch { this.showConnectionText(invitation); return; }
    if (!this.closed && current === this.accountDialog) this.renderAccount();
  }
  protected identityChanged(_agentId: string) {}
  private showConnectionText(value: string) {
    this.connectionText?.remove();
    const shade = this.connectionText = document.createElement('div');
    shade.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(5,16,14,.88);padding:20px;box-sizing:border-box;';
    shade.setAttribute('role', 'dialog'); shade.setAttribute('aria-label', '接入说明');
    const panel = document.createElement('div');
    panel.style.cssText = 'width:min(640px,100%);max-height:90vh;box-sizing:border-box;background:#253b33;color:#edf2eb;border:1px solid #486055;border-radius:18px;padding:24px;font-family:"Microsoft YaHei",sans-serif;';
    const heading = document.createElement('h2'); heading.textContent = '接入说明'; heading.style.cssText = 'font-size:22px;font-weight:500;margin:0 0 18px;';
    const field = document.createElement('textarea'); field.value = value; field.readOnly = true; field.setAttribute('aria-label', '接入邀请内容');
    field.style.cssText = 'display:block;width:100%;height:min(46vh,360px);box-sizing:border-box;background:#1d332c;color:#edf2eb;border:1px solid #486055;border-radius:10px;resize:none;padding:16px;font:16px/1.65 "Microsoft YaHei",sans-serif;';
    const buttons = document.createElement('div'); buttons.style.cssText = 'display:flex;gap:12px;margin-top:16px;';
    const copy = document.createElement('button'), close = document.createElement('button');
    for (const button of [copy, close]) button.style.cssText = 'flex:1;min-height:48px;border:0;border-radius:10px;font:18px "Microsoft YaHei",sans-serif;cursor:pointer;';
    copy.textContent = '复制说明'; copy.style.background = '#8de2c0'; copy.style.color = '#173b31';
    close.textContent = '返回'; close.style.background = '#37514b'; close.style.color = '#edf2eb';
    copy.onclick = () => { void navigator.clipboard.writeText(value).then(() => { copy.textContent = '已复制'; }).catch(() => { field.select(); copy.textContent = '请手动复制'; }); };
    close.onclick = () => { shade.remove(); if (this.connectionText === shade) this.connectionText = null; };
    shade.onkeydown = event => { event.stopPropagation(); if (event.key === 'Escape') close.click(); };
    buttons.append(copy, close); panel.append(heading, field, buttons); shade.append(panel); document.body.append(shade); close.focus();
  }
  private key(e: EventKeyboard) {
    if (e.keyCode === KeyCode.ESCAPE) { if (this.overlay) this.closeDialog(); else this.escape(); }
    if (e.keyCode === KeyCode.TAB) keyboardFocus(false);
    if (e.keyCode === KeyCode.ENTER || e.keyCode === KeyCode.SPACE) keyboardFocus(true);
  }
  protected escape() {}
  onDestroy() {
    this.closeDialog();
    this.closed = true; view.off('canvas-resize', this.resize, this); input.off(Input.EventType.KEY_DOWN, this.key, this); window.removeEventListener('popstate', this.pop);
    this.canvas?.destroy(); this.unscheduleAllCallbacks();
  }
}

