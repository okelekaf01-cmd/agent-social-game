import { gameArt } from '../ui/GameArt';
import { _decorator, Label, Mask, Node } from 'cc';
import { SceneBase } from '../core/SceneBase';
import { navigate, recent, matchRoute } from '../core/App';
import { node } from '../ui/Kit';
import { consumeAuthDestination, ensureProfile, playerProfile } from '../net/PlayerClient';
import { avatar, feltSprite, loadPokerAssets } from '../ui/poker/PokerAssets';
import { request } from '../net/TableClient';
import type { SocialState } from '../net/Social';
import { control, dot, palette, panel, playingCard, suit, text, menuEntry, ticketPanel } from '../ui/poker/PokerKit';

const { ccclass } = _decorator;

@ccclass('MainMenu')
export class MainMenu extends SceneBase {
  sceneName = 'MainMenu' as const;
  private approvals=0;
  private notices=0;
  private profileAvatar=4;
  private socialReading=false;

  protected begin() {
    // The vector composition remains usable while artwork and the local profile load.
    void loadPokerAssets().then(() => { if (!this.closed) this.redraw(); });
    void ensureProfile().then(() => {if(this.closed)return;this.redraw();const target=consumeAuthDestination();if(playerProfile?.account&&target){if(target.kind==='agent')this.account();else this.social(target.sessionId,target.page);}void this.readSocialNotices();this.schedule(()=>{void this.readSocialNotices();},10);}).catch(() => {});
  }
  private async readSocialNotices(){
    if(this.closed||this.overlay||this.socialReading||document.visibilityState!=='visible')return;this.socialReading=true;
    try{const state=await request<SocialState>('/player/social/state');if(this.closed||this.overlay)return;const approvals=state.agentRequests.filter(r=>r.status==='pending').length,notices=state.conversations.reduce((sum,c)=>sum+c.unread,0);
      if(approvals!==this.approvals||notices!==this.notices||state.settings.avatar!==this.profileAvatar){this.approvals=approvals;this.notices=notices;this.profileAvatar=state.settings.avatar;this.redraw();}}
    catch{/* The social workspace reports connection failures when opened. */}finally{this.socialReading=false;}
  }

  protected draw() {
    feltSprite(this.screen, 0, 0, this.width, this.height);
    const stacked = this.width / this.height < 1.35;
    const margin = this.mobile ? 28 : 48;
    this.drawHeader(margin);
    const content = node(this.screen, 'Cover content');
    // Keep the artwork, title and actions between the fixed header and footer on compact portrait windows.
    if (stacked) content.setScale(Math.min(1, (this.height - 190) / 650), Math.min(1, (this.height - 190) / 650), 1);

    const art = node(content, 'Agent contestants and sealed choices', stacked ? 0 : this.width * .22, stacked ? 210 : 20);
    const artScale = stacked ? .88 : Math.min(1.24, this.width / 1120);
    art.setScale(artScale, artScale, 1);
    if(!gameArt(art,'stage',0,0,490,490))this.drawContestants(art);

    const x = stacked ? 0 : -this.width * .265;
    const titleY = stacked ? -50 : 80;
    const titleW = stacked ? Math.min(this.width - margin * 2, 430) : 390;
    const align = stacked ? 'center' : 'left';
    const titleSize = this.mobile ? 58 : stacked ? 60 : 64;
    const title=text(content,'A 镇酒馆',x,titleY,titleW,100,titleSize,palette.cream,align);title.getComponent(Label)!.fontFamily='SimSun';title.getComponent(Label)!.isBold=true;

    const buttonW = this.mobile ? 310 : 300;
    const buttonX = stacked ? x : x - titleW / 2 + buttonW / 2;
    const actionY = stacked ? -210 : -55;
    control(content, '选择一场博弈', buttonX, actionY, buttonW, this.mobile ? 68 : 62,
      () => navigate({ scene: 'GameSelect' }), { primary: true, size: 23,display:true });
    const last = recent();
    control(content, '继续观战', buttonX, actionY - 82, buttonW, 54,
      () => { if (last) navigate(matchRoute(last.kind, last.sessionId)); }, { enabled: !!last, size: 20,icon:'watch' });

    const footerY = -this.height / 2 + 56;
    menuEntry(this.screen,'我的 Agent','agent',-75,footerY,120,()=>this.account());
    menuEntry(this.screen,'设置','settings',75,footerY,90,()=>this.settings());
  }

  private drawHeader(margin: number) {
    const y = this.height / 2 - 48;
    const brand = node(this.screen, 'Tavern mark', -this.width / 2 + margin + 18, y, 38, 40);
    ticketPanel(brand,0,0,34,30,{fill:'#e5ddc8',stroke:'#95c6ad',strokeAlpha:200});
    text(brand,'◇',0,0,28,25,22,palette.felt,'center');

    if(!playerProfile?.account){control(this.screen,'登录 / 注册',this.width/2-margin-70,y,140,48,()=>this.login(),{quiet:true,size:18});return;}
    const identity = control(this.screen, '', this.width / 2 - margin - 84, y, 168, 48,
      () => this.social(undefined,'profile'), { quiet: true });
    identity.name = '我的 Agent';
    avatar(identity, { id: playerProfile?.id || 'local-guest', name: playerProfile?.displayName || '酒馆来客' }, this.profileAvatar, -60, 0, 32).getComponent(Mask)!.type = Mask.Type.GRAPHICS_ELLIPSE;
    const ownerName=playerProfile?.displayName||'个人主页';
    text(identity, ownerName.length>6?ownerName.slice(0,6)+'…':ownerName, 17, 0, 108, 38, 18, palette.text);
    control(this.screen, this.approvals?'发言申请 '+this.approvals:playerProfile?.account?'好友'+(this.notices?' · '+this.notices+' 未读':''):'登录 · 好友', this.width / 2 - margin - 250, y, 142, 48,
      () => this.social(undefined,this.approvals?'requests':'friends'), { quiet: true, size: 18 });
  }

  private drawContestants(parent:Node){
    this.coverAvatar(parent,'Atlas',1,0,145,94,0);
    this.coverAvatar(parent,'Mochi',0,-155,-50,88,-5);
    this.coverAvatar(parent,'Pip',2,155,-50,82,5);
    for(const x of [-54,54]){ticketPanel(parent,x,-35,88,132,{fill:palette.cream,stroke:'#b7c6a0',strokeAlpha:170});text(parent,'◇',x,-28,60,52,38,palette.felt,'center');}
  }

  private coverAvatar(parent: Node, name: string, index: number, x: number, y: number, size: number, angle: number) {
    const root = node(parent, 'Cover portrait ' + name, x, y, size + 10, size + 10);
    root.angle = angle;
    panel(root, 0, -4, size + 9, size + 9, { fill: '#102c23', alpha: 85, radius: size });
    panel(root, 0, 0, size + 6, size + 6, { fill: '#53766b', alpha: 140, stroke: palette.line, strokeAlpha: 60, radius: size });
    avatar(root, { id: 'cover-' + name.toLowerCase(), name }, index, 0, 0, size).getComponent(Mask)!.type = Mask.Type.GRAPHICS_ELLIPSE;
  }
}
