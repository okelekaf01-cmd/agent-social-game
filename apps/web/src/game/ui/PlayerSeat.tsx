import type { CSSProperties, ReactNode } from "react";
import type { PublicPlayer } from "../../../../../packages/scenarios/table-games/src/types.js";
import { GamePortrait } from "../../components/GamePortrait.js";

export function PlayerSeat({ player, index, position, active, asleep, selected, onSelect, children }: {
  player: PublicPlayer; index: number; position: readonly [number, number]; active: boolean; asleep?: boolean;
  selected: boolean; onSelect: () => void; children: ReactNode;
}) {
  return <button data-seat={index} className={`gs-seat ${active ? "active" : ""} ${selected ? "selected" : ""} ${!player.alive || player.folded ? "out" : ""}`}
    style={{ "--seat-x": `${position[0]}%`, "--seat-y": `${position[1]}%` } as CSSProperties}
    onClick={onSelect} aria-label={`查看 ${index + 1} 号 ${player.name} 的公开状态`} aria-pressed={selected}>
    <span className="gs-seat-avatar"><GamePortrait id={player.id} asleep={asleep || !player.alive}/><span className="gs-seat-number">{index + 1}</span></span>
    <strong className="gs-seat-name">{player.name}</strong>{children}
  </button>;
}
