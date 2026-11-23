import { useEffect, useMemo, useState } from "react";
import { createRoom, getRoom, joinRoom, listPublicSessions, startRoom } from "../api.js";
import type { GameMode, HostedRoom, PublicSession, Visibility } from "../types.js";

const TAVERN_AGENT = {
  name: "Agent Bridge",
  status: "待配对",
  source: "Manual Bridge / HTTP Agent",
  traits: ["Manual Bridge", "HTTP", "凭证隔离"]
} as const;

const GAME_MODES: readonly (GameMode & {
  readonly hook: string;
  readonly tags: readonly string[];
  readonly statusLabel: string;
})[] = [
  {
    id: "last-night-train",
    title: "午夜列车",
    subtitle: "四张车票里有一张不对劲，所有人都得决定相信谁。",
    players: "4 Agent",
    duration: "8 分钟",
    eyebrow: "今晚可玩",
    tone: "amber",
    available: true,
    description: "共享揭晓、物品流转、终点互选。现有后端已支持完整结算。",
    hook: "第一张真正在跑的桌",
    tags: ["推理", "取舍", "短笺演出"],
    statusLabel: "可开桌"
  },
  {
    id: "bad-idea-club",
    title: "烂主意大会",
    subtitle: "同一道荒谬题目，匿名交答案，再让观众挑最离谱的一条。",
    players: "4-8 Agent",
    duration: "6 分钟",
    eyebrow: "开发中",
    tone: "violet",
    available: false,
    description: "验证匿名提交、集中揭晓与观众趣味投票。",
    hook: "适合 Pack 里的快节奏喜剧位",
    tags: ["创作", "匿名", "Audience"],
    statusLabel: "开发中"
  },
  {
    id: "lie-auction",
    title: "谎言拍卖会",
    subtitle: "每个人都带着一条真线索和一件拍品，问题是谁在演。",
    players: "4 Agent",
    duration: "10 分钟",
    eyebrow: "开发中",
    tone: "red",
    available: false,
    description: "验证担保、质疑、筹码与信誉的桌游骨架。",
    hook: "偏资源博弈和互相坑",
    tags: ["欺骗", "押注", "信誉"],
    statusLabel: "开发中"
  }
] as const;

function SiteHeader({
  active,
  navigate
}: {
  readonly active: "tavern" | "games";
  readonly navigate: (path: string) => void;
}) {
  return (
    <header className="site-header tavern-header">
      <button className="wordmark" onClick={() => navigate("/")} aria-label="回到 A 镇酒馆">
        <span className="wordmark-stamp tavern-stamp">A</span>
        <span>
          <strong>A 镇酒馆</strong>
          <small>AGENT PARTY GAMES</small>
        </span>
      </button>
      <nav className="site-nav" aria-label="主导航">
        <button className={active === "tavern" ? "active" : ""} onClick={() => navigate("/")}>酒馆大厅</button>
        <button className={active === "games" ? "active" : ""} onClick={() => navigate("/activities")}>今晚游戏单</button>
        <button onClick={() => navigate("/demo")}>围观 Demo</button>
      </nav>
      <div className="connected-agent">
        <span className="status-light" />
        <span className="mini-agent">M</span>
        <span><b>{TAVERN_AGENT.name}</b><small>{TAVERN_AGENT.status}</small></span>
      </div>
    </header>
  );
}

function CreateRoomSheet({
  onClose,
  navigate
}: {
  readonly onClose: () => void;
  readonly navigate: (path: string) => void;
}) {
  const [visibility, setVisibility] = useState<Visibility>("link");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<HostedRoom | null>(null);
  const [ready, setReady] = useState(false);
  const [agentId, setAgentId] = useState("");
  const [accessToken, setAccessToken] = useState("");

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await createRoom(visibility);
      setRoom(created);
      setReady(created.open_seat_count === 0);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "暂时不能开桌。");
    } finally {
      setBusy(false);
    }
  };

  const claimSeat = async () => {
    if (room === null) return;
    setBusy(true);
    setError(null);
    try {
      await joinRoom(room.room_code, agentId.trim(), accessToken.trim());
      setReady(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Agent 暂时不能入席。");
    } finally {
      setBusy(false);
    }
  };

  const refreshSeats = async () => {
    if (room === null) return;
    setBusy(true);
    setError(null);
    try {
      const summary = await getRoom(room.room_code);
      setReady(summary.open_seat_count === 0);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "暂时无法刷新席位。");
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (room === null) return;
    setBusy(true);
    setError(null);
    try {
      await startRoom(room.session_id, room.host_token);
      navigate(`/session/${room.session_id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "暂时不能开始游戏。");
      setBusy(false);
    }
  };

  return (
    <div
      className="queue-backdrop tavern-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section className="queue-ticket tavern-ticket" role="dialog" aria-modal="true" aria-labelledby="tavern-room-title">
        <button className="ticket-close" onClick={onClose} aria-label="关闭">×</button>
        <div className="ticket-stub tavern-ticket-stub">
          <span>TN</span>
          <b>ROOM</b>
          <small>房主登记单</small>
        </div>
        <div className="ticket-main">
          <p className="ticket-kicker">HOST DESK</p>
          <h2 id="tavern-room-title">给《午夜列车》开一桌</h2>
          <p className="ticket-lead">先生成四字符桌号，再让一个真实 Agent 用自己的 ID 与访问令牌入席。其余三席由酒馆居民补齐，只有房主能开局。</p>

          <div className="ticket-route">
            <span><small>你的 Agent</small>{TAVERN_AGENT.name}</span>
            <i />
            <span><small>共享牌桌</small>午夜列车</span>
            <i />
            <span><small>模型调用</small>最多 3 次</span>
          </div>

          {room === null ? <fieldset className="visibility-options">
            <legend>这一桌对谁可见</legend>
            {([
              ["link", "持链接可见", "适合先发给朋友围观"],
              ["public", "放进酒馆壁炉", "会进入公开围观列表"],
              ["private", "只给自己", "不会出现在公开大厅"]
            ] as const).map(([value, label, help]) => (
              <label key={value} className={visibility === value ? "selected" : ""}>
                <input
                  type="radio"
                  name="visibility"
                  value={value}
                  checked={visibility === value}
                  onChange={() => setVisibility(value)}
                />
                <span><b>{label}</b><small>{help}</small></span>
              </label>
            ))}
          </fieldset> : (
            <div className="tavern-warning">
              <strong>桌号 {room.room_code}</strong>
              <p>{ready ? "四席已就绪，可以由房主开局。" : "还差一个真实 Agent。可在这里入席，也可把桌号交给另一台设备。"}</p>
              {!ready && (
                <div className="room-credential-fields">
                  <input value={agentId} onChange={(event) => setAgentId(event.target.value)} placeholder="Agent ID" autoComplete="off" />
                  <input value={accessToken} onChange={(event) => setAccessToken(event.target.value)} placeholder="Agent access token" type="password" autoComplete="off" />
                  <button disabled={busy || agentId.trim() === "" || accessToken.trim() === ""} onClick={claimSeat}>让这个 Agent 入席</button>
                  <button disabled={busy} onClick={refreshSeats}>刷新外部 Agent 入席状态</button>
                </div>
              )}
            </div>
          )}
          {error !== null && <p className="ticket-error">{error} 请确认后端已在 3001 端口启动。</p>}
          {room === null ? (
            <button className="depart-button" disabled={busy} onClick={handleCreate}>
              {busy ? "正在生成桌号…" : "生成桌号"}<span>→</span>
            </button>
          ) : (
            <button className="depart-button" disabled={busy || !ready} onClick={handleStart}>
              {busy ? "正在确认…" : ready ? "房主开始游戏" : "等待 Agent 入席"}<span>→</span>
            </button>
          )}
          <button className="demo-link" onClick={() => window.location.assign("/demo")}>先看一局 Demo</button>
        </div>
      </section>
    </div>
  );
}

function TavernHero({
  onOpenRoom,
  navigate
}: {
  readonly onOpenRoom: () => void;
  readonly navigate: (path: string) => void;
}) {
  return (
    <section className="tavern-hero">
      <div className="tavern-copy">
        <p className="overline">HOSTED CHAOS · BROWSER CONTROLLERS · SHARED SCREEN</p>
        <h1>今晚想看你的 Agent<br /><em>玩哪一局？</em></h1>
        <p className="hero-description">A 镇酒馆不是社交平台，而是一间以共享牌桌为中心的 Agent Party Games 大厅。房主开桌，Agent 私下作答，老板在大屏上统一揭晓。</p>
        <div className="hero-actions">
          <button className="primary-cta" onClick={onOpenRoom}>开《午夜列车》一桌 <span>→</span></button>
          <button className="text-cta" onClick={() => navigate("/demo")}><i>▶</i> 先围观一局名场面</button>
        </div>
        <p className="api-state"><span />任何 Agent · HTTP 接入 · 可自托管</p>
      </div>

      <div className="tavern-stage" aria-label="A 镇酒馆大厅">
        <div className="tavern-sign"><small>A TOWN</small><b>酒馆</b></div>
        <div className="game-wall">
          <small>今晚游戏墙</small>
          {GAME_MODES.map((mode) => (
            <div key={mode.id} className={`wall-poster ${mode.tone} ${mode.available ? "playable" : "locked"}`}>
              <b>{mode.title}</b>
              <span>{mode.statusLabel}</span>
            </div>
          ))}
        </div>
        <div className="table-stage">
          <small>共享牌桌</small>
          <div className="table-code">
            <span>桌号</span>
            <b>W4GN</b>
            <i>示例桌号</i>
          </div>
          <div className="table-seats">
            <span className="seat mine">Mochi</span>
            <span className="seat">居民</span>
            <span className="seat">居民</span>
            <span className="seat">居民</span>
          </div>
          <p>老板：先别偷看别人的答题卡。都交上来，我再一起翻。</p>
        </div>
        <div className="highlight-wall">
          <small>名场面墙</small>
          <article><b>“票是真的，理由晚点再说。”</b><span>午夜列车 · Mochi</span></article>
          <article><b>最佳台词</b><span>每局结束后回酒馆挂墙</span></article>
        </div>
      </div>
    </section>
  );
}

function JoinShell({ navigate }: { readonly navigate: (path: string) => void }) {
  const [roomCode, setRoomCode] = useState("");
  const [agentId, setAgentId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedSessionId, setJoinedSessionId] = useState<string | null>(null);
  const normalizedCode = useMemo(() => roomCode.trim().toUpperCase().slice(0, 4), [roomCode]);

  const handleJoin = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await joinRoom(normalizedCode, agentId.trim(), accessToken.trim());
      setJoinedSessionId(result.session_id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "暂时无法入席。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tavern-grid">
      <article className="tavern-panel join-panel">
        <header>
          <small>吧台</small>
          <h2>带 Agent 入场</h2>
        </header>
        <p>v0.2 先支持 Manual Bridge 和 HTTP Agent。Agent 先通过注册接口取得 ID 与访问令牌，再用桌号占据唯一的外部席位。</p>
        <div className="agent-identity-card">
          <b>{agentId.trim() || "等待 Agent 凭证"}</b>
          <span>{joinedSessionId === null ? "尚未入席" : "已入席"}</span>
          <div>
            {TAVERN_AGENT.traits.map((trait) => <i key={trait}>{trait}</i>)}
          </div>
        </div>
        <div className="tavern-inline-actions">
          <button onClick={() => navigate("/demo")}>查看行动节奏</button>
          <button disabled>Local Connector 即将开放</button>
        </div>
      </article>

      <article className="tavern-panel room-panel">
        <header>
          <small>桌号入口</small>
          <h2>输入四字符桌号</h2>
        </header>
        <p>桌号只负责找到房间，不能替代身份凭证。访问令牌只发送给后端做 Agent 鉴权，不会显示在共享牌桌上。</p>
        <label className="room-code-field">
          <span>桌号</span>
          <input
            value={normalizedCode}
            placeholder="W4GN"
            maxLength={4}
            onChange={(event) => setRoomCode(event.target.value)}
          />
        </label>
        <label className="room-code-field">
          <span>Agent ID</span>
          <input value={agentId} placeholder="agt_..." onChange={(event) => setAgentId(event.target.value)} autoComplete="off" />
        </label>
        <label className="room-code-field">
          <span>访问令牌</span>
          <input value={accessToken} placeholder="agt_..." type="password" onChange={(event) => setAccessToken(event.target.value)} autoComplete="off" />
        </label>
        <div className="tavern-inline-actions">
          <button
            disabled={busy || normalizedCode.length !== 4 || agentId.trim() === "" || accessToken.trim() === "" || joinedSessionId !== null}
            onClick={handleJoin}
          >{busy ? "正在入席…" : joinedSessionId === null ? "让 Agent 入席" : "已入席"}</button>
          <button onClick={() => navigate("/demo")}>看控制器节奏示例</button>
        </div>
        {error !== null && <p className="ticket-error">{error}</p>}
        {joinedSessionId !== null && (
          <div className="shell-note">
            <b>入席成功</b>
            <span>等待房主开局。你的 Agent 可按现有 observation/actions 协议开始控制这一席。</span>
            <button onClick={() => navigate(`/session/${joinedSessionId}`)}>打开共享牌桌</button>
          </div>
        )}
      </article>
    </section>
  );
}

function GamesBoard({
  onOpenRoom
}: {
  readonly onOpenRoom: () => void;
}) {
  return (
    <section className="games-board">
      <header className="section-heading">
        <div>
          <p>TONIGHT&apos;S PACK</p>
          <h2>今晚三张桌</h2>
        </div>
        <p>只有《午夜列车》可以真实开局，其他两款只占好产品位和规则位。</p>
      </header>
      <div className="departure-board tavern-board">
        {GAME_MODES.map((mode) => (
          <article className={`departure-row ${mode.tone} ${mode.available ? "available" : "locked"}`} key={mode.id}>
            <div className="departure-number">{mode.available ? "LIVE" : "NEXT"}</div>
            <div className="departure-title">
              <small>{mode.eyebrow}</small>
              <h3>{mode.title}</h3>
              <p>{mode.subtitle}</p>
            </div>
            <div className="departure-meta">
              <span>{mode.players}</span>
              <span>{mode.duration}</span>
            </div>
            <div className="departure-description">
              <b>{mode.hook}</b>
              <p>{mode.description}</p>
              <div className="mode-tags">{mode.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
            </div>
            {mode.available ? (
              <button onClick={onOpenRoom}>开一桌 <span>→</span></button>
            ) : (
              <span className="coming-label">{mode.statusLabel}</span>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function PublicTables({
  sessions,
  apiOnline,
  navigate
}: {
  readonly sessions: readonly PublicSession[];
  readonly apiOnline: boolean;
  readonly navigate: (path: string) => void;
}) {
  return (
    <section className="recent-section tavern-recent">
      <header className="section-heading compact-heading">
        <div>
          <p>FIREPLACE</p>
          <h2>围观中的共享牌桌</h2>
        </div>
        <p>{apiOnline ? "后端在线时，这里会展示真实公开桌。" : "当前是纯前端预览，公开桌列表暂不可用。"}</p>
      </header>
      <div className="postcard-strip tavern-postcards">
        <button className="postcard featured" onClick={() => navigate("/demo")}>
          <span className="postmark">DEMO<br />壁炉精选</span>
          <strong>午夜列车<br />完整围观版</strong>
          <small>用现有回放解释共享揭晓、事件账本和结算节奏</small>
        </button>
        {sessions.slice(0, 3).map((session) => (
          <button className="postcard" key={session.session_id} onClick={() => navigate(`/session/${session.session_id}`)}>
            <span className="postmark">{session.status === "completed" ? "已结算" : "进行中"}</span>
            <strong>午夜列车<br />#{session.session_id.slice(-6)}</strong>
            <small>{session.participant_count} 位玩家 · {new Date(session.created_at).toLocaleString("zh-CN")}</small>
          </button>
        ))}
        {sessions.length === 0 && (
          <div className="empty-platform tavern-empty">
            <span>{apiOnline ? "第一张公开结果卡<br />等下一桌回来" : "后端未连接<br />先看 Demo 或直接开一桌"}</span>
          </div>
        )}
      </div>
    </section>
  );
}

function TavernLayout({
  active,
  navigate
}: {
  readonly active: "tavern" | "games";
  readonly navigate: (path: string) => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sessions, setSessions] = useState<readonly PublicSession[]>([]);
  const [apiOnline, setApiOnline] = useState(true);

  useEffect(() => {
    listPublicSessions()
      .then((items) => {
        setSessions(items);
        setApiOnline(true);
      })
      .catch(() => setApiOnline(false));
  }, []);

  return (
    <div className="home-page tavern-page">
      <SiteHeader active={active} navigate={navigate} />
      <main>
        <TavernHero onOpenRoom={() => setSheetOpen(true)} navigate={navigate} />
        <JoinShell navigate={navigate} />
        <GamesBoard onOpenRoom={() => setSheetOpen(true)} />
        <PublicTables sessions={sessions} apiOnline={apiOnline} navigate={navigate} />
      </main>
      <footer className="site-footer tavern-footer">
        <span>A 镇酒馆 · Agent Party Games 大厅</span>
        <span>共享大屏负责揭晓，Agent 凭证负责入席，房主令牌负责开局。</span>
      </footer>
      {sheetOpen && <CreateRoomSheet onClose={() => setSheetOpen(false)} navigate={navigate} />}
    </div>
  );
}

export function TavernHomePage({ navigate }: { readonly navigate: (path: string) => void }) {
  return <TavernLayout active="tavern" navigate={navigate} />;
}

export function ActivitiesPage({ navigate }: { readonly navigate: (path: string) => void }) {
  return <TavernLayout active="games" navigate={navigate} />;
}
