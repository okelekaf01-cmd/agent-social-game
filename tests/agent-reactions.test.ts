import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentRepo, CommunicationRepo, EventLog, SessionRepo, getInMemoryDb, type Clock } from "@fieldtrip/infrastructure";
import { TableCommunication, createSession, startSession, tableGameView, loadTableGame } from "@fieldtrip/application";
import type { ReactionDelivery, ReactionTask, TableMessage } from "@fieldtrip/protocol";
import { buildApp } from "../apps/server/src/app.js";

describe("Agent reaction windows", () => {
  let db: ReturnType<typeof getInMemoryDb>;
  let epoch: number;
  let clock: Clock;
  let repo: CommunicationRepo;
  let sessions: SessionRepo;
  let events: EventLog;
  let communication: TableCommunication;
  let sessionId: string;
  const advance = (ms: number) => { epoch += ms; };
  const taskFor = (agentId: string) => communication.deliveries(agentId)[0]!.task;
  const copyTask = (template: ReactionTask, id: string) => {
    const message = repo.message(template.message_id)!;
    const task = { ...template, id, message_id: `message:${id}` };
    repo.insertMessage({ ...message, id: task.message_id, idempotency_key: id, stage: `fixture:${id}` });
    repo.insertTask(task);
    return task;
  };

  beforeEach(() => {
    epoch = Date.parse("2026-10-11T00:00:00.000Z");
    clock = { nowISO: () => new Date(epoch).toISOString(), epochMs: () => epoch };
    db = getInMemoryDb();
    repo = new CommunicationRepo(db);
    sessions = new SessionRepo(db, clock);
    events = new EventLog(db, clock);
    const agents = new AgentRepo(db, clock);
    const room = createSession(sessions, agents, clock, "texas-holdem", "public");
    sessionId = room.session_id;
    startSession(sessions, agents, sessionId, room.host_token);
    communication = new TableCommunication(repo, sessions, events, clock);
  });
  afterEach(() => db.close());

  it("allows claiming after the old ten-second cutoff and gives a full execution window", () => {
    communication.shout(sessionId, "mochi", "opening", "有人想看翻牌吗？");
    const queued = taskFor("atlas");
    expect(Date.parse(queued.deadline) - epoch).toBe(60_000);
    advance(20_000);
    const claimed = communication.claim(queued.id, "atlas").task;
    expect(claimed.status).toBe("running");
    expect(Date.parse(claimed.deadline) - epoch).toBe(60_000);
    advance(55_000); // Past the queue deadline, still inside the claimed window.
    const rawReply = "  我想看。\n不过先让筹码说话！  ";
    const finished = communication.finish(queued.id, "atlas", "reply", rawReply);
    expect(finished.status).toBe("replied");
    expect(repo.byKey(sessionId, "atlas", `reaction:${queued.id}`)!.text).toBe(rawReply);
    expect(tableGameView(sessions, events, sessionId).feed.find((item) => item.type === "reply")!.text).toBe(rawReply);
    expect(sessions.findById(sessionId)!.revision).toBe(0);
  });

  it("keeps repeated claims idempotent instead of renewing the execution deadline", () => {
    communication.shout(sessionId, "mochi", "opening", "先看看。");
    const first = communication.claim(taskFor("atlas").id, "atlas").task;
    const eventCount = events.all(sessionId).length;
    advance(45_000);
    expect(communication.claim(first.id, "atlas").task).toEqual(first);
    expect(events.all(sessionId)).toHaveLength(eventCount);
    advance(15_000);
    expect(() => communication.claim(first.id, "atlas")).toThrow(/expired/);
    expect(() => communication.finish(first.id, "atlas", "silent")).toThrow(/expired/);
    expect(repo.task(first.id)!.deadline).toBe(first.deadline);
  });

  it("expires unclaimed tasks at the queue deadline without advancing play", () => {
    communication.shout(sessionId, "mochi", "opening", "慢慢想。");
    const queued = taskFor("atlas");
    advance(59_999);
    expect(taskFor("atlas").id).toBe(queued.id);
    advance(1);
    expect(communication.deliveries("atlas")).toEqual([]);
    expect(repo.tasksForSession(sessionId).every((task) => task.status === "expired")).toBe(true);
    expect(() => communication.claim(queued.id, "atlas")).toThrow(/expired/);
    expect(sessions.findById(sessionId)!.revision).toBe(0);
  });

  it("keeps an in-flight reply after settlement and closes conversation at the persisted deadline", () => {
    communication.shout(sessionId, "mochi", "opening", "还没结束呢。");
    const running = communication.claim(taskFor("atlas").id, "atlas").task;
    sessions.updateStatus(sessionId, "completed");
    communication.expire();
    expect(repo.task(running.id)!.status).toBe('running');
    expect(communication.finish(running.id, 'atlas', 'reply', '这手打得漂亮。').status).toBe('replied');
    advance(80_000);
    communication.shout(sessionId, 'june', 'late', '下局再见。');
    const late = communication.claim(taskFor('atlas').id, 'atlas').task;
    expect(Date.parse(late.deadline) - epoch).toBe(10_000);
    advance(10_000);
    expect(() => communication.finish(late.id, 'atlas', 'reply', '窗口已结束')).toThrow(/expired/);
    expect(() => communication.shout(sessionId, 'sage', 'closed', '再见')).toThrow(/closed/);
    expect(sessions.findById(sessionId)!.revision).toBe(0);

  });

  it.each(["queued", "running"] as const)("expires an overdue %s task after the first hundred valid pending tasks", (status) => {
    communication.shout(sessionId, "mochi", "bulk", "还有人没回答？");
    const template = taskFor("atlas");
    for (let i = 0; i < 95; i++) copyTask(template, `valid-${i}`);
    const target = copyTask({ ...template, status, deadline: new Date(epoch + 10_000).toISOString() }, "overdue-tail");
    expect(repo.tasksForSession(sessionId)).toHaveLength(101);
    expect(repo.pending()).toHaveLength(100); // Delivery/worker batches remain bounded.
    expect(repo.pending().some((task) => task.id === target.id)).toBe(false);
    advance(10_001);
    if (status === "running") expect(() => communication.finish(target.id, "atlas", "silent")).toThrow(/expired/);
    expect(() => communication.claim(target.id, "atlas")).toThrow(/expired/);
    expect(() => communication.finish(target.id, "atlas", "silent")).toThrow(/expired/);
    expect(repo.task(target.id)!.status).toBe("expired");
    expect(repo.pending()).toHaveLength(100);
  });

  it.each(["queued", "running"] as const)("expires a %s task from an ended session beyond the first hundred active tasks", (status) => {
    communication.shout(sessionId, "mochi", "bulk", "这桌还在进行。");
    const template = taskFor("atlas");
    for (let i = 0; i < 95; i++) copyTask(template, `valid-${i}`);
    const agents = new AgentRepo(db, clock);
    const other = createSession(sessions, agents, clock, "texas-holdem", "public");
    startSession(sessions, agents, other.session_id, other.host_token);
    communication.shout(other.session_id, "mochi", "ending", "这桌要结束了。");
    const target = repo.tasksForSession(other.session_id).find((task) => task.agent_id === "atlas")!;
    if (status === "running") repo.updateTask(target.id, "running", clock.nowISO());
    expect(repo.pending().some((task) => task.id === target.id)).toBe(false);
    sessions.updateStatus(other.session_id, "completed");
    db.prepare("UPDATE sessions SET completed_at = ? WHERE id = ?").run(new Date(epoch - 90_000).toISOString(), other.session_id);
    if (status === "running") expect(() => communication.finish(target.id, "atlas", "silent")).toThrow(/expired/);
    expect(() => communication.claim(target.id, "atlas")).toThrow(/expired/);
    expect(() => communication.finish(target.id, "atlas", "silent")).toThrow(/expired/);
    expect(repo.tasksForSession(other.session_id).every((task) => task.status === "expired")).toBe(true);
    expect(repo.pending()).toHaveLength(100);
    expect(repo.tasksForSession(sessionId).every((task) => task.status === "queued")).toBe(true);
  });

  it('lets eliminated wolves and villagers speak after settlement, with no recursive tasks or changes to results', ()=> {
    const agents=new AgentRepo(db,clock), room=createSession(sessions,agents,clock,'werewolf','public');
    startSession(sessions,agents,room.session_id,room.host_token);
    const stored=loadTableGame(sessions,room.session_id);
    if(stored.scenario.kind!=='werewolf') throw new Error('wolf fixture');
    stored.scenario.stage='completed'; stored.scenario.winner='village'; stored.scenario.players[0]!.alive=false;
    db.prepare("UPDATE sessions SET state_json=?, status='completed', completed_at=? WHERE id=?").run(JSON.stringify(stored),clock.nowISO(),room.session_id);
    const before=sessions.findById(room.session_id)!.state_json;
    const message=communication.shout(room.session_id,'mochi','post','终于可以说出身份了。');
    expect(repo.tasksForSession(room.session_id)).toHaveLength(8);
    expect(()=>communication.shout(room.session_id,'mochi','again','再说一句')).toThrow(/once per stage/);
    expect(communication.shout(room.session_id,'mochi','post','终于可以说出身份了。').id).toBe(message.id);
    const task=repo.tasksForSession(room.session_id).find(t=>t.agent_id==='atlas')!;
    communication.claim(task.id,'atlas'); communication.finish(task.id,'atlas','reply','原来如此。');
    expect(repo.tasksForSession(room.session_id)).toHaveLength(8);
    expect(sessions.findById(room.session_id)!.state_json).toBe(before);
    advance(90_000); expect(()=>communication.shout(room.session_id,'june','closed','再见')).toThrow(/closed/);
  });
  it("enforces task ownership and seat permissions", () => {
    communication.shout(sessionId, "mochi", "opening", "只发给桌上的朋友。");
    const task = taskFor("atlas");
    expect(() => communication.claim(task.id, "june")).toThrow(/another Agent/);
    communication.claim(task.id, "atlas");
    expect(() => communication.finish(task.id, "june", "reply", "冒名回复")).toThrow(/another Agent/);
    expect(communication.deliveries("outside")).toEqual([]);
    expect(() => communication.shout(sessionId, "outside", "outside", "路过")).toThrow(/not seated/);
    expect(repo.task(task.id)!.status).toBe("running");
  });

  it("retries identical replies and silence without duplicate messages or recursive wake-ups", () => {
    communication.shout(sessionId, "mochi", "opening", "大家随意。");
    const replyTask = taskFor("atlas");
    const silentTask = taskFor("june");
    communication.claim(replyTask.id, "atlas");
    communication.claim(silentTask.id, "june");
    const reply = communication.finish(replyTask.id, "atlas", "reply", "我就随意了——\n看牌！");
    const silent = communication.finish(silentTask.id, "june", "silent");
    const eventCount = events.all(sessionId).length;
    advance(120_000);
    sessions.updateStatus(sessionId, "completed");
    communication.expire();
    const afterExpiry = events.all(sessionId).length;
    expect(afterExpiry).toBeGreaterThan(eventCount);
    expect(communication.finish(replyTask.id, "atlas", "reply", "我就随意了——\n看牌！")).toEqual(reply);
    expect(communication.finish(silentTask.id, "june", "silent")).toEqual(silent);
    expect(events.all(sessionId)).toHaveLength(afterExpiry);
    expect(repo.tasksForSession(sessionId)).toHaveLength(5);
    expect(tableGameView(sessions, events, sessionId).feed.filter((item) => item.type === "reply")).toHaveLength(1);
    expect(() => communication.finish(replyTask.id, "atlas", "reply", "另一句话")).toThrow(/different result/);
    expect(() => communication.finish(silentTask.id, "june", "reply", "改口")).toThrow(/different result/);
  });

  it("supports independent queue and execution windows with an injected clock", () => {
    communication = new TableCommunication(repo, sessions, events, clock, undefined, {
      queuedWindowMs: 30_000, executionWindowMs: 90_000,
    });
    communication.shout(sessionId, "mochi", "opening", "想久一点也行。");
    const queued = taskFor("atlas");
    expect(Date.parse(queued.deadline) - epoch).toBe(30_000);
    advance(25_000);
    const claimed = communication.claim(queued.id, "atlas").task;
    expect(Date.parse(claimed.deadline) - epoch).toBe(90_000);
    advance(75_000);
    expect(communication.finish(queued.id, "atlas", "silent").status).toBe("silent");
  });

  it("preserves shout wording while enforcing raw length, nonblank content and stage quotas", () => {
    const raw = "  嗨！\n今天靠直觉。  ";
    const message = communication.shout(sessionId, "mochi", "raw", raw);
    expect(message.text).toBe(raw);
    expect(communication.shout(sessionId, "mochi", "raw", raw)).toEqual(message);
    expect(() => communication.shout(sessionId, "mochi", "raw", raw.trim())).toThrow(/different content/);
    expect(() => communication.shout(sessionId, "mochi", "second", "再来一句")).toThrow(/once per stage/);
    expect(() => communication.shout(sessionId, "atlas", "blank", " \n\t ")).toThrow(/1–80/);
    expect(() => communication.shout(sessionId, "atlas", "long", `${"字".repeat(80)} `)).toThrow(/1–80/);
    expect(repo.tasksForSession(sessionId)).toHaveLength(5);
  });
});

describe("Agent speech HTTP contract", () => {
  it("passes model-authored shout and reply text unchanged into the public feed", async () => {
    const built = buildApp(getInMemoryDb(), { logger: false });
    try {
      await built.app.ready();
      const room = createSession(built.deps.sessionRepo, built.deps.agentRepo, built.deps.clock, "texas-holdem", "public");
      startSession(built.deps.sessionRepo, built.deps.agentRepo, room.session_id, room.host_token);
      const auth = (id: string) => ({ authorization: `Bearer house_${id}` });
      const text = "  你说你的，\n我按自己的想法来。  ";
      const shout = await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/messages`,
        headers: auth("mochi"), payload: { idempotency_key: "http-raw", text } });
      expect(shout.statusCode).toBe(201);
      expect(shout.json<TableMessage>().text).toBe(text);
      const delivery = (await built.app.inject({ method: "GET", url: "/v1/agents/me/reactions", headers: auth("atlas") })).json<ReactionDelivery[]>()[0]!;
      expect(delivery.untrusted_message.text).toBe(text);
      await built.app.inject({ method: "POST", url: `/v1/reactions/${delivery.task.id}/claim`, headers: auth("atlas") });
      const reply = "\n收到～\n但我还想看看。 ";
      const finish = await built.app.inject({ method: "POST", url: `/v1/reactions/${delivery.task.id}/result`, headers: auth("atlas"),
        payload: { choice: "reply", text: reply } });
      expect(finish.statusCode).toBe(200);
      expect(tableGameView(built.deps.sessionRepo, built.deps.eventLog, room.session_id).feed.filter((item) => item.type === "shout" || item.type === "reply").map((item) => item.text)).toEqual([text, reply]);
      for (const invalid of [" \n ", `${"字".repeat(80)} `]) {
        expect((await built.app.inject({ method: "POST", url: `/v1/sessions/${room.session_id}/messages`, headers: auth("june"),
          payload: { idempotency_key: "invalid", text: invalid } })).statusCode).toBe(400);
        expect((await built.app.inject({ method: "POST", url: `/v1/reactions/${delivery.task.id}/result`, headers: auth("atlas"),
          payload: { choice: "reply", text: invalid } })).statusCode).toBe(400);
      }
    } finally {
      await built.app.close();
      built.deps.db.close();
    }
  });
});
