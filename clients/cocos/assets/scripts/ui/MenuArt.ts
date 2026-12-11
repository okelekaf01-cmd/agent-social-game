import { Graphics, Label, Mask, Node, Rect, resources, Size, Sprite, SpriteFrame, Texture2D } from 'cc';
import { color, node, rect } from './Kit';
import { text } from './poker/PokerKit';

type Painting = 'entrance' | 'poker' | 'wolf';
const paintings = new Map<Painting,SpriteFrame>();
const pending = new Map<string,Promise<void>>();

export function loadMenuArt(asset:'entrance'|'playbills') {
  let request=pending.get(asset);
  if (!request) {
    request=new Promise<void>(resolve=>resources.load('theater/'+asset+'/texture',Texture2D,(error,texture)=>{
      if (error) { console.warn('Menu painting unavailable',asset,error); pending.delete(asset); resolve(); return; }
      const keys:Painting[]=asset==='entrance'?['entrance']:['poker','wolf'];
      const w=Math.floor(texture.width/keys.length), h=texture.height;
      keys.forEach((key,i)=>{
        const frame=new SpriteFrame();
        frame.packable=false;
        frame.reset({texture,rect:new Rect(i*w,0,w,h),originalSize:new Size(w,h)});
        paintings.set(key,frame);
      });
      resolve();
    }));
    pending.set(asset,request);
  }
  return request;
}

export function painting(parent:Node,key:Painting,x:number,y:number,w:number,h:number,focusX=.5,focusY=.5) {
  const frame=paintings.get(key);
  if (!frame) return false;
  const crop=node(parent,'Painting '+key,x,y,w,h);
  crop.addComponent(Mask).type=Mask.Type.GRAPHICS_RECT;
  const scale=Math.max(w/frame.rect.width,h/frame.rect.height);
  const sw=frame.rect.width*scale,sh=frame.rect.height*scale;
  const pic=node(crop,'Illustration',(.5-focusX)*(sw-w),(focusY-.5)*(sh-h),sw,sh);
  const sprite=pic.addComponent(Sprite);sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.spriteFrame=frame;
  return true;
}

export function menuBackdrop(parent:Node,w:number,h:number,dark=false) {
  rect(parent,'Midnight blue',0,0,w,h,'#172338');
  const portrait=w/h<1;
  painting(parent,'entrance',0,0,w,h,portrait?.87:.5);
  if (dark) { rect(parent,'Evening shade',0,0,w,h,'#0f1521',undefined,191); return; }
  const shade=node(parent,'Title lighting'),g=shade.addComponent(Graphics);
  for(let i=0;i<64;i++){
    const amount=portrait?(1-i/63)**2:(1-i/63)**1.5;
    g.fillColor=color('#10121f',Math.round((portrait?244:180)*amount));
    if(portrait)g.rect(-w/2,-h/2+i*h/64,w,h/64);
    else g.rect(-w/2+i*w/64,-h/2,w/64,h);
    g.fill();
  }
}

export function menuTitle(parent:Node,value:string,x:number,y:number,w:number,size:number) {
  for(const shadow of [true,false]){
    const title=text(parent,value,x+(shadow?1:0),y-(shadow?3:0),w,size*1.6,size,shadow?'#1a1020':'#ffe7ae','center').getComponent(Label)!;
    title.fontFamily='SimSun, "Songti SC", Georgia, serif';title.isBold=true;
  }
}

export function brassRule(parent:Node,x:number,y:number,w:number) {
  const n=node(parent,'Engraved star',x,y),g=n.addComponent(Graphics);
  g.strokeColor=color('#c49c58');g.lineWidth=1.3;
  for(const side of [-1,1]){g.moveTo(side*10,0);g.lineTo(side*w/2,0);}
  g.stroke();g.fillColor=color('#ffda8b');
  g.moveTo(0,6);g.lineTo(3,0);g.lineTo(0,-6);g.lineTo(-3,0);g.close();g.fill();
}
