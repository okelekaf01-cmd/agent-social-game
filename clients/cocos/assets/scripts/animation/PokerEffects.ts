import { Node, Tween, tween, UIOpacity, Vec3 } from 'cc';
import { preferences } from '../core/App';
import type { TableEffect } from './FrameDiff';
import { clear } from '../ui/Kit';
import type { TableBoard } from '../ui/TableBoards';
import { PokerBoard } from '../ui/poker/PokerBoard';
import { chipStack, palette, panel, playingCard, text } from '../ui/poker/PokerKit';

/** Effects are short feedback on public events, never simulated hidden intentions. */
export class PokerEffects {
  private hidden: Node[] = [];
  constructor(private root: Node) {}
  reset() {
    for (const n of this.hidden) if (n.isValid) n.active = true;
    this.hidden = [];
    for (const n of this.root.children) {
      Tween.stopAllByTarget(n);
      const opacity = n.getComponent(UIOpacity); if (opacity) Tween.stopAllByTarget(opacity);
    }
    clear(this.root);
  }
  play(effects: TableEffect[], board: TableBoard) {
    this.reset(); if (preferences.reducedMotion || !(board instanceof PokerBoard)) return;
    let deals = 0;
    for (const effect of effects) {
      if (effect.type === 'deal') {
        const b = board.layout.cards[effect.index], destination = board.cardNodes[effect.index];
        if (!b || !destination?.isValid) continue;
        destination.active = false; this.hidden.push(destination);
        const card = playingCard(this.root, effect.card, b.x, b.y + 14, b.w, b.h);
        const opacity = card.addComponent(UIOpacity); opacity.opacity = 0;
        card.setScale(.96, .96, 1);
        const delay = deals++ * .06;
        tween(opacity).delay(delay).to(.2, { opacity: 255 }).start();
        tween(card).delay(delay).to(.26, { position: new Vec3(b.x, b.y, 0), scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).call(() => {
          if (destination.isValid) destination.active = true; this.hidden = this.hidden.filter(n => n !== destination); card.destroy();
        }).start();
      } else if (effect.type === 'chips') {
        const from = board.points.get(effect.actorId); if (!from) continue;
        const to = board.potChips;
        const n = chipStack(this.root, from.x, from.y + 6, 26);
        const caption = panel(n, 0, 24, 96, 30, { fill: '#162f27', alpha: 255, stroke: palette.mint, strokeAlpha: 175, radius: 9 });
        text(caption, `投入 ${effect.amount}`, 0, 0, 92, 28, 15, palette.cream, 'center');
        const opacity = n.addComponent(UIOpacity);
        tween(n).delay(.12).to(.34, { position: new Vec3(to.x, to.y, 0), scale: new Vec3(.86, .86, 1) }, { easing: 'quadInOut' }).start();
        tween(opacity).delay(.46).to(.14, { opacity: 0 }).call(() => n.destroy()).start();
      } else if (effect.type === 'winner') {
        const to = board.layout.pot;
        const n = panel(this.root, to.x, to.y, Math.min(board.layout.center.w - 10, 290), 54,
          { fill: palette.mint, alpha: 20, radius: 22, stroke: palette.mint, strokeAlpha: 95 });
        const opacity = n.addComponent(UIOpacity);
        tween(opacity).to(.6, { opacity: 0 }).call(() => n.destroy()).start();
      }
    }
  }
}
