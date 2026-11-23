import { Component, gfx, Label, Node, resources, Sprite, SpriteFrame, Texture2D, UIOpacity } from 'cc';
import { preferences } from '../../core/App';
import type { GameTable } from '../../net/PublicTable';
import type { SeatView } from '../../net/SeatView';
import type { TableEffect } from '../../animation/FrameDiff';
import { clear, node, rect } from '../Kit';
import { PokerBoard, type PokerCallbacks } from './PokerBoard';
import { clickable, text } from './PokerKit';
import { clipped } from './PokerLayout';

const art = new Map<string, SpriteFrame>();
let loading: Promise<void> | undefined;
const smoothKeys = new Set(['lamp', 'hearth', 'candle', 'active', 'me', 'brass']);
export function loadTavern() {
  const keys=['stage','lamp','hearth','candle','brass','active','me','slot','chip','back',
    ...bodies,...bodies.map(k=>k+'blink'),...Array.from({length:52},(_,i)=>'face'+i),
    ...Array.from({length:4},(_,i)=>'fire'+i),...Array.from({length:3},(_,i)=>'wick'+i)];
  return loading ??= Promise.all(keys.map(key=>new Promise<void>((resolve,reject)=>
    resources.load('tavern/'+key+'/texture', Texture2D, (error,texture)=>{
      if(error){reject(error);return;}
      const flt = smoothKeys.has(key) ? Texture2D.Filter.LINEAR : Texture2D.Filter.NEAREST;
      texture.setFilters(flt, flt);
      const frame=new SpriteFrame();frame.packable=false;frame.texture=texture;art.set(key,frame);resolve();
    })))).then(()=>{}).catch(error=>{art.clear();loading=undefined;console.warn('Tavern artwork unavailable',error);});
}
export const tavernReady = () => art.has('stage');

const STAGE_W = 1280, STAGE_H = 680;
const cream='#f3ecdf',gold='#f2c46b',mint='#98f0c8',coral='#ea8d6a',muted='#b8b09a';
const SERIF='SimSun, "Songti SC", Georgia, serif';
const cardX = (index:number) => 640 + (index - 2) * 114;
const cardY = 300, cardScale = 1.33;
const bodies=['ghost','cat','robot','spirit','bird','mushroom'];

function sprite(parent:Node,key:string,x:number,y:number) {
  const f=art.get(key)!;
  const n=node(parent,key,x,-y,f.rect.width,f.rect.height);
  const s=n.addComponent(Sprite);s.sizeMode=Sprite.SizeMode.CUSTOM;s.spriteFrame=f;return n;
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

/** Fullscreen-capable native 1280x680 HD-2D tavern stage. */
export class TavernBoard extends PokerBoard {
  private surface!:Node; private hand!:Node; private subtitle!:Node; private subtitleKey = '';
  private frame!:GameTable; private owner?:string; private potNumber!:Node;
  private locations=new Map<string,number>();
  private boardW:number; private boardH:number;
  constructor(root:Node,w:number,h:number,private events:PokerCallbacks){super(root,w,h,events);this.boardW=w;this.boardH=h;}

  override draw(table:GameTable,mineId?:string) {
    clear(this.root);this.locations.clear();this.points.clear();this.cardNodes.length=0;
    this.frame=table;this.owner=table.players.some(p=>p.id===mineId)?mineId:undefined;

    // True fullscreen occupancy: scale UP without a 1.0 cap so it fills 1080p / 2K / 4K monitors edge-to-edge.
    const sx = this.boardW / STAGE_W;
    const sy = this.boardH / STAGE_H;
    const scale = Math.min(sx, sy);

    // Full-bleed tavern background layer fills 100% of viewport width & height (clamped mild stretch on normal screens).
    const bgNode = node(this.root, 'Tavern full-bleed stage', 0, 0);
    const stretchX = Math.min(1.16, Math.max(1, sx / scale));
    const stretchY = Math.min(1.16, Math.max(1, sy / scale));
    const st = sprite(bgNode, 'stage', 0, 0);
    st.setPosition(0, 0);
    st.setScale(scale * stretchX, scale * stretchY, 1);

    // Uniformly scaled interactive stage (keeps portraits, rings, cards, chips, and text 100% undistorted).
    const p = this.surface = node(this.root, 'Tavern logical origin', -(STAGE_W / 2) * scale, (STAGE_H / 2) * scale);
    p.setScale(scale, scale, 1);

    const fire = sprite(p, 'fire0', 1160, 344);
    const wick = sprite(p, 'wick0', 134, 404);

    const seats = node(p, 'L4_Seats');
    const heads: {portrait:Node;name:string;x:number;active:boolean;phase:number}[] = [];
    table.players.forEach((player, i) => {
      const x = 244 + i * 154;
      const active = player.id === table.actorId && table.stage !== 'completed';
      this.locations.set(player.id, x);
      this.points.set(player.id, { x: (x - STAGE_W / 2) * scale, y: (STAGE_H / 2 - 90) * scale });
      const hit = node(seats, 'Seat ' + player.id, x, -130, 146, 224);
      clickable(hit, () => this.events.player(player));

      sprite(seats, 'brass', x, 90);
      const name = bodies[i % bodies.length];
      const portrait = sprite(seats, name, x, 90);
      heads.push({ portrait, name, x, active, phase: Math.floor(Math.random() * 30) });
      if (player.id === this.owner && !active) sprite(seats, 'me', x, 90);
      if (active) {
        const ring = sprite(seats, 'active', x, 90);
        if (!preferences.reducedMotion) clock(ring, t => opacity(ring, 205 + [0, 16, 32, 48, 32, 16][t % 6]));
      }
      if (player.folded) opacity(portrait, 112);
      const nameColor = player.folded ? '#858475' : player.id === mineId ? gold : cream;
      shadowWords(seats, clipped(player.name, 144, 22), x, 176, 146, 22, nameColor, true, true);
      sprite(seats, 'chip', x - 28, 205).setScale(.78, .78, 1);
      shadowWords(seats, String(player.stack ?? 0), x - 9, 205, 82, 20, player.folded ? '#aaa998' : cream);
      if (player.bet && !player.folded && table.stage !== 'completed') {
        const raised = /加注/.test(player.action);
        const badge = rect(seats, 'Committed chips', x + 49, -138, 54, 25,
          raised ? '#603324' : '#35372b', raised ? '#efbd73' : '#827659');
        words(badge, '+' + player.bet, 0, 0, 52, 16, raised ? '#ffda98' : cream, true, true);
      }
    });

    const board = node(p, 'L5_Table');
    for (let i = 0; i < 5; i++) {
      const v = table.board[i];
      const n = sprite(board, v === undefined ? 'slot' : 'face' + v, cardX(i), cardY);
      n.setScale(cardScale, cardScale, 1);
      this.cardNodes.push(v === undefined ? null : n);
    }
    for (const [x, y] of [[559, 399], [559, 390], [589, 398], [589, 389], [589, 380], [574, 407]]) {
      sprite(board, 'chip', x, y).setScale(1.25, 1.25, 1);
    }
    this.potNumber = node(board, 'Pot value', 624, -396);
    words(this.potNumber, String(table.pot), 1, 1, 215, 52, '#21180f', false, true);
    words(this.potNumber, String(table.pot), 0, 0, 215, 52, '#ffdc91', false, true);
    this.potChips = { x: (574 - STAGE_W / 2) * scale, y: (STAGE_H / 2 - 396) * scale };

    const light = node(p, 'L7_Lighting');
    const glow = (key:string, x:number, y:number) => {
      const n = sprite(light, key, x, y);
      n.getComponent(Sprite)!.getMaterialInstance(0)?.overridePipelineStates({
        blendState: { targets: [{ blend: true, blendSrc: gfx.BlendFactor.SRC_ALPHA, blendDst: gfx.BlendFactor.ONE }] },
      });
      return n;
    };
    const lamp = glow('lamp', 640, 206), hearth = glow('hearth', 1126, 354);
    glow('candle', 130, 388);
    if (!preferences.reducedMotion) {
      const dust = Array.from({ length: 8 }, () => { const n = block(light, 0, 0, 2, 2, gold); opacity(n, 80); return n; });
      clock(light, t => {
        const f = t % 4;
        fire.getComponent(Sprite)!.spriteFrame = art.get('fire' + f)!;
        wick.getComponent(Sprite)!.spriteFrame = art.get('wick' + Math.floor(t / 3) % 3)!;
        opacity(hearth, [205, 224, 246, 218][f]);
        opacity(lamp, 210 + Math.round(20 * Math.sin(t / 13)));
        dust.forEach((n, i) => n.setPosition(
          2 * ((i < 4 ? 270 : 533) + (i * 29) % 83),
          -2 * ((i < 4 ? 54 : 156) + (99 + i * 13 - Math.floor(t / 4) % 35) % 37),
        ));
        for (const h of heads) {
          h.portrait.getComponent(Sprite)!.spriteFrame = art.get(h.name + ((t + h.phase) % 33 === 0 ? 'blink' : ''))!;
          if (h.active) h.portrait.setPosition(h.x, -90 + (t % 12 < 5 ? 3 : 0));
        }
      });
    }

    this.subtitle = node(p, 'Stage subtitle');
    this.subtitleKey = '';
    this.hand = node(p, 'L9_Private');
    this.updateFeed(table, preferences.shouts);
    this.drawPrivate(null);
  }

  override updateFeed(table:GameTable,show:boolean) {
    if (!this.subtitle?.isValid) return;
    const last = show ? table.feed.slice().reverse().find(e => ['shout', 'reply', 'speech'].includes(e.type)) : undefined;
    const age = last ? Math.max(0, Date.now() - Date.parse(last.at)) : Infinity;
    const key = last && age < 5200 ? String(last.cursor) : '';
    if (this.subtitleKey === key) return;
    this.subtitleKey = key;
    clear(this.subtitle);
    if (!key || !last) return;
    const line = node(this.subtitle, 'Spoken line');
    const speaker = table.players.find(p => p.id === last.actorId);
    if (speaker) shadowWords(line, speaker.name, 125, 523, 440, 16, gold);
    const caption = shadowWords(line, clipped(last.text, 530, 29), 125, 563, 540, 29, cream);
    clickable(caption, this.events.shouts);
    const fade = line.addComponent(UIOpacity);
    const timer = line.addComponent(Component);
    const expires = Date.now() + 5200 - age;
    timer.schedule(() => {
      const left = expires - Date.now();
      if (left <= 0) { line.destroy(); return; }
      if (!preferences.reducedMotion) fade.opacity = Math.min(255, Math.round(255 * left / 700));
    }, .05);
  }

  override drawPrivate(v:SeatView|null,error='') {
    if (!this.hand?.isValid) return;
    clear(this.hand);
    if (!this.owner) return;
    const ok = v && v.agentId === this.owner && v.sessionId === this.frame.sessionId && v.revision === this.frame.revision;
    for (let i = 0; i < 2; i++) {
      const value = ok ? v.hole?.[i] : undefined;
      const x = 738 + 105 * i;
      if (ok && v.isYourTurn) {
        const glow = sprite(this.hand, 'candle', x, 558);
        glow.setScale(.82, 1.02, 1);
        opacity(glow, 114);
        if (!preferences.reducedMotion) clock(glow, t => opacity(glow, 114 + Math.round(22 * Math.sin(t / 4))));
      }
      sprite(this.hand, value === undefined ? 'back' : 'face' + value, x, 558).setScale(1.30, 1.30, 1);
    }
    const lock = node(this.hand, 'Private lock', 881, -502);
    block(lock, 0, -4, 8, 8, gold);
    block(lock, 0, -3, 4, 5, '#4f412a');
    block(lock, 0, 2, 12, 8, gold);
    block(lock, 0, 2, 2, 4, '#4f412a');
    if (ok && v.isYourTurn && (v.toCall ?? 0) > 0) {
      shadowWords(this.hand, '跟注 ' + v.toCall, 925, 558, 250, 33, gold, false, true);
    } else if (!ok && error) {
      words(this.hand, '手牌暂不可用', 925, 558, 250, 20, cream);
    }
  }

  animate(events:TableEffect[]) {
    if (preferences.reducedMotion) return;
    for (const e of events) {
      if (e.type === 'deal') {
        const dest = this.cardNodes[e.index]; if (!dest) continue;
        dest.active = false;
        const x = cardX(e.index);
        const card = sprite(this.surface, 'back', x - 24, cardY - 28);
        card.setScale(cardScale, cardScale, 1);
        const drv = card.addComponent(Component); let t = 0;
        drv.schedule(() => {
          t++;
          card.setPosition(x - 24 + Math.min(24, t * 6), -(cardY - 28 + Math.min(28, t * 7)));
          if (t === 4) { opacity(card, 0); dest.active = true; block(dest, 0, 0, 68, 90, '#ffeec3'); }
          if (t === 5) { dest.removeAllChildren(); card.destroy(); }
        }, .045, 4);
      } else if (e.type === 'chips') {
        const x = this.locations.get(e.actorId); if (x === undefined) continue;
        const chip = sprite(this.surface, 'chip', x, 210); let t = 0;
        chip.addComponent(Component).schedule(() => {
          const f = ++t / 8;
          chip.setPosition(Math.round(x + (574 - x) * f), -Math.round(210 + 186 * f - 24 * Math.sin(Math.PI * f)));
          if (t === 8) {
            chip.destroy();
            const y = this.potNumber.position.y;
            this.potNumber.setPosition(this.potNumber.position.x, y + 4);
            this.potNumber.addComponent(Component).scheduleOnce(() => this.potNumber.isValid && this.potNumber.setPosition(this.potNumber.position.x, y), .12);
          }
        }, .04, 7);
      }
    }
  }
}
