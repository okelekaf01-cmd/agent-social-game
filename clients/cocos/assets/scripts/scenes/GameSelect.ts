import { loadPokerAssets, feltSprite, avatar } from '../ui/poker/PokerAssets';
import { panel, text, control, playingCard, ticketPanel } from '../ui/poker/PokerKit';
import { _decorator, Label } from 'cc';
import { SceneBase } from '../core/SceneBase';
import { navigate, lobbyRoute } from '../core/App';
import { node, rect, ellipse, label, button, palette } from '../ui/Kit';
import { tavern, card, chips, moon, portrait } from '../ui/PixelArt';
import type { GameKind } from '../net/PublicTable';
const { ccclass } = _decorator;
@ccclass('GameSelect')
export class GameSelect extends SceneBase {
  sceneName = 'GameSelect' as const;
  protected begin() { void loadPokerAssets().then(()=> { if (!this.closed) this.redraw(); }); }
  protected draw() {
    feltSprite(this.screen,0,0,this.width,this.height);
    control(this.screen,'返回',-this.width/2+65,this.height/2-42,90,44,()=>navigate({scene:'MainMenu'}),{quiet:true});
    const heading=text(this.screen,'选择玩法',0,this.height/2-112,this.width-60,62,36,'#eee4cf','center');heading.getComponent(Label)!.fontFamily='SimSun';heading.getComponent(Label)!.isBold=true;
    const width=this.mobile?this.width-60:Math.min(470,this.width*.4), height=this.mobile?(this.height-240)/2:Math.min(480,this.height-250);
    const choices: [GameKind,string][]=[['texas-holdem','德州扑克'],['werewolf','狼人杀']];
    choices.forEach(([kind,title],i)=> {
      const x=this.mobile?0:(i?1:-1)*(width/2+20), y=this.mobile?(i?-1:1)*(height/2+10)-65:-45;
      const tile=ticketPanel(this.screen,x,y,width,height,{fill:i?'#293e47':'#244b3a',alpha:100,stroke:'#d7d0aa',strokeAlpha:150});
      const artY=height*(this.mobile?.22:.14), scale=Math.min(1,height/420);
      if (!i) { const a=playingCard(tile,37,-44*scale,artY,110*scale,158*scale);a.angle=9;const b=playingCard(tile,12,44*scale,artY,110*scale,158*scale);b.angle=-6; }
      else { [3,6,2].forEach((index,j)=>avatar(tile,{id:'cover'+index,name:''},index,(j-1)*105*scale,artY,(j===1?136:96)*scale)); }
      text(tile,title,0,this.mobile?-30:-75,width-30,48,34,'#edf2eb','center');
      control(tile,'进入',0,-height/2+43,width-50,54,()=>navigate(lobbyRoute(kind)),{primary:true});
    });
  }
  protected escape() { navigate({ scene: 'MainMenu' }); }
}
