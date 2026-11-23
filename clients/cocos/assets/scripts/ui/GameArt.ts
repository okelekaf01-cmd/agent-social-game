import { Node, resources, Texture2D, SpriteFrame, Sprite, Rect, Graphics } from 'cc';
import { node, color } from './Kit';

export type GameIcon = 'agent' | 'settings' | 'rules' | 'watch';
const frames: Partial<Record<GameIcon|'ticket'|'stage',SpriteFrame>> = {};
let promise:Promise<void>|null=null;
let icons:Texture2D|null=null, ticket:Texture2D|null=null;
const texture=(path:string)=>new Promise<Texture2D>((resolve,reject)=>resources.load(path+'/texture',Texture2D,(error,value)=>error?reject(error):resolve(value)));
export function loadGameArt():Promise<void>{
  if(!promise)promise=Promise.all([texture('poker/ui/button-mint'),texture('poker/ui/icons'),texture('theater/stage')]).then(([button,atlas,stage])=>{
    icons=atlas;ticket=button;
    const frame=(t:Texture2D,rect?:Rect)=>{const f=new SpriteFrame();f.texture=t;if(rect)f.rect=rect;return f;};
    // Runtime frames trim transparent padding; the original generated assets stay intact.
    frames.ticket=frame(button,new Rect(button.width*120/2172,button.height*130/724,button.width*1940/2172,button.height*460/724));frames.stage=frame(stage);
    const cell=atlas.width/3;
    for(const [name,index] of [['agent',1],['settings',2],['rules',3],['watch',4]] as const)frames[name]=frame(atlas,new Rect(index%3*cell,Math.floor(index/3)*cell,cell,cell));
  }).catch(()=>{promise=null;});
  return promise;
}
export function gameArt(parent:Node,key:GameIcon|'ticket'|'stage',x:number,y:number,w:number,h=w):Node|null{
  if(key==='rules'){
    const n=node(parent,'Game rules book',x,y,w,h),g=n.addComponent(Graphics),sx=w/2,sy=h/2;
    g.fillColor=color('#eee4cf');g.strokeColor=color('#a7c5ab');g.lineWidth=1;
    g.moveTo(0,-sy*.65);g.quadraticCurveTo(-sx*.4,-sy*.4,-sx*.86,-sy*.6);g.lineTo(-sx*.86,sy*.7);g.quadraticCurveTo(-sx*.4,sy*.9,0,sy*.6);g.quadraticCurveTo(sx*.4,sy*.9,sx*.86,sy*.7);g.lineTo(sx*.86,-sy*.6);g.quadraticCurveTo(sx*.4,-sy*.4,0,-sy*.65);g.close();g.fill();g.stroke();
    g.strokeColor=color('#456c55');g.moveTo(0,-sy*.6);g.lineTo(0,sy*.55);g.stroke();for(const side of [-1,1])for(const yy of [-.2,.1,.4]){g.moveTo(side*sx*.2,yy*sy);g.lineTo(side*sx*.65,(yy+.05)*sy);g.stroke();}return n;
  }
  const frame=frames[key];if(!frame)return null;
  const n=node(parent,'Game artwork '+key,x,y,w,h),s=n.addComponent(Sprite);s.sizeMode=Sprite.SizeMode.CUSTOM;s.spriteFrame=frame;return n;
}
export function gameArtUrls(){return {icons:icons?.image?.nativeUrl,ticket:ticket?.image?.nativeUrl};}
