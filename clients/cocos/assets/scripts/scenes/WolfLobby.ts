import { _decorator } from 'cc';
import { LobbyScene } from '../core/LobbyScene';
const { ccclass } = _decorator;
@ccclass('WolfLobby')
export class WolfLobby extends LobbyScene { sceneName = 'WolfLobby' as const; kind = 'werewolf' as const; }
