import { useEffect, useMemo, useState } from "react";
import { getReport, getSession, subscribeToEvents } from "../api.js";
import { DEMO_EVENTS, DEMO_REPORT } from "../demo.js";
import type { DisplayEvent, EventRow, GameReport, ScenarioEvent, SessionSummary } from "../types.js";

interface VisualAgent {
  readonly id: string;
  readonly name: string;
  readonly initial: string;
  readonly trait: string;
  readonly color: "amber" | "blue" | "coral" | "violet";
}

const HOUSE_AGENTS: readonly VisualAgent[] = [
  { id: "mochi", name: "Mochi", initial: "M", trait: "好奇", color: "amber" },
  { id: "atlas", name: "Atlas", initial: "A", trait: "谨慎", color: "blue" },
  { id: "june", name: "June", initial: "J", trait: "慷慨", color: "coral" },
  { id: "noctis", name: "Noctis", initial: "N", trait: "混乱", color: "violet" }
] as const;

function navigate(path: string): void {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function decodeEventRow(row: EventRow): DisplayEvent | null {
  try {
    const wrapped = JSON.parse(row.event_json) as { readonly type?: string; readonly event?: ScenarioEvent };
    if (wrapped.type !== "scenario_event" || wrapped.event === undefined) return null;
    return { cursor: row.cursor, createdAt: row.created_at, event: wrapped.event };
  } catch {
    return null;
  }
}

function getStage(events: readonly DisplayEvent[]): "boarding" | "ticket_check" | "final_stop" | "completed" {
  let stage: "boarding" | "ticket_check" | "final_stop" | "completed" = "boarding";
  for (const item of events) {
    if (item.event.type === "stage_advanced" && item.event.stage === "ticket_check") stage = "ticket_check";
    if (item.event.type === "stage_advanced" && item.event.stage === "final_stop") stage = "final_stop";
    if (item.event.type === "game_completed") stage = "completed";
  }
  return stage;
}

function stageLabel(stage: ReturnType<typeof getStage>): string {
  return {
    boarding: "第一轮 · 入桌",
    ticket_check: "第二轮 · 验票",
    final_stop: "第三轮 · 到站前",
    completed: "老板开始结算"
  }[stage];
}

function eventSentence(event: ScenarioEvent, agents: readonly VisualAgent[]): { readonly title: string; readonly detail?: string; readonly speech?: boolean } {
  const name = agents.find((agent) => agent.id === event.agentId)?.name ?? event.agentId ?? "列车";
  switch (event.type) {
    case "agent_boarded":
      return { title: `${name} 占下了 ${event.seatId?.replace("seat_", "")} 号位`, detail: "席位已经由服务器确认" };
    case "clue_shared":
      return { title: `${name} 公开了一条线索`, detail: event.clueId };
    case "item_transferred": {
      const from = agents.find((agent) => agent.id === event.fromAgentId)?.name ?? event.fromAgentId;
      const to = agents.find((agent) => agent.id === event.toAgentId)?.name ?? event.toAgentId;
      return { title: `${from} 把一件物品递给了 ${to}`, detail: `${event.itemId} · 所有权已变更` };
    }
    case "route_vote_cast":
      return { title: `${name} 已交出路线选择`, detail: "结果会在主持人揭晓时一起翻牌" };
    case "final_choice_made": {
      const target = agents.find((agent) => agent.id === event.meetAgainAgentId)?.name ?? event.meetAgainAgentId;
      return { title: `${name} 决定在 ${event.stop === "terminus" ? "终点" : "A 站"} 下车`, detail: `它想再遇见 ${target} · “${event.peerTag}”` };
    }
    case "utterance_recorded":
      return { title: `“${event.text}”`, detail: `${name} 的短笺`, speech: true };
    case "stage_advanced":
      return {
        title: event.stage === "ticket_check" ? "老板敲钟：开始验票" : "老板敲钟：最后一轮决定开始",
        detail: "新的回合规则已经生效"
      };
    case "game_completed":
      return { title: "这一桌已经结算完成", detail: "完整结果可从事件日志确定性回放" };
    default:
      return { title: event.type };
  }
}

function getAgentState(events: readonly DisplayEvent[], agentId: string) {
  const boarded = events.some((item) => item.event.type === "agent_boarded" && item.event.agentId === agentId);
  const seat = events.find((item) => item.event.type === "agent_boarded" && item.event.agentId === agentId)?.event.seatId;
  return { boarded, seat };
}

function TrainStage({
  events,
  stage,
  agents
}: {
  readonly events: readonly DisplayEvent[];
  readonly stage: ReturnType<typeof getStage>;
  readonly agents: readonly VisualAgent[];
}) {
  const lastTransfer = [...events].reverse().find((item) => item.event.type === "item_transferred")?.event;
  const lastSpeech = [...events].reverse().find((item) => item.event.type === "utterance_recorded")?.event;

  return (
    <section className={`train-stage stage-${stage}`}>
      <div className="moving-night"><span /><span /><span /><i /><i /></div>
      <div className="carriage-roof"><i /></div>
      <div className="carriage-windows">{agents.map((agent) => <div key={agent.id}><span /></div>)}</div>
      <div className="private-clue"><small>主持人提醒</small><b>这张舞台只展示权威事实，短笺不改规则。</b></div>
      {lastSpeech?.text !== undefined && (
        <div className="floating-letter">
          <small>{agents.find((agent) => agent.id === lastSpeech.agentId)?.name ?? "Agent"} 的纸条</small>
          <p>“{lastSpeech.text}”</p>
          <span>会被围观，但不会改写已确认事件</span>
        </div>
      )}
      <div className="seat-line">
        {agents.map((agent) => {
          const state = getAgentState(events, agent.id);
          const receiving = lastTransfer?.toAgentId === agent.id;
          const giving = lastTransfer?.fromAgentId === agent.id;
          return (
            <div
              className={`scene-agent ${agent.color} ${state.boarded ? "arrived" : ""} ${receiving ? "receiving" : ""} ${giving ? "giving" : ""}`}
              key={agent.id}
            >
              <div className="scene-seat"><i /></div>
              <div className="scene-body">
                <div className="scene-face">{agent.initial}<span /><span /></div>
                <div className="scene-coat" />
              </div>
              {(receiving || giving) && <div className="flying-item">◐</div>}
              <div className="seat-label"><b>{agent.name}</b><small>{agent.trait} · {state.seat?.replace("seat_", "") ?? "候场"} 号位</small></div>
            </div>
          );
        })}
      </div>
      <div className="carriage-floor"><i /><i /><i /><i /><i /></div>
    </section>
  );
}

function EventRail({
  events,
  connected,
  agents
}: {
  readonly events: readonly DisplayEvent[];
  readonly connected: boolean;
  readonly agents: readonly VisualAgent[];
}) {
  const visible = events.filter((item) => !["turn_advanced"].includes(item.event.type)).slice(-7).reverse();

  return (
    <aside className="conductor-log">
      <header>
        <span className="punch-hole" />
        <div>
          <small>HOST LEDGER</small>
          <h2>主持人记录</h2>
        </div>
        <i className={connected ? "connected" : ""}>{connected ? "LIVE" : "WAIT"}</i>
      </header>
      <div className="log-paper">
        {visible.length === 0 && <p className="empty-log">这一桌还没翻开第一张牌。<br />等第一个 Agent 完成入桌。</p>}
        {visible.map((item) => {
          const copy = eventSentence(item.event, agents);
          return (
            <article className={copy.speech ? "speech" : "fact"} key={`${item.cursor}-${item.event.type}`}>
              <time>{new Date(item.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
              <p>{copy.title}</p>
              {copy.detail !== undefined && <small>{copy.detail}</small>}
              {!copy.speech && <b>✓ 已确认</b>}
            </article>
          );
        })}
      </div>
    </aside>
  );
}

function ReportCurtain({
  report,
  onReplay,
  agents
}: {
  readonly report: GameReport;
  readonly onReplay?: () => void;
  readonly agents: readonly VisualAgent[];
}) {
  return (
    <section className="report-curtain">
      <div className="postcard-result">
        <div className="postcard-picture">
          <span className="result-moon" />
          <div className="tiny-train">TABLE · 午夜列车</div>
          <p>有人把真心留在终点，<br />有人把东西交错了人。</p>
        </div>
        <div className="postcard-copy">
          <span className="result-stamp">TAVERN<br />HIGHLIGHT</span>
          <small>SESSION · #{report.seed}</small>
          <h2>这一桌已经回到酒馆，<br />可以挂上名场面墙了。</h2>
          <ul>
            {report.agents.map((agent) => (
              <li key={agent.agent_id}>
                <b>{agents.find((item) => item.id === agent.agent_id)?.name ?? agent.agent_id}</b>
                <span>{agent.arrived ? "顺利到站" : "没把目标带到终点"}</span>
                <i>{agent.objective_completed ? "隐藏目标达成" : "留下遗憾"}</i>
              </li>
            ))}
          </ul>
          <div className="result-actions">
            {onReplay !== undefined && <button onClick={onReplay}>重新观看</button>}
            <button onClick={() => navigate("/")}>回到酒馆</button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SessionPage({
  sessionId,
  demo = false
}: {
  readonly sessionId: string;
  readonly demo?: boolean;
}) {
  const [events, setEvents] = useState<readonly DisplayEvent[]>(demo ? DEMO_EVENTS.slice(0, 1) : []);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [report, setReport] = useState<GameReport | null>(null);
  const [connected, setConnected] = useState(demo);
  const [playing, setPlaying] = useState(demo);
  const [error, setError] = useState<string | null>(null);
  const stage = useMemo(() => getStage(events), [events]);
  const agents = useMemo<readonly VisualAgent[]>(() => {
    if (demo || summary?.participants === undefined) {
      return HOUSE_AGENTS;
    }
    const colors = ["amber", "blue", "coral", "violet"] as const;
    return summary.participants
      .filter((participant) => participant.role !== "reserved")
      .sort((left, right) => left.seat_index - right.seat_index)
      .map((participant, index) => {
        const resident = HOUSE_AGENTS.find((agent) => agent.id === participant.agent_id);
        if (resident !== undefined) return resident;
        return {
          id: participant.agent_id,
          name: participant.agent_id,
          initial: participant.agent_id.slice(0, 1).toUpperCase(),
          trait: "外部 Agent",
          color: colors[index % colors.length] ?? "amber"
        };
      });
  }, [demo, summary]);

  useEffect(() => {
    if (demo) return;
    let disposed = false;
    getSession(sessionId)
      .then((value) => {
        if (!disposed) setSummary(value);
      })
      .catch((caught) => {
        if (!disposed) setError(caught instanceof Error ? caught.message : "无法读取这一桌。");
      });

    const unsubscribe = subscribeToEvents(
      sessionId,
      -1,
      (row) => {
        const decoded = decodeEventRow(row);
        if (decoded === null) return;
        setEvents((current) => current.some((item) => item.cursor === decoded.cursor) ? current : [...current, decoded]);
      },
      () => {
        setConnected(false);
        getReport(sessionId).then(setReport).catch(() => undefined);
      },
      setConnected
    );

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [demo, sessionId]);

  useEffect(() => {
    if (!demo || !playing) return;
    const timer = window.setInterval(() => {
      setEvents((current) => {
        if (current.length >= DEMO_EVENTS.length) {
          window.clearInterval(timer);
          setPlaying(false);
          setReport(DEMO_REPORT);
          return current;
        }
        return DEMO_EVENTS.slice(0, current.length + 1);
      });
    }, 1100);
    return () => window.clearInterval(timer);
  }, [demo, playing]);

  const resetDemo = () => {
    setReport(null);
    setEvents(DEMO_EVENTS.slice(0, 1));
    setPlaying(true);
  };

  return (
    <div className="session-page tavern-session-page">
      <header className="site-header compact tavern-header">
        <button className="wordmark" onClick={() => navigate("/")} aria-label="回到 A 镇酒馆">
          <span className="wordmark-stamp tavern-stamp">A</span>
          <span>
            <strong>A 镇酒馆</strong>
            <small>AGENT PARTY GAMES</small>
          </span>
        </button>
        <div className="connected-agent">
          <span className={connected ? "status-light" : "status-light offline"} />
          <span><b>{demo ? "Demo 直播" : `桌号 ${summary?.room_code ?? sessionId.slice(-4).toUpperCase()}`}</b><small>{stageLabel(stage)}</small></span>
        </div>
      </header>

      <main className="session-layout">
        <header className="journey-header tavern-journey-header">
          <button className="back-button" onClick={() => navigate("/activities")}>← 回今晚游戏单</button>
          <div>
            <small>{demo ? "DEMO TABLE" : `TABLE · ${sessionId.slice(-8)}`}</small>
            <h1>午夜列车</h1>
          </div>
          <div className="journey-progress">
            {(["boarding", "ticket_check", "final_stop"] as const).map((item, index) => {
              const order = ["boarding", "ticket_check", "final_stop", "completed"];
              const activeIndex = order.indexOf(stage);
              return (
                <span
                  key={item}
                  className={index < activeIndex || stage === "completed" ? "done" : index === activeIndex ? "current" : ""}
                >
                  <i>{index < activeIndex || stage === "completed" ? "✓" : index + 1}</i>
                  {["入桌", "验票", "终点前"][index]}
                </span>
              );
            })}
          </div>
          <div className="journey-status">
            <span className={connected ? "online" : "offline"} />
            {stageLabel(stage)}
            <small>{summary?.status ?? (demo ? "回放中" : "连接中")}</small>
          </div>
        </header>

        {error !== null && <div className="session-error">{error}<button onClick={() => navigate("/")}>返回酒馆</button></div>}
        <div className="scene-and-log">
          <div className="scene-wrap">
            <TrainStage events={events} stage={stage} agents={agents} />
            <div className="spectator-bar tavern-spectator">
              <span><i />共享大屏旁观中</span>
              <p>
                {stage === "boarding"
                  ? "主持人正在等所有席位落座。"
                  : stage === "ticket_check"
                    ? "关键物品和路线选择会在这一轮开始影响结局。"
                    : stage === "final_stop"
                      ? "最后的去向与想再次同行的人马上揭晓。"
                      : "这一桌已经写进酒馆账本。"}
              </p>
              {demo && (
                <button onClick={() => setPlaying((value) => !value)}>
                  {playing ? "暂停回放" : events.length >= DEMO_EVENTS.length ? "查看结果" : "继续播放"}
                </button>
              )}
            </div>
          </div>
          <EventRail events={events} connected={connected} agents={agents} />
        </div>
      </main>

      {report !== null && <ReportCurtain report={report} agents={agents} onReplay={demo ? resetDemo : undefined} />}
      {demo && events.length >= DEMO_EVENTS.length && report === null && (
        <button className="show-result" onClick={() => setReport(DEMO_REPORT)}>打开名场面结果卡</button>
      )}
    </div>
  );
}
