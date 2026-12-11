import { _decorator } from 'cc';
import { SceneBase } from '../core/SceneBase';
import { navigate, lobbyRoute } from '../core/App';
import { catalog } from '../core/Catalog';
import { brassRule, loadMenuArt, menuBackdrop, menuTitle, painting } from '../ui/MenuArt';
import { control, text, ticketPanel } from '../ui/poker/PokerKit';
import { rect } from '../ui/Kit';
import { loadGameArt } from '../ui/GameArt';

const { ccclass }=_decorator;
@ccclass('GameSelect')
export class GameSelect extends SceneBase {
  sceneName='GameSelect' as const;
  protected begin() {
    void Promise.all([loadGameArt(),loadMenuArt('entrance'),loadMenuArt('playbills')]).then(()=>{if(!this.closed)this.redraw();});
  }
  protected draw() {
    const w=this.width,h=this.height,stacked=w/h<.94;
    menuBackdrop(this.screen,w,h,true);
    control(this.screen,'返回',-w/2+76,h/2-45,105,46,()=>this.escape(),{quiet:true});
    menuTitle(this.screen,'选择玩法',0,h/2-93,w-170,40);
    brassRule(this.screen,0,h/2-138,200);
    const cardW=stacked?Math.min(w-54,610):Math.min(w*.41,478);
    const cardH=stacked?Math.min((h-215)/2,365):Math.min(h-234,520);
    (['texas-holdem','werewolf'] as const).forEach((kind,i)=>{
      const x=stacked?0:(i?1:-1)*(cardW/2+15);
      const y=stacked?h/2-164-cardH/2-i*(cardH+18):-58;
      const tile=ticketPanel(this.screen,x,y,cardW,cardH,{fill:'#201b22',alpha:255,stroke:'#d8ae69',strokeAlpha:235});
      const foot=stacked?95:135, artH=cardH-foot-12;
      painting(tile,i?'wolf':'poker',0,(foot-2)/2,cardW-16,artH,.5,i?.34:.58);
      rect(tile,'Brass picture rail',0,-cardH/2+foot,cardW-18,2,'#a07a4b');
      const left=stacked?-cardW*.19:0,titleY=-cardH/2+foot-(stacked?30:32);
      menuTitle(tile,catalog[kind].title,left,titleY,stacked?cardW*.56:cardW-42,stacked?28:32);
      text(tile,catalog[kind].seats+' 席   ·   '+(i?'发言推理':'下注博弈'),left,titleY-34,stacked?cardW*.56:cardW-40,30,17,'#d7c6ad','center');
      control(tile,'进入',stacked?cardW*.29:0,-cardH/2+(stacked?47:31),stacked?cardW*.29:cardW*.66,stacked?50:46,()=>navigate(lobbyRoute(kind)),{primary:true,size:20});
    });
  }
  protected escape(){navigate({scene:'MainMenu'});}
}
