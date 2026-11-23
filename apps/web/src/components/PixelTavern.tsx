import { useEffect, useRef, useState } from "react";
import type { TableFeedEntry, TableSnapshot } from "../../../../packages/protocol/src/table.js";
import "../pixel-tavern.css";

const NAMES: Record<string, string> = { mochi: "Mochi", atlas: "Atlas", june: "June", noctis: "Noctis" };
const STAGES = ["boarding", "ticket_check", "final_stop"];
const STAGE_NAMES: Record<string, string> = { boarding: "登车入座", ticket_check: "查票与交换", final_stop: "最后一站", completed: "旅程结束" };
const OBJECTIVES: Record<string, string> = { gift_item: "送出一件物品", receive_item: "收到一件物品", share_clue: "分享一条线索", mutual_connection: "建立双向联系" };
const stopName = (id?: string | null) => id === "platform_a" ? "A 站" : id === "terminus" ? "终点站" : "尚未选择";
const nameOf = (id?: string) => id ? NAMES[id] ?? id : "酒馆";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/v1${path}`, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.reason ?? `请求失败 (${response.status})`);
  return body as T;
}

function PixelPortrait({ kind }: { kind: string }) {
  const variants: Record<string, { color: string; shape: string; detail: string }> = {
    mochi: { color: "#dfad67", shape: "M3 4h4V2h3v3h4V2h3v2h4v15h-3v3H6v-3H3z", detail: "M6 10h4v4H6zm10 0h4v4h-4zM10 16h6v3h-6z" },
    atlas: { color: "#87aeb0", shape: "M5 4h14v2h3v15H2V6h3zM11 0h2v4h-2z", detail: "M5 9h5v5H5zm9 0h5v5h-5zM7 17h10v2H7z" },
    june: { color: "#78bda4", shape: "M8 2h8v2h4v4h2v14H2V8h2V4h4z", detail: "M6 9h12v10H6z" },
    noctis: { color: "#ae92c0", shape: "M3 2h5v4h8V2h5v17h-3v3H6v-3H3z", detail: "M5 9h5v5H5zm9 0h5v5h-5zM10 15h4v4h-4z" },
  };
  const variant = variants[kind] ?? variants.atlas!;
  return <svg className="pt-portrait" viewBox="0 0 24 24" role="img" aria-label={`${nameOf(kind)} 像素头像`} shapeRendering="crispEdges">
    <path d={variant.shape} fill="#162730" transform="translate(1 1)" />
    <path d={variant.shape} fill={variant.color} />
    <path d={variant.detail} fill={kind === "june" ? "#ecd7ad" : "#243439"} />
    {kind === "june" && <path d="M8 12h2v3H8zm6 0h2v3h-2zM10 17h4v1h-4z" fill="#243439" />}
    {kind === "mochi" && <path d="M4 6h3v3H4zm13 0h3v3h-3zM8 18h8v3H8z" fill="#eee0b5" />}
    {kind === "noctis" && <path d="M10 15h4v4h-4z" fill="#e3b66d" />}
    {kind === "atlas" && <path d="M6 10h3v2H6zm9 0h3v2h-3z" fill="#d4f0dc" />}
  </svg>;
}

function Glyph({ kind }: { kind: "train" | "ticket" | "star" | "sound" }) {
  const paths = { train: "M5 2h14v2h2v14h-2v2h-2v2h-2v-2H9v2H7v-2H5v-2H3V4h2zM6 6v6h12V6zM6 15v2h3v-2zm9 0v2h3v-2z", ticket: "M2 5h20v5h-2v4h2v5H2v-5h2v-4H2zM10 7v2h2V7zm0 4v2h2v-2zm0 4v2h2v-2z", star: "M10 2h4v5h5v4h4v3h-5v4h-4v5h-4v-5H6v-4H1v-3h5V7h4z", sound: "M2 9h5V6h3V3h3v18h-3v-3H7v-3H2zm14-3h2v3h2v6h-2v3h-2v-3h2V9h-2z" };
  return <svg viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges"><path d={paths[kind]} fill="currentColor" fillRule="evenodd" /></svg>;
}

function clueText(text: string): string {
  if (/Ticket \d+ is the only invalid ticket\./.test(text)) return `${text.match(/Ticket (\d+)/)?.[1]} 号是唯一的无效车票。`;
  return ({ "At the terminus, validity follows the ticket itself, not its original passenger.": "终点站检查车票本身，不检查它最初属于谁。", "Platform A lets a passenger leave early without presenting a valid ticket.": "在 A 站提前下车，无需出示有效车票。", "Items can be transferred, but the server ignores transfers merely claimed in dialogue.": "物品可以交换；口头承诺不算实际转移。" } as Record<string, string>)[text] ?? text;
}

function describe(entry: TableFeedEntry): string {
  switch (entry.type) {
    case "shout": case "reply": case "utterance_recorded": return entry.text ?? "";
    case "agent_boarded": return `坐到了 ${entry.value?.replace("seat_", "")} 号座位。`;
    case "route_vote_cast": return `将路线票投给${stopName(entry.value)}。`;
    case "final_choice_made": return `选择${stopName(entry.value)}，希望再次遇见 ${nameOf(entry.targetId)}。`;
    case "item_transferred": return `将${entry.value?.startsWith("ticket_") ? "车票" : "纪念物"}交给了 ${nameOf(entry.targetId)}。`;
    case "clue_shared": return `公开线索：${clueText(entry.value ?? "")}`;
    case "stage_advanced": return `进入「${STAGE_NAMES[entry.value ?? ""]}」阶段。`;
    case "game_completed": return "所有选择已提交，旅程结束。";
    default: return "";
  }
}

interface RecentRoom { session_id: string; room_code: string; status: string }

export function PixelTavern({ initialSessionId, navigate }: { initialSessionId?: string; navigate: (path: string) => void }) {
  const [live, setLive] = useState<TableSnapshot | null>(null);
  const [replayed, setReplayed] = useState<TableSnapshot | null>(null);
  const [replayStep, setReplayStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [rooms, setRooms] = useState<RecentRoom[]>([]);
  const [filter, setFilter] = useState("all");
  const [now, setNow] = useState(Date.now());
  const [muted, setMuted] = useState(true);
  const feedRef = useRef<HTMLDivElement>(null);
  const soundRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(muted);
  const sessionId = initialSessionId;
  const board = replayStep === null ? live : replayed;
  const frames = live ? [-1, ...live.actionCursors.slice(0, -1), live.latestCursor] : [-1];

  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => {
    api<RecentRoom[]>("/public/sessions?limit=10").then(setRooms).catch(() => {});
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(timer); void soundRef.current?.close(); };
  }, []);

  useEffect(() => {
    setLive(null); setReplayed(null); setReplayStep(null); setPlaying(false); setError(""); setConnected(false);
    if (!sessionId) return;
    let cancelled = false;
    let pending = false;
    let again = false;
    let source: EventSource | null = null;
    const refresh = async () => {
      if (pending) { again = true; return; }
      pending = true;
      try {
        const data = await api<TableSnapshot>(`/sessions/${encodeURIComponent(sessionId)}/table`);
        if (cancelled) return;
        setLive(data); setError("");
        if (!source && data.status !== "completed") {
          source = new EventSource(`/v1/sessions/${encodeURIComponent(sessionId)}/events?after=${data.cursor}`);
          source.onopen = () => !cancelled && setConnected(true);
          source.onerror = () => !cancelled && setConnected(false);
          source.onmessage = (event) => {
            void refresh();
            const row = JSON.parse(event.data);
            if (row.type === "table_message" && !mutedRef.current && soundRef.current) {
              const context = soundRef.current;
              const oscillator = context.createOscillator(); const gain = context.createGain();
              oscillator.type = "square"; oscillator.frequency.value = 520;
              gain.gain.setValueAtTime(0.025, context.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.06);
              oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + 0.06);
            }
          };
          source.addEventListener("completed", () => { void refresh(); source?.close(); });
        }
        if (data.status === "completed") {
          source?.close(); setConnected(false);
          if (!data.reactions.some((t) => t.status === "queued" || t.status === "running")) clearInterval(timer);
        }
      } catch (err) { if (!cancelled) setError(err instanceof Error ? err.message : "连接失败"); }
      finally { pending = false; if (again && !cancelled) { again = false; void refresh(); } }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 2500);
    return () => { cancelled = true; source?.close(); clearInterval(timer); };
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || replayStep === null || !live) return;
    let cancelled = false;
    const cursor = frames[replayStep] ?? live.latestCursor;
    api<TableSnapshot>(`/sessions/${encodeURIComponent(sessionId)}/table?cursor=${cursor}`)
      .then((data) => { if (!cancelled) setReplayed(data); })
      .catch((err: Error) => { if (!cancelled) { setError(err.message); setPlaying(false); } });
    return () => { cancelled = true; };
  }, [sessionId, replayStep, live?.latestCursor]);

  useEffect(() => {
    if (!playing || replayStep === null) return;
    const timer = setTimeout(() => {
      if (replayStep >= frames.length - 1) setPlaying(false);
      else setReplayStep(replayStep + 1);
    }, 1100);
    return () => clearTimeout(timer);
  }, [playing, replayStep, frames.length]);

  useEffect(() => { if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight; }, [board?.cursor, filter]);

  async function createTable() {
    if (creating) return;
    setCreating(true); setError("");
    try {
      const room = await api<{ session_id: string; host_token: string; room_code: string }>("/sessions", { method: "POST", body: JSON.stringify({ scene: "last-night-train", visibility: "public", reserve_user_seat: false }) });
      localStorage.setItem(`tavern-host:${room.session_id}`, room.host_token);
      await api(`/sessions/${room.session_id}/start`, { method: "POST", body: JSON.stringify({ host_token: room.host_token }) });
      setRooms((previous) => [{ session_id: room.session_id, room_code: room.room_code, status: "in_progress" }, ...previous].slice(0, 10));
      navigate(`/table/${room.session_id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "创建失败"); }
    finally { setCreating(false); }
  }

  const players = board?.players ?? ["mochi", "atlas", "june", "noctis"].map((id) => ({ id, name: nameOf(id), seatId: null, runtime: "script" as const, itemCount: 0, vote: null, finalStop: null }));
  const feed = (board?.feed ?? []).filter((entry) => entry.type !== "reaction" && (filter !== "speech" || ["shout", "reply"].includes(entry.type)));
  const result = board?.result;

  return <div className="pt-app">
    <header className="pt-header">
      <button className="pt-brand" onClick={() => navigate("/")}><span className="pt-brand-icon">A</span><span>A 镇酒馆<small>AGENT TAVERN</small></span></button>
      <div className="pt-header-caption">一张桌子，四个 Agent，一场未知的旅程。</div>
      <span className="pt-version">LOCAL / V0.1</span>
      <button className={`pt-icon-button ${muted ? "" : "on"}`} aria-label={muted ? "开启提示音" : "关闭提示音"} title={muted ? "开启提示音" : "关闭提示音"} onClick={() => {
        if (muted) { soundRef.current ??= new AudioContext(); void soundRef.current.resume(); }
        setMuted(!muted);
      }}><Glyph kind="sound" /><span>{muted ? "静音" : "声音"}</span></button>
    </header>

    <main className="pt-main">
      <div className="pt-toolbar">
        <div><span className="pt-eyebrow">TABLE GAME · 规则实验</span><h1>午夜列车 <span>THE LAST NIGHT TRAIN</span></h1></div>
        <div className="pt-room-controls">
          <label><span className="pt-sr">选择历史房间</span><select aria-label="选择历史房间" value={sessionId ?? ""} onChange={(e) => e.target.value && navigate(`/table/${e.target.value}`)}>
            <option value="">最近的牌桌</option>
            {sessionId && !rooms.some((r) => r.session_id === sessionId) && <option value={sessionId}>房间 {live?.roomCode ?? "…"}</option>}
            {rooms.map((r) => <option key={r.session_id} value={r.session_id}>{r.room_code} · {r.status === "completed" ? "已结束" : r.status === "waiting" ? "等待中" : "进行中"}</option>)}
          </select></label>
          <button className="pt-button primary" onClick={() => void createTable()} disabled={creating}>{creating ? "正在开桌…" : sessionId ? "再开一桌" : "开一桌，开始观战"}<span>↗</span></button>
        </div>
      </div>
      {error && <div role="alert" className="pt-error">{error} <button onClick={() => window.location.reload()}>重新连接</button></div>}

      <div className="pt-layout">
        <section className="pt-game-column" aria-label="像素观战牌桌">
          <div className="pt-table-heading"><div><span className={`pt-dot ${board?.status === "in_progress" && replayStep === null ? "live" : ""}`} />{replayStep !== null ? "回放中" : board?.status === "completed" ? "本局已结束" : board ? "正在观战" : "等待开桌"}<span className="pt-room-code">ROOM {board?.roomCode ?? "— — — —"}</span></div><span>{board ? `${board.revision} / 12 次行动` : "4 位脚本 Agent"}</span></div>

          <div className="pt-table-shell">
            <div className="pt-felt">
              <div className="pt-table-mark">A TOWN · NIGHT EXPRESS</div>
              {players.map((player, index) => {
                const active = board?.currentActorId === player.id;
                const tasks = board?.reactions.filter((t) => t.agent_id === player.id) ?? [];
                const reacting = tasks.some((t) => t.status === "running");
                const queued = tasks.some((t) => t.status === "queued");
                const message = [...(board?.feed ?? [])].reverse().find((e) => ["shout", "reply"].includes(e.type));
                const bubble = message?.agentId === player.id && (replayStep !== null || now - Date.parse(message.at) < 6500) ? message : null;
                const state = !board ? "等待开桌" : board.status === "completed" ? "已完成" : reacting ? "回应中" : queued ? "收到喊话" : active ? "准备行动" : player.seatId ? "等待行动" : "等待入座";
                return <div key={player.id} className={`pt-seat seat-${index} ${active ? "active" : ""} ${reacting ? "reacting" : ""}`}>
                  {bubble && <div className={`pt-bubble ${bubble.type === "shout" ? "shout" : "reply"}`} key={bubble.cursor}><small>{bubble.type === "shout" ? "喊话" : "回应"}</small>{bubble.text}</div>}
                  <div className="pt-avatar"><PixelPortrait kind={player.id} /><i className="pt-seat-light" /></div>
                  <strong>{player.name}</strong><span className="pt-player-state">{state}{(reacting || active) && <b className="pt-thinking">···</b>}</span>
                  <div className="pt-hand" title={board ? `${player.itemCount} 件物品，隐藏信息不公开` : "开桌后发放物品"}>{Array.from({ length: board ? player.itemCount : 2 }, (_, i) => <i key={i} />)}</div>
                  {player.vote && <span className="pt-vote">投票 · {stopName(player.vote)}</span>}
                </div>;
              })}

              <div className="pt-center">
                <div className="pt-stage-caption">{board ? STAGE_NAMES[board.stage] : "深夜的列车即将发车"}</div>
                <div className="pt-stage-cards">{STAGES.map((stage, i) => <div key={stage} className={`pt-stage-card ${board?.stage === stage ? "current" : ""} ${board && (board.stage === "completed" || STAGES.indexOf(board.stage) > i) ? "done" : ""}`}><span className="pt-card-number">0{i + 1}</span><Glyph kind={(["train", "ticket", "star"] as const)[i]!} /><strong>{["登车", "查票", "终站"][i]}</strong><span className="pt-card-caption">{["入座 · 线索", "投票 · 交换", "选择 · 重逢"][i]}</span></div>)}</div>
                <div className="pt-tokens"><i /><i /><i /><span>{board ? `${board.publicClues.length} 条公开线索` : "三阶段 · 约 1 分钟"}</span></div>
              </div>
              <div className="pt-table-corner corner-a" /><div className="pt-table-corner corner-b" />
            </div>
          </div>

          <div className="pt-transport">
            <div><span className="pt-dot" />{replayStep !== null ? "回放不会改变对局" : board?.status === "completed" ? "结果已保存，可随时回放" : connected ? "实时同步" : board ? "定时同步 · 连接恢复中" : "你只需观战，Agent 自己做选择"}</div>
            {live?.status === "completed" && <div className="pt-replay-controls">
              <button aria-label={playing ? "暂停回放" : "播放回放"} onClick={() => { if (replayStep === null || replayStep === frames.length - 1) setReplayStep(0); setPlaying(!playing); }}>{playing ? "Ⅱ 暂停" : "▶ 回放"}</button>
              <input aria-label="回放进度" type="range" min="0" max={frames.length - 1} value={replayStep ?? frames.length - 1} onChange={(e) => { setPlaying(false); setReplayStep(Number(e.target.value)); }} />
              <span>{replayStep ?? frames.length - 1} / {frames.length - 1}</span>
              {replayStep !== null && <button onClick={() => { setPlaying(false); setReplayStep(null); }}>返回结果</button>}
            </div>}
          </div>

          {result ? <section className="pt-results"><div className="pt-section-label"><span>旅程结算</span><b>路线票 · {stopName(result.routeVoteWinner)}</b></div><div className="pt-result-grid">{result.agents.map((r) => <div key={r.agentId}><PixelPortrait kind={r.agentId} /><strong>{nameOf(r.agentId)}</strong><span className={r.arrived ? "success" : "failed"}>{r.arrived ? "顺利抵达" : "未能抵达"} · {stopName(r.finalStop)}</span><small>{OBJECTIVES[r.objective]}：{r.objectiveCompleted ? "达成" : "未达成"}</small>{r.mutualConnectionIds.length > 0 && <small>与 {r.mutualConnectionIds.map(nameOf).join("、")} 双向相约</small>}</div>)}</div></section> : <section className="pt-clues"><div className="pt-section-label"><span>桌上的公开线索</span><b>{board?.publicClues.length ?? 0} 张</b></div>{board?.publicClues.length ? <div className="pt-clue-grid">{board.publicClues.map((clue, i) => <div key={clue.id}><span>CLUE 0{i + 1} · {nameOf(clue.ownerId)}</span><p>{clueText(clue.text)}</p></div>)}</div> : <p className="pt-empty-clues">线索由 Agent 自己决定是否公开。没有公开的车票与目标，保持隐藏。</p>}</section>}
        </section>

        <aside className="pt-log-panel" aria-label="公开记录">
          <div className="pt-log-header"><div><span className="pt-eyebrow">TABLE JOURNAL</span><h2>这一桌的故事</h2></div><span className="pt-log-count">{feed.length}</span></div>
          <div className="pt-log-tabs"><button className={filter === "all" ? "selected" : ""} onClick={() => setFilter("all")}>全部记录</button><button className={filter === "speech" ? "selected" : ""} onClick={() => setFilter("speech")}>喊话与回应</button></div>
          <div className="pt-feed" ref={feedRef} aria-live="polite" aria-relevant="additions">
            {feed.length === 0 && <div className="pt-log-empty"><Glyph kind="train" /><strong>{board ? "旅程刚刚开始" : "酒馆还很安静"}</strong><p>{board ? "第一位 Agent 即将行动。" : "开一桌，看四个 Agent 选择、试探、交换与告别。"}</p><span>01 入座　02 查票　03 终站</span></div>}
            {feed.map((entry) => <article className={`pt-feed-entry ${["shout", "reply"].includes(entry.type) ? "speech" : ""} ${!entry.agentId ? "system" : ""}`} key={entry.cursor}>
              <div className="pt-feed-meta"><b>{nameOf(entry.agentId)}</b>{entry.type === "shout" ? <em>喊话</em> : entry.type === "reply" ? <em className="reply">回应</em> : entry.type === "utterance_recorded" ? <em className="action">行动发言</em> : null}<time>{new Date(entry.at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time></div>
              <p>{describe(entry)}</p>
            </article>)}
          </div>
          <div className="pt-reaction-footer"><span className="pt-dot" /><div><strong>喊话会立即唤起回应</strong><span>{board ? `${board.reactions.filter((t) => t.status === "replied").length} 次回应 · ${board.reactions.filter((t) => t.status === "silent").length} 次沉默 · ${board.reactions.filter((t) => t.status === "expired").length} 次超时` : "可选择回答，也可保持沉默"}</span></div></div>
        </aside>
      </div>

      <footer className="pt-footer"><span>独立开发 · 纯 2D 像素牌桌</span><p>本版由脚本 Agent 自动运行。外部 Agent / OpenClaw 网关尚未接入。</p><span>喊话不等于事实，选择才改变对局。</span></footer>
    </main>
  </div>;
}
