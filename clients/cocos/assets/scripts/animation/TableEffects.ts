import { Node, tween, Vec3, UIOpacity } from 'cc';
import { TableEffect } from './FrameDiff';
import { TableBoard } from '../ui/TableBoards';
import { preferences } from '../core/App';
import { rect, label, clear, palette } from '../ui/Kit';
import { card, chips } from '../ui/PixelArt';
import { stages } from '../core/Catalog';
export class TableEffects {
  constructor(private root: Node) {}
  reset() { clear(this.root); }
  play(effects: TableEffect[], board: TableBoard) {
    this.reset(); if (preferences.reducedMotion) return;
    effects.forEach((effect, i) => {
      if (effect.type === 'deal') {
        const point = board.cards[effect.index]; if (!point) return;
        const destination = board.cardNodes[effect.index]; if (destination) destination.active = false;
        const n = card(this.root, effect.card, -board.width * .2, 80, board.width < 800 ? 42 : 64, board.width < 800 ? 61 : 90);
        n.angle = -12;
        tween(n).delay(i * .07).to(.38, { position: new Vec3(point.x, point.y, 0), angle: 0 }, { easing: 'quadOut' }).call(() => { if (destination?.isValid) destination.active = true; n.destroy(); }).start();
      } else if (effect.type === 'chips') {
        const point = board.points.get(effect.actorId); if (!point) return;
        const n = chips(this.root, point.x, point.y, effect.amount);
        tween(n).to(.45, { position: new Vec3(0, -70, 0), scale: new Vec3(.7, .7, 1) }, { easing: 'quadIn' }).call(() => n.destroy()).start();
      } else if (effect.type === 'stage') {
        const n = rect(this.root, 'Phase banner', 0, 0, Math.min(450, board.width - 90), 92, '#182b2c', palette.gold);
        label(n, stages[effect.stage] || effect.stage, 0, 0, 35, board.width - 110, palette.gold);
        const opacity = n.addComponent(UIOpacity); opacity.opacity = 0;
        tween(opacity).to(.12, { opacity: 245 }).delay(.18).to(.23, { opacity: 0 }).call(() => n.destroy()).start();
      } else if (effect.type === 'death' || effect.type === 'reveal') {
        const point = board.points.get(effect.actorId); if (!point) return;
        const n = rect(this.root, 'Seat feedback', point.x, point.y, 138, 144, effect.type === 'death' ? '#322d38' : palette.gold, undefined, 90);
        const opacity = n.addComponent(UIOpacity);
        tween(opacity).to(.6, { opacity: 0 }).call(() => n.destroy()).start();
      } else if (effect.type === 'winner') {
        for (let j = 0; j < 18; j++) {
          const n = rect(this.root, 'Winning spark', (j - 9) * 18, 40, 5, 5, palette.gold);
          tween(n).to(.75, { position: new Vec3((j - 9) * 38, 120 - Math.abs(j - 9) * 33, 0), scale: new Vec3(0, 0, 1) }).call(() => n.destroy()).start();
        }
      }
    });
  }
}
