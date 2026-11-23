import { _decorator } from 'cc';
import { MatchScene } from '../core/MatchScene';
const { ccclass } = _decorator;
@ccclass('WolfTable')
export class WolfTable extends MatchScene { sceneName = 'WolfTable' as const; kind = 'werewolf' as const; }
