import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import type { GameKind, GameTable } from "../../../../../packages/scenarios/table-games/src/types.js";
import type { Navigate } from "../navigation.js";
import { gamePath } from "../navigation.js";
import { GAME_CATALOG, ROLE_NAMES, STAGE_NAMES } from "../catalog.js";
import { useTableSession } from "../useTableSession.js";
import { useTableReplay } from "../useTableReplay.js";
import { useGamePreferences } from "../preferences.js";
import { SceneFrame } from "../ui/SceneFrame.js";
import { GameDialog } from "../ui/GameDialog.js";
import { Settings } from "../ui/Settings.js";
import { MatchJournal } from "../ui/MatchJournal.js";
import { ReplayControls } from "../ui/ReplayControls.js";
import { GamePortrait } from "../../components/GamePortrait.js";
import "../match.css";

export interface BoardProps { table: GameTable; selected: string | null; onSelect: (id: string) => void }
type Panel = "menu" | "journal" | "rules" | "settings" | "player" | "result" | null;

// Shared match lifecycle and spectator tools. The supplied board owns its game's visual rules.
export function MatchScene({ kind, sessionId, navigate, Board }: {
  kind: GameKind; sessionId: string; navigate: Navigate; Board: ComponentType<BoardProps>;
}) {
  const connection = useTableSession(kind, sessionId);
  const replay = useTableReplay(sessionId, connection.table);
  const { settings, remember } = useGamePreferences();
  const [panel, setPanel] = useState<Panel>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [announced, setAnnounced] = useState(false);
  const table = replay.table;
  const game = GAME_CATALOG[kind];
  const player = table?.players.find(item => item.id === selected);
  const actor = table?.players.find(item => item.id === table.actorId);
  const shout = table?.feed.slice().reverse().find(item => item.type === "shout");
  const speaker = table?.players.find(item => item.id === shout?.actorId);
  const completed = connection.table?.status === "completed";

  useEffect(() => { remember({ kind, sessionId }); }, [kind, sessionId, remember]);
  useEffect(() => {
    if (completed && !announced) {
      if (replay.step === null) setPanel("result");
      setAnnounced(true);
    }
  }, [completed, announced, replay.step]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) setPanel("menu");
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const winner = table?.kind === "werewolf" ? table.winner === "village" ? "好人阵营获胜" : "狼人阵营获胜"
    : table?.players.filter(item => table.winner?.split(",").includes(item.id)).map(item => item.name).join("、") + " 获胜";
  return <SceneFrame label={`${game.title}观战`} className={`gs-match ${kind} ${table?.stage === "night" ? "is-night" : ""}`}>
    <header className="gs-match-hud"><button className="gs-button" onClick={() => setPanel("menu")}>☰ 菜单</button>
      <div className="gs-match-phase"><h1>{game.title}</h1><strong>{table ? `${kind === "werewolf" ? `第 ${table.day} ${table.stage === "night" ? "夜" : "天"} · ` : ""}${STAGE_NAMES[table.stage] ?? table.stage}` : "入局中…"}</strong></div>
      <span className={`gs-live-indicator ${connection.connected ? "connected" : ""}`}>{replay.step !== null ? "回放" : completed ? "终局" : connection.connected ? "观战中" : "连接中"}</span>
    </header>
    {connection.error || replay.error ? <div className="gs-error gs-match-error" role="alert">{connection.error || replay.error}<button className="gs-button" onClick={replay.error ? replay.retry : connection.retry}>重试</button></div> : null}
    <div className="gs-match-board">{table ? <Board table={table} selected={selected} onSelect={id => { setSelected(id); setPanel("player"); }}/>
      : <div className="gs-loading"><span aria-hidden="true">✦</span><p>{connection.error ? "尚未进入房间" : replay.step !== null ? "读取回放…" : "来客正在就座…"}</p></div>}
    </div>
    {settings.shouts && shout && speaker && <aside className="gs-table-shout" aria-label="最新喊话" key={shout.cursor}><span className="gs-shout-avatar"><GamePortrait id={speaker.id}/></span><div><strong>{speaker.name}</strong><p>{shout.text}</p></div></aside>}
    <footer className="gs-match-controls"><span className="gs-turn-label">{replay.step !== null ? "历史回放" : table?.stage === "completed" ? winner : table?.stage === "night" ? "夜间行动" : actor ? `${actor.name} · ${kind === "texas-holdem" ? "行动中" : table?.stage.includes("vote") ? "投票中" : table?.stage.includes("speech") ? "发言中" : "行动中"}` : "等待入局"}</span><div>
      {completed && replay.step === null && <button className="gs-button gs-primary" onClick={() => setPanel("result")}>结算</button>}
      <button className={`gs-button ${replayOpen ? "chosen" : ""}`} onClick={() => setReplayOpen(value => !value)} aria-expanded={replayOpen}>回放</button><button className="gs-button" onClick={() => setPanel("journal")}>记录</button>
    </div></footer>
    {replayOpen && <ReplayControls replay={replay}/>}
    {panel && <GameDialog title={panel === "menu" ? "菜单" : panel === "journal" ? "对局记录" : panel === "rules" ? "房规" : panel === "settings" ? "设置" : panel === "result" ? "本局结算" : player?.name ?? "来客"} onClose={() => setPanel(null)} className={panel === "journal" ? "gs-journal-dialog" : ""}>
      {panel === "menu" && <nav className="gs-pause-menu" aria-label="对局菜单"><button className="gs-button gs-primary" onClick={() => setPanel(null)}>继续观战</button><button className="gs-button" onClick={() => setPanel("rules")}>房规</button><button className="gs-button" onClick={() => setPanel("settings")}>设置</button><button className="gs-button" onClick={() => navigate("/")}>返回主菜单</button><span>桌号 {connection.table?.roomCode ?? "—"}</span></nav>}
      {panel === "rules" && <div className="gs-dialog-copy">{game.rules.map(rule => <p key={rule}>{rule}</p>)}</div>}
      {panel === "settings" && <Settings/>}
      {panel === "journal" && table && <MatchJournal table={table}/>}
      {panel === "player" && player && <div className="gs-player-detail"><span className="gs-detail-avatar"><GamePortrait id={player.id}/></span><strong>{player.handName ?? (player.role ? ROLE_NAMES[player.role] : player.action)}</strong>{player.stack !== undefined && <p>筹码 {player.stack.toLocaleString()}</p>}{player.payout !== undefined && <p>本手 {player.payout >= 0 ? "+" : ""}{player.payout}</p>}</div>}
      {panel === "result" && connection.table && <div className="gs-result"><span className="gs-result-star" aria-hidden="true">✦</span><h3>{connection.table.kind === "werewolf" ? connection.table.winner === "village" ? "好人阵营获胜" : "狼人阵营获胜" : connection.table.players.filter(item => connection.table!.winner?.split(",").includes(item.id)).map(item => item.name).join("、") + " 获胜"}</h3>
        <div className="gs-result-players">{connection.table.players.map(item => <div key={item.id}><strong>{item.name}</strong><span>{item.role ? ROLE_NAMES[item.role] : `${item.payout !== undefined && item.payout >= 0 ? "+" : ""}${item.payout ?? 0}`}</span></div>)}</div>
        <div className="gs-result-actions"><button className="gs-button gs-primary" onClick={() => navigate(gamePath(kind))}>再来一局</button><button className="gs-button" onClick={() => { setPanel(null); setReplayOpen(true); replay.seek(0); }}>查看回放</button></div>
      </div>}
    </GameDialog>}
  </SceneFrame>;
}
