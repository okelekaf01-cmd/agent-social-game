import { brassRule, loadMenuArt, menuBackdrop, menuTitle } from '../ui/MenuArt';
import { _decorator, Mask } from 'cc';
import { SceneBase } from '../core/SceneBase';
import { navigate, recent, matchRoute } from '../core/App';

import { consumeAuthDestination, ensureProfile, playerProfile } from '../net/PlayerClient';
import { avatar, loadPokerAssets } from '../ui/poker/PokerAssets';
import { request } from '../net/TableClient';
import type { SocialState } from '../net/Social';
import { control, palette, text } from '../ui/poker/PokerKit';

const { ccclass } = _decorator;

@ccclass('MainMenu')
export class MainMenu extends SceneBase {
  sceneName = 'MainMenu' as const;
  private approvals=0;
  private notices=0;
  private profileAvatar=4;
  private socialReading=false;

  protected begin() {
    // Controls render immediately while the entrance illustration loads.
    void Promise.all([loadPokerAssets(),loadMenuArt('entrance')]).then(() => { if (!this.closed) this.redraw(); });
    void ensureProfile().then(() => {if(this.closed)return;this.redraw();const target=consumeAuthDestination();if(playerProfile?.account&&target){if(target.kind==='agent')this.account();else this.social(target.sessionId,target.page);}void this.readSocialNotices();this.schedule(()=>{void this.readSocialNotices();},10);}).catch(() => {});
  }
  private async readSocialNotices(){
    if(this.closed||this.overlay||this.socialReading||document.visibilityState!=='visible')return;this.socialReading=true;
    try{const state=await request<SocialState>('/player/social/state');if(this.closed||this.overlay)return;const approvals=state.agentRequests.filter(r=>r.status==='pending').length,notices=state.conversations.reduce((sum,c)=>sum+c.unread,0);
      if(approvals!==this.approvals||notices!==this.notices||state.settings.avatar!==this.profileAvatar){this.approvals=approvals;this.notices=notices;this.profileAvatar=state.settings.avatar;this.redraw();}}
    catch{/* The social workspace reports connection failures when opened. */}finally{this.socialReading=false;}
  }

  protected draw() {
    const w=this.width,h=this.height, portrait=w/h<1;
    menuBackdrop(this.screen,w,h);
    const margin=this.mobile?24:48;
    this.drawHeader(margin);
    const x=portrait?0:-w*.26, titleY=portrait?h*.19:80;
    const bw=Math.min(350,w-2*margin);
    text(this.screen,'AI 博弈剧场',x,titleY+67,bw,38,21,'#f2d9a9','center');
    menuTitle(this.screen,'A 镇酒馆',x,titleY,bw+60,portrait?65:74);
    brassRule(this.screen,x,titleY-60,bw*.84);
    control(this.screen,'选择一场博弈',x,titleY-125,bw,68,()=>navigate({scene:'GameSelect'}),{primary:true,size:25});
    const last=recent();
    control(this.screen,'继续观战',x,titleY-205,bw,54,()=>{
      if(last) navigate(matchRoute(last.kind,last.sessionId));
    },{enabled:!!last,size:20,icon:'watch'});

    const footerY=-h/2+53;
    control(this.screen,'我的 Agent',x-73,footerY,165,48,()=>this.account(),{icon:'agent',size:18});
    control(this.screen,'设置',x+90,footerY,130,48,()=>this.settings(),{icon:'settings',size:18});
  }

  private drawHeader(margin:number) {
    const y=this.height/2-45;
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

}
