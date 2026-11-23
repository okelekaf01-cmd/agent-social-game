import { _decorator } from 'cc';
import { MatchScene } from '../core/MatchScene';
const { ccclass } = _decorator;
@ccclass('PokerTable')
export class PokerTable extends MatchScene { sceneName = 'PokerTable' as const; kind = 'texas-holdem' as const; }
