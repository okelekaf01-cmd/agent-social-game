import type { BoardProps } from "../scenes/MatchScene.js";
import { PlayerSeat } from "../ui/PlayerSeat.js";
import "./poker.css";

const POSITIONS = [[13, 50], [33, 16], [67, 16], [87, 50], [67, 84], [33, 84]] as const;
export function PlayingCard({ value, small = false, ghost = false }: { value?: number; small?: boolean; ghost?: boolean }) {
  const rank = value === undefined ? "" : ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"][value % 13];
  const suit = value === undefined ? "" : ["♠", "♥", "♣", "♦"][Math.floor(value / 13)];
  return <span className={`gs-card ${small ? "small" : ""} ${value === undefined ? ghost ? "ghost" : "back" : "face"} ${suit === "♥" || suit === "♦" ? "red" : ""}`} aria-label={value === undefined ? ghost ? "未发出的公共牌" : "未公开底牌" : `${rank}${suit}`}>
    {value === undefined ? <span>{ghost ? "" : "◆"}</span> : <><span className="gs-card-corner">{rank}<i>{suit}</i></span><span className="gs-card-suit">{suit}</span></>}
  </span>;
}
export function ChipStack({ amount }: { amount: number }) {
  return <span className="gs-chips" aria-hidden="true">{Array.from({ length: Math.min(5, Math.max(1, Math.ceil(amount / 80))) }, (_, index) => <i key={index} style={{ bottom: index * 5 }}/>)}</span>;
}
export function PokerBoard({ table, selected, onSelect }: BoardProps) {
  return <section className="gs-poker-arena" aria-label="德州扑克牌桌">
    <div className="gs-poker-felt" aria-hidden="true"/>
    <div className="gs-poker-center"><div className="gs-pot"><ChipStack amount={table.pot}/><span>底池<strong>{(table.stage === "completed" ? table.pots.reduce((total, pot) => total + pot.amount, 0) : table.pot).toLocaleString()}</strong></span></div>
      <div className="gs-community">{Array.from({ length: 5 }, (_, index) => <PlayingCard key={index} value={table.board[index]} ghost/>)}</div>
    </div>
    {table.players.map((player, index) => <PlayerSeat key={player.id} player={player} index={index} position={POSITIONS[index]!} active={table.actorId === player.id} selected={selected === player.id} onSelect={() => onSelect(player.id)}>
      <span className="gs-poker-stack">{player.stack?.toLocaleString()}</span><span className="gs-seat-action">{table.actorId === player.id ? "思考中" : player.action === "等待行动" ? "" : player.action}</span>
      {table.dealer === index && <span className="gs-dealer" aria-label="庄家">D</span>}
      <span className="gs-pocket"><PlayingCard small value={player.hole?.[0]}/><PlayingCard small value={player.hole?.[1]}/></span>
      {!!player.bet && table.stage !== "completed" && <span className="gs-seat-bet"><ChipStack amount={player.bet}/><b>{player.bet}</b></span>}
    </PlayerSeat>)}
  </section>;
}
