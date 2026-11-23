import type { BoardProps } from "../scenes/MatchScene.js";
import { ROLE_NAMES } from "../catalog.js";
import { PlayerSeat } from "../ui/PlayerSeat.js";
import { GameIcon } from "../../components/GamePortrait.js";
import "./werewolf.css";

const POSITIONS = [[50, 10], [78, 19], [89, 43], [82, 71], [66, 90], [34, 90], [18, 71], [11, 43], [22, 19]] as const;
function VoteLines({ table, selected }: BoardProps) {
  if (table.stage === "night" || !Object.keys(table.votes).length) return null;
  return <svg className="gs-vote-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="公开票型">
    <defs><marker id="gs-vote-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#e2ba73"/></marker></defs>
    {Object.entries(table.votes).map(([from, to]) => {
      if (!to || selected && selected !== from && selected !== to) return null;
      const start = POSITIONS[table.players.findIndex(player => player.id === from)];
      const end = POSITIONS[table.players.findIndex(player => player.id === to)];
      return start && end ? <line key={from} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} stroke="#e2ba73" strokeWidth="2" strokeOpacity={selected ? ".8" : ".35"} vectorEffect="non-scaling-stroke" markerEnd="url(#gs-vote-arrow)"/> : null;
    })}
  </svg>;
}
export function WerewolfBoard(props: BoardProps) {
  const { table, selected, onSelect } = props;
  const night = table.stage === "night";
  const voting = table.stage.includes("vote");
  const speaker = table.players.find(player => player.id === table.speech?.actorId);
  const totals = table.players.map(player => ({ id: player.id, name: player.name, count: Object.values(table.votes).filter(id => id === player.id).length })).filter(player => player.count > 0).sort((a, b) => b.count - a.count);
  return <section className="gs-wolf-arena" aria-label="狼人杀圆桌"><div className="gs-wolf-felt" aria-hidden="true"/><VoteLines {...props}/>
    <div className={`gs-wolf-center ${night ? "night" : ""}`}>
      {night ? <><GameIcon kind="moon"/><h2>天黑，请闭眼</h2></> : table.stage === "completed" ? <><GameIcon kind="lantern"/><h2>身份揭晓</h2></> : voting ? <><GameIcon kind="cards"/><h2>{table.stage === "pk_vote" ? "PK 投票" : "放逐投票"}</h2><span>选票密封中</span></> : <div className="gs-wolf-speech"><strong>{speaker?.name ?? "白昼讨论"}</strong><p>{table.speech?.text ?? "等待发言…"}</p></div>}
      {!night && !!totals.length && <div className="gs-wolf-tallies" aria-label="上轮公开票数">{totals.slice(0, 3).map(player => <span key={player.id}>{player.name}<b>{player.count} 票</b></span>)}</div>}
    </div>
    {table.players.map((player, index) => <PlayerSeat key={player.id} player={player} index={index} position={POSITIONS[index]!} active={table.actorId === player.id} asleep={night} selected={selected === player.id} onSelect={() => onSelect(player.id)}>
      <span className="gs-seat-action">{player.role ? ROLE_NAMES[player.role] : !player.alive ? "已出局" : table.actorId === player.id ? voting ? "投票中" : "发言中" : ""}</span>
    </PlayerSeat>)}
  </section>;
}
