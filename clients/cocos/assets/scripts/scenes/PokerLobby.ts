import { _decorator } from 'cc';
import { LobbyScene } from '../core/LobbyScene';
const { ccclass } = _decorator;
@ccclass('PokerLobby')
export class PokerLobby extends LobbyScene { sceneName = 'PokerLobby' as const; kind = 'texas-holdem' as const; }
