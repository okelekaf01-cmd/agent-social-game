import { gameArt, type GameIcon } from '../GameArt';
import { Graphics, Label, Node, UIOpacity, Mask, ScrollView, UITransform, view } from 'cc';
import { color, node, registerFocus } from '../Kit';
import { preferences } from '../../core/App';

export const palette = {
  felt: '#173b31', text: '#edf2eb', muted: '#afc2be', quiet: '#78958d',
  mint: '#8de2c0', panel: '#37514b', line: '#90a99e', cream: '#f3ecdf',
  ink: '#304655', red: '#cb6553', chip: '#91b5c9',
};
export interface PanelOptions {
  fill?: string; alpha?: number; stroke?: string; strokeAlpha?: number;
  radius?: number; name?: string;
}
export function panel(parent: Node, x: number, y: number, w: number, h: number, options: PanelOptions = {}): Node {
  const n = node(parent, options.name || 'Soft panel', x, y, w, h);
  const g = n.addComponent(Graphics), radius = Math.min(options.radius ?? 14, w / 2, h / 2);
  g.fillColor = color(options.fill ?? palette.panel, options.alpha ?? 170);
  g.roundRect(-w / 2, -h / 2, w, h, radius); g.fill();
  if (options.stroke) {
    g.lineWidth = 1; g.strokeColor = color(options.stroke, options.strokeAlpha ?? 64);
    g.roundRect(-w / 2 + .5, -h / 2 + .5, w - 1, h - 1, radius); g.stroke();
  }
  return n;
}
/** A fixed text box: callers choose line count and truncate before drawing. */
export function text(parent: Node, value: string, x: number, y: number, w: number, h: number,
  size = 20, fill = palette.text, align: 'left' | 'center' | 'right' = 'left'): Node {
  const n = node(parent, value.slice(0, 48) || 'Text', x, y, w, h), l = n.addComponent(Label);
  l.string = value; l.fontFamily = 'Microsoft YaHei';
  l.fontSize = size * (preferences.largeText ? 1.12 : 1); l.lineHeight = l.fontSize * 1.3;
  l.color = color(fill); l.horizontalAlign = align === 'left' ? Label.HorizontalAlign.LEFT : align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
  l.verticalAlign = Label.VerticalAlign.CENTER; l.overflow = Label.Overflow.CLAMP; l.enableWrapText = true;
  return n;
}
export function clickable(n: Node, action: () => void) {
  n.on(Node.EventType.TOUCH_END, action); registerFocus(n, action); return n;
}
export interface ControlOptions { primary?: boolean; enabled?: boolean; quiet?: boolean; size?: number; icon?:GameIcon; display?:boolean }
export function control(parent: Node, value: string, x: number, y: number, w: number, h: number,
  action: () => void, options: ControlOptions = {}): Node {
  const enabled=options.enabled!==false,minHit=44*view.getVisibleSize().width/Math.max(1,window.innerWidth),n=node(parent,value||'Control',x,y,Math.max(w,minHit),Math.max(h,minHit)),face=node(n,'Control face',0,0,w,h);
  const primary=!!options.primary && enabled;
  ticketPanel(face,0,-2,w,h,{fill:'#130f16',alpha:170,strokeAlpha:0});
  const plaque=primary && gameArt(face,'plaque',0,0,w,h);
  if(!plaque)ticketPanel(face,0,0,w,h,{fill:primary?'#ddb575':options.quiet?'#241f27':'#382a29',alpha:245,
    stroke:primary?'#fff0b6':enabled?'#b28a54':'#72635a',strokeAlpha:options.quiet?125:225});
  if(w>=220 && !plaque){
    const g=node(face,'Inlaid pins').addComponent(Graphics);g.fillColor=color(primary?'#8f6032':'#aa8252');
    for(const side of [-1,1]){ const px=side*(w/2-14);g.moveTo(px,3);g.lineTo(px+3,0);g.lineTo(px,-3);g.lineTo(px-3,0);g.close();g.fill(); }
  }
  const iconSize=Math.min(32,h-12),withIcon=!!options.icon;
  if(options.icon)gameArt(face,options.icon,-w/2+iconSize/2+12,0,iconSize);
  const caption=text(face,value,withIcon?12:0,1,w-(withIcon?52:18),h-6,options.size??20,plaque?'#ffe0a1':primary?'#39251d':enabled?'#ffebc4':'#c5b7a7','center');
  const captionLabel=caption.getComponent(Label)!;
  captionLabel.fontFamily='SimSun, "Songti SC", Georgia, serif';captionLabel.isBold=primary||!!options.display;
  const opacity=n.addComponent(UIOpacity);opacity.opacity=enabled?255:185;
  const reset=()=>{face.setPosition(0,0,0);face.setScale(1,1,1);opacity.opacity=255;};
  if(enabled){
    n.on(Node.EventType.MOUSE_ENTER,()=>{opacity.opacity=235;face.setPosition(0,1,0);});
    n.on(Node.EventType.MOUSE_LEAVE,reset);
    n.on(Node.EventType.TOUCH_START,()=>{face.setPosition(0,-2,0);face.setScale(.98,.98,1);});
    n.on(Node.EventType.TOUCH_CANCEL,reset);clickable(n,()=>{reset();action();});
  }
  return n;
}
/** A shaped ticket edge that remains crisp and clickable at every control width. */
export function ticketPanel(parent:Node,x:number,y:number,w:number,h:number,options:PanelOptions={}):Node{
  const n=node(parent,options.name||'Admission ticket',x,y,w,h),g=n.addComponent(Graphics),r=Math.min(10,h*.18,w*.08);
  const path=(inset:number)=>{const l=-w/2+inset,b=-h/2+inset,rr=w/2-inset,t=h/2-inset,c=Math.max(2,r-inset*.3);
    g.moveTo(l+c,b);g.lineTo(rr-c,b);g.quadraticCurveTo(rr-c,b+c,rr,b+c);g.lineTo(rr,t-c);g.quadraticCurveTo(rr-c,t-c,rr-c,t);g.lineTo(l+c,t);g.quadraticCurveTo(l+c,t-c,l,t-c);g.lineTo(l,b+c);g.quadraticCurveTo(l+c,b+c,l+c,b);g.close();};
  path(0);g.fillColor=color(options.fill||'#244b3c',options.alpha??255);g.fill();g.lineWidth=1;g.strokeColor=color(options.stroke||'#b7c6a0',options.strokeAlpha??120);path(.5);g.stroke();
  if(w>130&&h>42){g.strokeColor=color(options.stroke||'#b7c6a0',70);path(5);g.stroke();}return n;
}
export function menuEntry(parent:Node,value:string,icon:GameIcon,x:number,y:number,w:number,action:()=>void):Node{
  const n=node(parent,value,x,y,w,74);gameArt(n,icon,0,15,40);text(n,value,0,-23,w,28,18,palette.cream,'center');
  n.on(Node.EventType.TOUCH_START,()=>n.setScale(.97,.97,1));n.on(Node.EventType.TOUCH_CANCEL,()=>n.setScale(1,1,1));clickable(n,()=>{n.setScale(1,1,1);action();});return n;
}
export function dot(parent: Node, x: number, y: number, radius = 4, fill = palette.mint, hollow = false): Node {
  const n = node(parent, 'Status dot', x, y, radius * 2, radius * 2), g = n.addComponent(Graphics);
  g.circle(0, 0, radius);
  if (hollow) { g.strokeColor = color(fill, 140); g.lineWidth = 1.4; g.stroke(); }
  else { g.fillColor = color(fill); g.fill(); }
  return n;
}
export function divider(parent: Node, x: number, y: number, width: number): Node {
  const n = node(parent, 'Hairline', x, y, width, 1), g = n.addComponent(Graphics);
  g.strokeColor = color(palette.line, 42); g.lineWidth = 1; g.moveTo(-width / 2, 0); g.lineTo(width / 2, 0); g.stroke(); return n;
}
/** Suit shapes remain crisp at any resolution and do not depend on emoji fonts. */
export function suit(parent: Node, kind: number, x: number, y: number, size: number, fill: string, alpha = 255): Node {
  const n = node(parent, 'Suit ' + kind, x, y, size, size), g = n.addComponent(Graphics);
  g.fillColor = color(fill, alpha);
  const s = size / 2;
  if (kind === 3) {
    g.moveTo(0, s); g.lineTo(s * .7, 0); g.lineTo(0, -s); g.lineTo(-s * .7, 0); g.close(); g.fill();
  } else if (kind === 1) {
    g.moveTo(0, -s * .85); g.bezierCurveTo(-s * 1.65, s * .12, -s * .65, s * 1.55, 0, s * .55);
    g.bezierCurveTo(s * .65, s * 1.55, s * 1.65, s * .12, 0, -s * .85); g.close(); g.fill();
  } else if (kind === 0) {
    g.moveTo(0, s); g.bezierCurveTo(-s * .5, s * .35, -s * 1.4, -s * .1, -s * .7, -s * .5);
    g.bezierCurveTo(-s * .3, -s * .77, 0, -s * .38, 0, -s * .22);
    g.bezierCurveTo(0, -s * .38, s * .3, -s * .77, s * .7, -s * .5);
    g.bezierCurveTo(s * 1.4, -s * .1, s * .5, s * .35, 0, s); g.close(); g.fill();
    g.moveTo(-s * .35, -s * .88); g.quadraticCurveTo(0, -s * .5, 0, -s * .12); g.quadraticCurveTo(0, -s * .5, s * .35, -s * .88); g.close(); g.fill();
  } else {
    for (const [cx, cy] of [[0, .43], [-.47, -.14], [.47, -.14]]) { g.circle(cx * s, cy * s, s * .5); g.fill(); }
    g.moveTo(-s * .35, -s * .88); g.quadraticCurveTo(0, -s * .5, 0, 0); g.quadraticCurveTo(0, -s * .5, s * .35, -s * .88); g.close(); g.fill();
  }
  return n;
}
export interface CardOptions { slot?: boolean; private?: boolean }
export function playingCard(parent: Node, value: number | null, x: number, y: number, w: number, h: number, options: CardOptions = {}): Node {
  const valid = value !== null && Number.isInteger(value) && value >= 0 && value < 52;
  const n = node(parent, options.slot ? 'Unrevealed community card' : options.private ? 'Owner-authorized card' : 'Public playing card', x, y, w, h);
  if (!valid) {
    panel(n, 0, 0, w, h, { radius: w * .085, fill: '#16362d', alpha: 110, stroke: palette.line, strokeAlpha: 80 });
    suit(n, 0, 0, 0, w * .33, palette.line, 54); return n;
  }
  panel(n, 0, -3, w + 1, h + 1, { radius: w * .09, fill: '#071c16', alpha: 66 });
  panel(n, 0, 0, w, h, { radius: w * .085, fill: palette.cream, alpha: 255, stroke: '#fff8ed', strokeAlpha: 160 });
  const rank = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'][value! % 13];
  const kind = Math.floor(value! / 13), ink = kind === 1 || kind === 3 ? palette.red : palette.ink;
  const title = text(n, rank, -w * .24, h * .29, w * .39, h * .29, w * .3, ink);
  title.getComponent(Label)!.fontFamily = 'Arial';
  suit(n, kind, -w * .265, h * .085, w * .16, ink);
  suit(n, kind, w * .065, -h * .14, w * .48, ink);
  return n;
}
export function chipStack(parent: Node, x: number, y: number, size = 24): Node {
  const n = node(parent, 'Chip stack', x, y, size, size), g = n.addComponent(Graphics);
  for (let i = 0; i < 3; i++) {
    const yy = (i - 1) * size * .18;
    g.fillColor = color(i === 1 ? '#537d93' : palette.chip); g.ellipse(0, yy, size * .43, size * .21); g.fill();
    g.strokeColor = color('#d3e5e6', 180); g.lineWidth = Math.max(1, size * .045); g.ellipse(0, yy + size * .045, size * .4, size * .17); g.stroke();
    for (const xx of [-.27, .27]) { g.moveTo(xx * size, yy - size * .12); g.lineTo(xx * size, yy - size * .03); } g.stroke();
  }
  return n;
}

/** Fixed-size readable text in a masked scroll view; long speeches never shrink. */
export function scrollText(parent: Node, value: string, x: number, y: number, w: number, h: number, size = 21): Node {
  const viewport = node(parent, 'Scrollable conversation', x, y, w, h);
  viewport.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
  const scroll = viewport.addComponent(ScrollView); scroll.horizontal = false; scroll.vertical = true;
  const font = size * (preferences.largeText ? 1.12 : 1);
  const lines = value.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(Array.from(line).length / Math.max(1, (w-16)/font))), 0);
  const height = Math.max(h, lines * font * 1.3 + 16);
  const content = node(viewport, 'Conversation content', 0, h/2, w, height);
  content.getComponent(UITransform)!.setAnchorPoint(.5, 1);
  const n = text(content, value, 0, -height/2, w-16, height-8, size);
  n.getComponent(Label)!.verticalAlign = Label.VerticalAlign.TOP;
  scroll.content = content; scroll.inertia = true; scroll.brake = .8;
  return viewport;
}
