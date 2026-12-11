import { readPortrait } from './TablePortrait';
import { Component, isValid, Label, Mask, Rect, Size, tween, Vec3, Node, resources, Sprite, SpriteFrame, Texture2D, UIOpacity, UITransform } from 'cc';
import { TavernJournal } from './TavernJournal';
import { preferences } from '../../core/App';
import type { GameTable } from '../../net/PublicTable';
import type { SeatView } from '../../net/SeatView';
import { tableNow } from '../../net/TableClient';
import type { TableEffect } from '../../animation/FrameDiff';
import { clear, color, node, rect } from '../Kit';
import { PokerBoard, type PokerCallbacks } from './PokerBoard';
import { clickable, panel, text } from './PokerKit';
import { clipped } from './PokerLayout';

const art = new Map<string, SpriteFrame>();
let loading: Promise<void> | undefined;
let ready = false;
const smoothKeys = new Set(['lamp', 'hearth', 'candle', 'active', 'me', 'brass', 'stage', 'rearWall', 'phoneTable', 'phoneBooth', 'ledger', 'nameplate', 'hangingSign', 'medal']);
export function loadTavern() {
  const keys=['stage','rearWall','phoneTable','phoneBooth','ledger','nameplate','hangingSign','medal','lettering','lamp','hearth','candle','brass','active','me','slot','chip','back',
    ...bodies,...bodies.map(k=>k+'blink'),...Array.from({length:52},(_,i)=>'face'+i),
    ];
  return loading ??= Promise.all(keys.map(key=>new Promise<void>((resolve,reject)=>
    resources.load('tavern/'+key+'/texture', Texture2D, (error,texture)=>{
      if(error){reject(error);return;}
      const flt = (smoothKeys.has(key) || key.startsWith('face') || key === 'back') ? Texture2D.Filter.LINEAR : Texture2D.Filter.NEAREST;
      texture.setFilters(flt, flt);
      const frame=new SpriteFrame();frame.packable=false;frame.texture=texture;art.set(key,frame);
      if (key === 'stage') loadScenery(texture);
      if (key === 'lettering') loadGlyphs(texture);
      resolve();
    })))).then(()=>{ ready = true; }).catch(error=>{art.clear();loading=undefined;console.warn('Tavern artwork unavailable',error);});
}
export const tavernReady = () => ready;

const STAGE_W = 1280, STAGE_H = 680;
const cream='#f3ecdf',gold='#f2c46b',mint='#98f0c8',coral='#ea8d6a',muted='#b8b09a';
const SERIF='SimSun, "Songti SC", Georgia, serif';
const cardX = (index:number) => 640 + (index - 2) * 114;
const cardY = 300, cardScale = 1.33;
const bodies=['ghost','cat','robot','spirit','bird','mushroom'];

function sprite(parent:Node,key:string,x:number,y:number) {
  const f=art.get(key)!;
  const isCard = key.startsWith('face') || key === 'back';
  const n=node(parent,key,x,-y,isCard?76:f.rect.width,isCard?100:f.rect.height);
  const s=n.addComponent(Sprite);s.sizeMode=Sprite.SizeMode.CUSTOM;s.spriteFrame=f;return n;
}

function fitting(parent:Node,key:string,x:number,y:number,w:number,h:number) {
  const n=sprite(parent,key,x,y);
  n.getComponent(UITransform)!.setContentSize(w,h);
  return n;
}
export function drawTavernHeader(parent:Node,width:number,top:number) {
  fitting(parent,'woodDetail',0,-top+24,width,48);
  fitting(parent,'hangingSign',-width/2+92,-top+23,174,62);
  words(parent,'A 镇酒馆',-width/2+92,-top+31,134,23,'#ffdf9d',true,true);
}
export function tavernTab(parent:Node,title:string,x:number,w:number,action:()=>void) {
  const hit=node(parent,title,x,0,w,42);
  fitting(hit,'nameplate',0,0,w,36);
  words(hit,title,0,0,w-10,18,'#ffe2aa',true,true);
  clickable(hit,action);
}

const alphabet = '底池加注跟所需至桌边记录0123456789,';
const amountFormat = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});

function glyphWidth(char: string) {
  if (char === ',') return 18;
  return /[0-9]/.test(char) ? 34 : 56;
}
function loadScenery(texture: Texture2D) {
  for (const [key, region] of [
    ['woodDetail',new Rect(80,530,900,110)],
    ['apronDetail',new Rect(360,459,470,218)]
  ] as const) {
    const x = Math.round(region.x * texture.width / STAGE_W);
    const y = Math.round(region.y * texture.height / STAGE_H);
    const right = Math.round((region.x + region.width) * texture.width / STAGE_W);
    const bottom = Math.round((region.y + region.height) * texture.height / STAGE_H);
    const pixels = new Rect(x, y, right-x, bottom-y);
    const frame = new SpriteFrame();
    frame.packable = false;
    frame.reset({texture,rect:pixels,originalSize:new Size(pixels.width,pixels.height)});
    art.set(key,frame);
  }
}
function loadGlyphs(texture: Texture2D) {
  Array.from(alphabet).forEach((char, i) => {
    const width = glyphWidth(char);
    const frame = new SpriteFrame();
    frame.packable = false;
    frame.reset({ texture, rect: new Rect(i % 8 * 64, Math.floor(i / 8) * 64, width, 61),
      originalSize: new Size(width, 61) });
    art.set('字' + char, frame);
  });
}
// Align by advances, so a change in the amount keeps the units column stable.
function lettering(parent: Node, value: string, x: number, y: number, height: number, width: number, align: 'left'|'right'|'center'='left') {
  const total = Array.from(value).reduce((sum,c) => sum + glyphWidth(c), 0);
  const scale = Math.min(height * (preferences.largeText ? 1.12 : 1) / 52, width / total);
  let left = align === 'right' ? x - total * scale : align === 'center' ? x - total * scale / 2 : x;
  for (const char of value) {
    const advance = glyphWidth(char) * scale;
    sprite(parent,'字' + char,left + advance / 2,y).setScale(scale,scale,1);
    left += advance;
  }
}

function block(p:Node,x:number,y:number,w:number,h:number,c:string) {
  return rect(p,'Pixel detail',x,-y,w,h,c);
}
/** Supersampled 2x serif text so Chinese labels stay razor-sharp at 1080p/2K/Retina. */
function words(p:Node,s:string,x:number,y:number,w:number,size=18,c=cream,center=false,bold=false) {
  const cx = center ? x : x + w / 2;
  const n = text(p, s, cx, -y, w * 2, (size + 10) * 2, size * 2, c, center ? 'center' : 'left');
  n.setScale(0.5, 0.5, 1);
  const l = n.getComponent(Label);
  if (l) { l.fontFamily = SERIF; l.isBold = bold; }
  return n;
}
function shadowWords(p:Node,s:string,x:number,y:number,w:number,size=18,c=cream,center=false,bold=false) {
  words(p, s, x + 1.5, y + 2, w, size, '#12170f', center, bold);
  return words(p, s, x, y, w, size, c, center, bold);
}
function clock(root:Node,fn:(tick:number)=>void,period=.16) {
  const driver=root.addComponent(Component);let tick=0;
  driver.schedule(()=>{if(!preferences.reducedMotion)fn(++tick);},period);
}
function opacity(n:Node,v:number) { (n.getComponent(UIOpacity) || n.addComponent(UIOpacity)).opacity=v; }

function turnClock(parent:Node,x:number,y:number,deadline:string,owner=false) {
  const end = Date.parse(deadline);
  if (!Number.isFinite(end)) return;
  const width=owner?139:98;
  const badge = panel(parent,x,-y,width,27,{name:owner?'Owner clock':'Turn clock',fill:'#192a30',alpha:252,stroke:'#c29c5f',strokeAlpha:220,radius:6});
  const label = words(badge,'',0,-2,width-7,17,cream,true,true).getComponent(Label)!;
  const track = block(badge,0,10,width-16,3,'#51483a');
  const bar = block(track,0,0,width-16,3,mint);
  const update = () => {
    const left = Math.max(0, Math.ceil((end-tableNow())/1000));
    const fraction = Math.min(1,left/60);
    label.string = left ? (owner?'我的回合  ':'')+left+' 秒' : '等待裁定';
    label.color = color(left<=10 ? '#ffb18b' : '#fff0c7');
    bar.setScale(fraction,1,1);
    bar.setPosition(-(width-16)*(1-fraction)/2,0);
  };
  update();
  badge.addComponent(Component).schedule(update,.2);
}

/** Fullscreen-capable native 1280x680 HD-2D tavern stage. */
export class TavernBoard extends PokerBoard {
  private surface!:Node; private hand!:Node; private journal?:TavernJournal;
  private frame!:GameTable; private owner?:string;
  private community!:Node;
  private decision?:Node;
  private bubble?:Node;
  private compact = false;
  private locations=new Map<string,{x:number;y:number;portrait:Node}>();
  private boardW:number; private boardH:number;
  private portraits = new Map<string,Promise<SpriteFrame|null>>();
  constructor(root:Node,w:number,h:number,private events:PokerCallbacks) {
    super(root,w,h,events); this.boardW=w; this.boardH=h;
    root.once(Node.EventType.NODE_DESTROYED,()=>{
      for (const pending of this.portraits.values()) void pending.then(frame=>{
        if (!frame) return;
        const texture = frame.texture as Texture2D;
        const image = texture.image;
        frame.destroy(); texture.destroy(); image?.destroy();
      });
      this.portraits.clear();
    });
  }

  private showPortrait(id:string,portrait:Node) {
    let pending=this.portraits.get(id);
    if (!pending) {
      pending=readPortrait(id).catch(()=>{this.portraits.delete(id);return null;});
      this.portraits.set(id,pending);
    }
    void pending.then(frame=>{
      if (!frame || !isValid(portrait,true)) return;
      portrait.name='Custom portrait';
      portrait.getComponent(Sprite)!.spriteFrame=frame;
    });
  }

  override draw(table:GameTable,mineId?:string) {
    for (const child of this.root.children.slice()) if (child !== this.journal?.root) child.destroy();
    this.locations.clear();this.points.clear();this.cardNodes.length=0;
    this.decision=undefined;
    this.frame=table;this.owner=table.players.some(p=>p.id===mineId)?mineId:undefined;

    this.compact = this.boardW / this.boardH < .93;
    const stageWidth = this.compact ? 610 : STAGE_W;
    const scale = Math.min(this.boardW / stageWidth, this.boardH / (this.compact ? 1180 : STAGE_H));
    const stageHeight = this.compact ? this.boardH / scale : STAGE_H;
    // On a phone, show a shallow view of the room above the felt.
    const headerHeight = this.compact ? 222 : 0;
    const p = this.surface = node(this.root, 'Tavern stage', -640 * scale, stageHeight * scale / 2);
    p.setScale(scale, scale, 1);
    const scenery = node(p,'Firelight');
    if (this.compact) {
      const apronTop=headerHeight+623;
      fitting(scenery,'apronDetail',640,(stageHeight+apronTop)/2,this.boardW/scale,stageHeight-apronTop);
      fitting(scenery,'rearWall',640,headerHeight/2,stageWidth,headerHeight);
      fitting(scenery,'phoneBooth',640,headerHeight+220,stageWidth,442);
    } else {
      fitting(scenery,'stage',640,stageHeight/2,STAGE_W,STAGE_H);
    }
    const lights = node(scenery,'Light sources');
    if (this.compact) {
      const roomScale = stageWidth / STAGE_W;
      lights.setPosition(640*(1-roomScale),(169-88)*roomScale-headerHeight+114);
      lights.setScale(roomScale,roomScale,1);
    }
    const hearth = sprite(lights,'hearth',1140,94);
    hearth.setScale(.7,.56,1);
    opacity(hearth,82);
    if (this.compact) {
      fitting(p,'phoneTable',640,headerHeight+541,610,254*.83);
    }

    const seats = node(p, 'L4_Seats');
    const heads: {portrait:Node;name:string;x:number;active:boolean;phase:number}[] = [];
    table.players.forEach((player, i) => {
      const x = this.compact ? 460 + (i % 3) * 180 : 244 + i * 154;
      const row = this.compact ? headerHeight + Math.floor(i / 3) * 202 : 0;
      const seat = node(seats, 'Seat artwork', x, -row);
      const active = player.id === table.actorId && table.stage !== 'completed';
      this.points.set(player.id, { x: (x - STAGE_W / 2) * scale, y: (stageHeight / 2 - row - 90) * scale });
      const hit = node(seats, 'Seat ' + player.id, x, -row-115, 146, 210);
      clickable(hit, () => this.events.player(player));

      const name = bodies[i % bodies.length];
      sprite(seat, 'brass', 0, 77).setScale(.86,.86,1);
      const portrait = sprite(seat, name, 0, 77);
      portrait.setScale(.72,.72,1);
      this.showPortrait(player.id,portrait);
      this.locations.set(player.id,{x,y:row,portrait});
      heads.push({ portrait,name,x:0,active,phase:i*5 });
      if (player.id === this.owner && !active) sprite(seat, 'me', 0, 77).setScale(.86,.86,1);
      if (active) {
        const ring = sprite(seat, 'active', 0, 77);
        ring.setScale(.86,.86,1);
        if (!preferences.reducedMotion) clock(ring,t => opacity(ring,220 + Math.round(30*Math.sin(t/3))));
      }
      if (player.folded) opacity(portrait,155);
      if (active && table.turnDeadline) turnClock(seat,0,111,table.turnDeadline);
      fitting(seat,'nameplate',0,180,147,58);
      const nameColor = player.folded ? '#c1b6a5' : player.id === mineId ? gold : cream;
      words(seat,clipped(player.name,117,19),0,168,120,19,nameColor,true,true);
      sprite(seat,'chip',-36,192).setScale(.58,.58,1);
      words(seat,amountFormat.format(player.stack ?? 0),-20,192,85,18,player.folded?'#c7bda9':cream);
      if (player.folded) {
        shadowWords(seat,'弃牌',0,137,110,17,'#ded5be',true);
      } else if (player.bet && table.stage !== 'completed') {
        const raised = /加注/.test(player.action);
        const amount = amountFormat.format(player.bet);
        const badge = rect(seat,'Round commitment',0,-136,136,25,'#2a2025',undefined,236);
        if (raised) lettering(badge,'加注至',-60,0,17,62);
        else words(badge,'本轮',-58,0,54,17,cream);
        lettering(badge,amount,61,0,19,raised?57:66,'right');
      }
    });

    const board = this.community = node(p, 'L5_Table', 0, this.compact ? -headerHeight-213 : 0);
    for (let i = 0; i < 5; i++) {
      const v = table.board[i];
      const n = sprite(board, v === undefined ? 'slot' : 'face' + v, cardX(i), cardY);
      n.setScale(cardScale, cardScale, 1);
      this.cardNodes.push(v === undefined ? null : n);
    }
    const potY = this.compact ? 388 : 403;
    sprite(board,'chip',518,potY).setScale(.9,.9,1);
    words(board,'底池',547,potY,76,30,'#f4d79f',false,true);
    words(board,amountFormat.format(table.pot),644,potY,170,37,'#ffe2a3',false,true);
    for (let i=table.feed.length-1;i>=0;i--) {
      const action=table.feed[i];
      if (action.type!=='action' || !action.actorId) continue;
      const who=table.players.find(player=>player.id===action.actorId);
      if (!who) continue;
      const x=this.compact?640:1061, y=this.compact?93:322;
      const plate=this.decision=node(p,'Confirmed action',x,-y);
      fitting(plate,'nameplate',0,0,this.compact?330:248,96);
      const caption=(action.timedOut?'超时托管':'最近行动')+' · '+clipped(who.name,93,16);
      words(plate,caption,0,-16,212,16,'#e2c59a',true);
      words(plate,action.text,0,12,210,action.text.length>9?22:30,'#ffe3a5',true,true);
      break;
    }
    this.potChips = {x:(518-640)*scale,y:(stageHeight/2-potY-(this.compact?headerHeight+213:0))*scale};
    if (!preferences.reducedMotion) {
      clock(scenery, t => {
        opacity(hearth,76+Math.round(15*Math.sin(t*2.1)));
        for (const h of heads) {
          if (h.portrait.name !== 'Custom portrait') h.portrait.getComponent(Sprite)!.spriteFrame = art.get(h.name + ((t + h.phase) % 33 === 0 ? 'blink' : ''))!;
          if (h.active) h.portrait.setPosition(h.x, -77 + Math.round(1.5 * Math.sin(t / 3)));
        }
      });
    }

    if (!this.journal || !isValid(this.journal.root,true)) this.journal = undefined;
    const journalWidth = this.compact ? 458 : 332;
    const journal = this.journal ??= new TavernJournal(this.root,journalWidth,(parent,x)=>{
      fitting(parent,'ledger',-18,65,journalWidth+108,209);
      words(parent,'桌边记录',x,0,121,22,'#f9d89b',false,true);
    });
    const centerX = this.compact ? 657 : 245;
    const topY = this.compact ? headerHeight+665 : 489;
    journal.root.setScale(scale,scale,1);
    journal.root.setPosition((centerX-640)*scale,(stageHeight/2-topY)*scale);
    journal.root.setSiblingIndex(this.root.children.length-1);
    this.hand = node(p,'L9_Private',this.compact?351:475,this.compact?-headerHeight-900:-560);
    this.updateFeed(table,preferences.shouts);
    this.drawPrivate(null);
  }

  override updateFeed(table:GameTable,show:boolean) {
    this.journal?.update(table,show);
  }
  showSpeech(actor:string,value:string) {
    const seat=this.locations.get(actor);
    if (!seat || !isValid(this.surface,true)) return;
    if (isValid(this.bubble,true)) this.bubble!.destroy();
    const who=this.frame.players.find(player=>player.id===actor)?.name ?? '';
    const w=this.compact?400:228;
    const x=this.compact?640:Math.min(1155,Math.max(125,seat.x+(seat.x<640?-98:98)));
    const y=this.compact?178:23;
    const tip=seat.x<x?-1:1;
    const bubble=node(this.surface,'Seat speech',x,-y);
    this.bubble=bubble;
    const tail=rect(bubble,'Speech pointer',tip*(w/2-30),-16,17,17,'#f7e4bb');
    tail.angle=45;
    panel(bubble,0,0,w,38,{fill:'#f7e4bb',alpha:255,stroke:'#946334',strokeAlpha:255,radius:14});
    const line=this.compact?who+' · '+value:value;
    words(bubble,clipped(line,w-25,19),0,0,w-22,19,'#352320',true,true);
    bubble.addComponent(Component).scheduleOnce(()=>{if(isValid(bubble,true)) bubble.destroy();},4.5);
  }
  override drawPrivate(v:SeatView|null,error='') {
    if (!this.hand?.isValid) return;
    clear(this.hand);
    const memberIndex=this.frame.players.findIndex(player=>player.id===this.owner);
    const member=this.frame.players[memberIndex];
    if (!member) {
      const x=this.compact?290:366;
      fitting(this.hand,'nameplate',x,0,230,64);
      words(this.hand,'观战席',x,0,180,23,'#f5d598',true,true);
      return;
    }
    const ok = v && v.agentId === this.owner && v.sessionId === this.frame.sessionId && v.revision === this.frame.revision;
    const small=this.compact;
    const medalX=small?40:62, nameX=small?123:162, nameW=small?135:178;
    fitting(this.hand,'nameplate',nameX,0,nameW,78);
    fitting(this.hand,'medal',medalX,0,small?82:116,small?88:122);
    const dia=small?57:80;
    const mount=node(this.hand,'Owner portrait',medalX,-1,dia,dia);
    mount.addComponent(Mask).type=Mask.Type.GRAPHICS_ELLIPSE;
    const photo=fitting(mount,bodies[memberIndex%bodies.length],0,0,dia,dia);
    this.showPortrait(member.id,photo);
    const nametag='我 · '+clipped(member.name,nameW-64,19);
    words(this.hand,nametag,nameX+6,-15,nameW-22,20,'#ffe3af',true,true);
    sprite(this.hand,'chip',nameX-25,15).setScale(.54,.54,1);
    words(this.hand,amountFormat.format(member.stack??0),nameX-10,15,nameW/2+12,18,cream);
    clickable(node(this.hand,'My seat',medalX,0,small?84:114,small?88:122),()=>this.events.player(member));
    if (this.frame.actorId===member.id && this.frame.turnDeadline) {
      turnClock(this.hand,nameX,50,this.frame.turnDeadline,true);
    } else if (ok && v.isYourTurn) {
      panel(this.hand,nameX,-47,85,23,{fill:'#234d51',alpha:255,stroke:'#ba995e',strokeAlpha:255,radius:7});
      words(this.hand,'轮到我',nameX,47,78,15,'#fff0c8',true,true);
    }
    for (let i = 0; i < 2; i++) {
      const value = ok ? v.hole?.[i] : undefined;
      const x=small?260+65*i:331+75*i;
      const card=sprite(this.hand,value===undefined?'back':'face'+value,x,i===0?1:-2);
      const scale=small?1.07:1.36;
      card.setScale(scale,scale,1);
      card.angle=i===0?6:-5;
    }
    const readoutX=small?480:643;
    fitting(this.hand,'nameplate',readoutX,0,small?209:274,small?106:124);
    if (ok && v.isYourTurn && v.allowedActions.length) {
      const call=Math.min(member.stack??0,v.toCall??0);
      const names:Record<string,string>={fold:'弃牌',check:'过牌',call:'跟注 '+amountFormat.format(call),
        raise:v.minRaiseTo===undefined?'加注':'加至 '+amountFormat.format(v.minRaiseTo)+' 起',all_in:'全下'};
      const options=['check','call','fold','raise','all_in'].filter(key=>v.allowedActions.includes(key)).map(key=>names[key]);
      const width=small?181:238;
      words(this.hand,'本手可选',readoutX,-28,width,17,'#e6c592',true,true);
      words(this.hand,options.slice(0,2).join('  ·  '),readoutX,-2,width,small?20:23,'#fff0c9',true,true);
      words(this.hand,options.slice(2).join('  ·  '),readoutX,24,width,small?17:20,'#fff0c9',true,true);
    } else {
      const status=!ok?(error?'手牌暂不可用':'读取手牌中'):this.frame.stage==='completed'?'本局已结束':member.folded?'已弃牌':'等待行动';
      words(this.hand,status,readoutX,0,small?144:200,20,'#e3d3b6',true);
    }
  }

  animate(events:TableEffect[]) {
    if (preferences.reducedMotion) return;
    if (this.decision) {
      this.decision.setScale(.93,.93,1);
      tween(this.decision).to(.2,{scale:new Vec3(1,1,1)},{easing:'quadOut'}).start();
    }
    for (const e of events) {
      if (e.type === 'deal') {
        const dest = this.cardNodes[e.index]; if (!dest) continue;
        dest.active = false;
        const x = cardX(e.index);
        const card = sprite(this.community, 'back', x - 24, cardY - 28);
        card.setScale(cardScale, cardScale, 1);
        const drv = card.addComponent(Component); let t = 0;
        drv.schedule(() => {
          t++;
          card.setPosition(x - 24 + Math.min(24, t * 6), -(cardY - 28 + Math.min(28, t * 7)));
          if (t === 4) { opacity(card, 0); dest.active = true; block(dest, 0, 0, 68, 90, '#ffeec3'); }
          if (t === 5) { dest.removeAllChildren(); card.destroy(); }
        }, .045, 4);
      } else if (e.type === 'chips') {
        const seat = this.locations.get(e.actorId);
        if (!seat) continue;
        const chip = sprite(this.surface,'chip',seat.x-36,seat.y+196);
        const to = new Vec3(seat.x+38,-(seat.y+136),0);
        tween(seat.portrait).to(.09,{angle:-5}).to(.19,{angle:0},{easing:'sineOut'}).start();
        tween(chip).to(.32,{position:to},{easing:'sineInOut'})
          .to(.10,{scale:new Vec3(.5,.5,1)}).call(()=>chip.destroy()).start();
      }
    }
  }
}
