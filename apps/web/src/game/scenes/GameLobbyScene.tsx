import { useState } from "react";
import type { GameKind } from "../../../../../packages/scenarios/table-games/src/types.js";
import type { Navigate } from "../navigation.js";
import { gamePath } from "../navigation.js";
import { GAME_CATALOG, PLAYER_NAMES } from "../catalog.js";
import { tableClient } from "../table-client.js";
import { useGamePreferences } from "../preferences.js";
import { SceneFrame } from "../ui/SceneFrame.js";
import { GameDialog } from "../ui/GameDialog.js";
import { GameArtwork } from "../ui/GameArtwork.js";
import { GamePortrait } from "../../components/GamePortrait.js";

export default function GameLobbyScene({ kind, navigate }: { kind: GameKind; navigate: Navigate }) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [rules, setRules] = useState(false);
  const { remember } = useGamePreferences();
  const game = GAME_CATALOG[kind];
  async function start() {
    setCreating(true); setError("");
    try {
      const sessionId = await tableClient.createAndStart(kind);
      remember({ kind, sessionId }); navigate(gamePath(kind, sessionId));
    } catch (cause) { setError((cause as Error).message); setCreating(false); }
  }
  return <SceneFrame label={`${game.title}入局`} className={`gs-lobby-scene ${kind}`}>
    <header className="gs-scene-heading"><button className="gs-button" onClick={() => navigate("/games")} disabled={creating}>返回</button><h1>{game.title}</h1><button className="gs-button" onClick={() => setRules(true)}>房规</button></header>
    <div className="gs-lobby-content"><div className="gs-lobby-emblem"><GameArtwork kind={kind}/><h2>{game.format}</h2></div>
      <section className="gs-roster" aria-label="本局来客">{PLAYER_NAMES.slice(0, game.seats).map((name, index) => <div className="gs-roster-player" key={name}>
        <span className="gs-roster-avatar"><GamePortrait id={name.toLowerCase()}/></span><strong>{name}</strong><span className="gs-ready" aria-label={`${index + 1} 号已就绪`}>✓</span>
      </div>)}</section>
    </div>
    <div className="gs-lobby-start">{error && <p role="alert" className="gs-error">{error}</p>}<button className="gs-button gs-primary" onClick={() => void start()} disabled={creating}>{creating ? "正在入局…" : "开始观战"}</button><p>本地脚本来客</p></div>
    {rules && <GameDialog title={`${game.title}房规`} onClose={() => setRules(false)}><div className="gs-dialog-copy">{game.rules.map(rule => <p key={rule}>{rule}</p>)}</div></GameDialog>}
  </SceneFrame>;
}
