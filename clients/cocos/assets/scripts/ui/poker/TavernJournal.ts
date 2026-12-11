import { EventTouch, Label, Mask, Node, ScrollView, UITransform, Vec2, Vec3 } from 'cc';
import type { GameTable } from '../../net/PublicTable';
import { stages } from '../../core/Catalog';
import { node, rect } from '../Kit';
import { text } from './PokerKit';

type JournalRow = { value: string; spoken: boolean };

export class TavernJournal {
  readonly root: Node;
  private readonly heading: Label;
  private readonly scroll: ScrollView;
  private readonly content: Node;
  private readonly handle: Node;
  private readonly height = 123;
  private previous: JournalRow[] = [];

  constructor(parent: Node, private width: number, title:(parent:Node,left:number)=>void) {
    this.root = node(parent,'Table journal');
    const left = -width/2;
    title(this.root,left);
    this.heading = text(this.root,'',66,0,width-150,30,17,'#b4c5b8','right').getComponent(Label)!;
    rect(this.root,'Brass rule',0,-20,width,1,'#887650');
    const viewport = node(this.root,'Journal viewport',-10,-27-this.height/2,width-20,this.height);
    viewport.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    this.scroll = viewport.addComponent(ScrollView);
    this.scroll.horizontal = false;
    this.scroll.vertical = true;
    this.scroll.elastic = false;
    this.content = node(viewport,'Journal rows',0,this.height/2,width-20,this.height);
    this.content.getComponent(UITransform)!.setAnchorPoint(.5,1);
    this.scroll.content = this.content;

    const track = node(this.root,'Journal scrollbar',width/2-7,viewport.position.y,28,this.height);
    rect(track,'Groove',0,0,5,this.height,'#574e37');
    this.handle = rect(track,'Brass thumb',0,0,6,1,'#d2b782');
    this.content.on(Node.EventType.TRANSFORM_CHANGED,()=>this.paintHandle());
    let grip = 0;
    const seek = (event: EventTouch, start: boolean) => {
      const pointer = event.getUILocation();
      const y = track.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(pointer.x,pointer.y,0)).y;
      const length = this.handle.scale.y;
      const travel = this.height-length;
      if (travel <= 0) return;
      if (start) {
        this.scroll.stopAutoScroll();
        const delta = y-this.handle.position.y;
        grip = Math.abs(delta) < length/2 ? delta : 0;
      }
      const ratio = Math.max(0,Math.min(1,.5-(y-grip)/travel));
      this.scroll.scrollToOffset(new Vec2(0,ratio*this.scroll.getMaxScrollOffset().y));
      this.paintHandle();
    };
    track.on(Node.EventType.TOUCH_START,(event:EventTouch)=>seek(event,true));
    track.on(Node.EventType.TOUCH_MOVE,(event:EventTouch)=>seek(event,false));
    this.paintHandle();
  }

  private paintHandle() {
    const max = this.scroll.getMaxScrollOffset().y;
    const length = Math.max(21,this.height*this.height/(this.height+max));
    const ratio = max > 0 ? Math.max(0,Math.min(1,this.scroll.getScrollOffset().y/max)) : 0;
    this.handle.setScale(1,length,1);
    this.handle.setPosition(0,(.5-ratio)*(this.height-length));
  }

  update(table: GameTable, showSpeech: boolean) {
    const actor = table.players.find(p=>p.id===table.actorId);
    this.heading.string = [stages[table.stage] ?? table.stage, actor && '轮到 '+actor.name].filter(Boolean).join('  ·  ');
    const rows: JournalRow[] = [];
    for (const item of table.feed) {
      const spoken = item.type==='shout' || item.type==='reply' || item.type==='speech';
      if (spoken && !showSpeech) continue;
      const who = table.players.find(p=>p.id===item.actorId)?.name;
      const prefix = who ? who + (spoken ? '　' : ' · ') : '';
      rows.push({value:prefix+(item.timedOut?'超时托管 · ':'')+item.text,spoken});
    }
    if (!rows.length) rows.push({value:'等待桌上第一条公开记录…',spoken:false});
    const appended = rows.length>=this.previous.length && this.previous.every((r,i)=>
      rows[i].value===r.value && rows[i].spoken===r.spoken);
    if (appended && rows.length===this.previous.length) return;
    const offset = this.scroll.getScrollOffset().y;
    const follow = !appended || this.scroll.getMaxScrollOffset().y-offset < 4;
    let height = appended ? this.content.children.reduce((sum,n)=>sum+n.getComponent(UITransform)!.height+6,0) : 0;
    if (!appended) { for (const row of this.content.children.slice()) { row.removeFromParent(); row.destroy(); } }
    const labelWidth = this.width-32;
    for (const row of rows.slice(appended?this.previous.length:0)) {
      const n = text(this.content,row.value,0,0,labelWidth,1,19,row.spoken?'#fff2d9':'#bdc7b8');
      const l = n.getComponent(Label)!;
      l.overflow = Label.Overflow.RESIZE_HEIGHT;
      l.updateRenderData(true);
      const h = n.getComponent(UITransform)!.height;
      n.setPosition(0,-height-h/2);
      height += h+6;
    }
    this.previous = rows;
    this.content.getComponent(UITransform)!.height = Math.max(this.height,height);
    this.scroll.scrollToOffset(new Vec2(0,follow?this.scroll.getMaxScrollOffset().y:offset));
    this.paintHandle();
  }
}
