import { loadGameArt } from '../GameArt';
import { Node, resources, Texture2D, SpriteFrame, Sprite, Rect, Mask, Graphics } from 'cc';
import { node, color, label } from '../Kit';

const frames: SpriteFrame[] = [];
let felt: SpriteFrame | null = null;
let pending: Promise<void> | null = null;
const texture = (path: string) => new Promise<Texture2D>((resolve, reject) => resources.load(path + '/texture', Texture2D, (error, value) => error ? reject(error) : resolve(value)));
export function loadPokerAssets(): Promise<void> {
  if (!pending) pending = Promise.all([texture('poker/felt'), texture('poker/avatars'),loadGameArt()]).then(([cloth, atlas]) => {
    felt = new SpriteFrame(); felt.texture = cloth;
    const width = atlas.width / 3, height = atlas.height / 2;
    for (let i = 0; i < 6; i++) {
      const frame = new SpriteFrame(); frame.texture = atlas;
      frame.rect = new Rect(i % 3 * width, Math.floor(i / 3) * height, width, height);
      frames.push(frame);
    }
  }).catch(error => { pending = null; console.warn('Poker artwork unavailable; using built-in placeholders.', error); });
  return pending;
}
function sprite(parent: Node, name: string, frame: SpriteFrame, x: number, y: number, w: number, h: number) {
  const n = node(parent, name, x, y, w, h), s = n.addComponent(Sprite);
  s.sizeMode = Sprite.SizeMode.CUSTOM; s.spriteFrame = frame; return n;
}
export function pokerDomArtwork(): {felt?:string;avatars?:string} {
  const cloth=felt?.texture,atlas=frames[0]?.texture;
  return {felt:cloth instanceof Texture2D?cloth.image?.nativeUrl:undefined,avatars:atlas instanceof Texture2D?atlas.image?.nativeUrl:undefined};
}
export function feltSprite(parent: Node, x: number, y: number, w: number, h: number): Node {
  if (felt) return sprite(parent, 'Poker felt texture', felt, x, y, w, h);
  const n = node(parent, 'Felt fallback', x, y, w, h), g = n.addComponent(Graphics);
  g.fillColor = color('#203c32'); g.rect(-w / 2, -h / 2, w, h); g.fill(); return n;
}
/** An independent portrait container. A future authorized profile can select a different frame without changing layout. */
export function avatar(parent: Node, player: { id: string; name: string }, index: number, x: number, y: number, size: number): Node {
  const n = node(parent, 'Avatar ' + player.id, x, y, size, size);
  const mask = n.addComponent(Mask); mask.type = Mask.Type.GRAPHICS_ELLIPSE;
  const names = ['mochi', 'atlas', 'pip', 'noctis', 'june', 'echo'];
  const named = names.indexOf(player.name.toLowerCase()), chosen = named >= 0 ? named : Math.abs(index) % 6;
  if (frames[chosen]) sprite(n, 'Portrait', frames[chosen], 0, 0, size, size);
  else label(n, player.name.slice(0, 1), 0, 0, size * .42, size, '#d9e8e2');
  return n;
}
