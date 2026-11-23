import { useEffect, useRef, useState } from "react";
import type { GameTable } from "../../../../../packages/scenarios/table-games/src/types.js";

export function MatchJournal({ table }: { table: GameTable }) {
  const [filter, setFilter] = useState<"all" | "shouts">("all");
  const entries = table.feed.filter(entry => filter === "all" || entry.type === "shout" || entry.type === "reply");
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [entries.length]);
  return <><nav className="gs-journal-filter" aria-label="记录筛选"><button className={`gs-button ${filter === "all" ? "chosen" : ""}`} onClick={() => setFilter("all")}>全部</button><button className={`gs-button ${filter === "shouts" ? "chosen" : ""}`} onClick={() => setFilter("shouts")}>喊话</button></nav>
    <div ref={list} className="gs-journal" aria-label="公开事件记录">{entries.length ? entries.map((entry, index) => <article className={entry.type} key={`${entry.cursor}:${index}`}>
      <strong>{table.players.find(player => player.id === entry.actorId)?.name ?? "酒馆"}<span>{entry.type === "shout" ? "喊话" : entry.type === "reply" ? "回应" : entry.type === "speech" ? "发言" : ""}</span></strong><p>{entry.text}</p>
    </article>) : <p className="gs-empty">暂无公开记录</p>}</div>
  </>;
}
