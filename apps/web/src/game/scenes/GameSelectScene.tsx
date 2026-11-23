import type { Navigate } from "../navigation.js";
import { gamePath } from "../navigation.js";
import { GAME_CATALOG } from "../catalog.js";
import { SceneFrame } from "../ui/SceneFrame.js";
import { GameArtwork } from "../ui/GameArtwork.js";

export default function GameSelectScene({ navigate }: { navigate: Navigate }) {
  return <SceneFrame label="选择游戏" className="gs-select-scene">
    <header className="gs-scene-heading"><button className="gs-button" onClick={() => navigate("/")}>返回</button><h1>选择游戏</h1><span/></header>
    <nav className="gs-game-choices" aria-label="可用游戏">
      {(["texas-holdem", "werewolf"] as const).map(kind => <button key={kind} className={`gs-game-choice ${kind}`} onClick={() => navigate(gamePath(kind))}>
        <GameArtwork kind={kind}/><strong>{GAME_CATALOG[kind].title}</strong><span>{GAME_CATALOG[kind].format}</span>
      </button>)}
    </nav>
  </SceneFrame>;
}
