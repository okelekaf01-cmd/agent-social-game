import { describe, expect, it, vi } from "vitest";
import Database from "better-sqlite3";
import { actPoker, actWerewolf, bestHand, compareHands, createPoker, createWerewolf, HOUSE_PLAYERS, observeGame, pokerView, settlePoker, werewolfView, type GameState, type WolfState } from "../packages/scenarios/table-games/src/index.js";
import { chooseGameIntent, createSession, startSession, loadTableGame, submitTableGameAction, tableGameView, tableGameObservation, handleTimeouts } from "@fieldtrip/application";
import { getInMemoryDb } from "@fieldtrip/infrastructure";
import { buildApp } from "../apps/server/src/app.js";
import { runTableGameCycle } from "../apps/server/src/workers/table-game-runner.js";
const card = (rank: number, suit = 0) => suit * 13 + rank - 2;
const actor = (s: GameState) => s.kind === "texas-holdem" ? s.players[s.actorIndex]!.id : s.queue[0]!;

describe("Texas Hold'em rules", () => {
  it("ranks every category, wheel straights, kickers and the best five of seven", () => {
    const hands = [
      [card(14),card(11,1),card(8,2),card(6,3),card(2)],
      [card(14),card(14,1),card(8,2),card(6,3),card(2)],
      [card(14),card(14,1),card(8,2),card(8,3),card(2)],
      [card(14),card(14,1),card(14,2),card(8,3),card(2)],
      [card(14),card(5,1),card(4,2),card(3,3),card(2)],
      [card(14),card(11),card(8),card(6),card(2)],
      [card(14),card(14,1),card(14,2),card(8,3),card(8)],
      [card(14),card(14,1),card(14,2),card(14,3),card(8)],
      [card(14),card(13),card(12),card(11),card(10)],
    ];
    hands.forEach((hand, category) => expect(bestHand(hand)[0]).toBe(category));
    expect(bestHand([...hands[8]!, card(2,1),card(3,1)])).toEqual([8,14]);
    expect(compareHands([1,14,13,10,2], [1,14,12,11,10])).toBeGreaterThan(0);
    expect(() => bestHand([0,0,1,2,3])).toThrow();
  });
  it("enforces turn, check, minimum raise and big blind's option", () => {
    let s = createPoker(HOUSE_PLAYERS.slice(0,6), 1);
    expect(() => actPoker(s, s.players[(s.actorIndex+1)%6]!.id, {type:"call"})).toThrow();
    expect(() => actPoker(s, actor(s), {type:"check"})).toThrow();
    expect(() => actPoker(s, actor(s), {type:"raise",amount:21})).toThrow();
    for (let i=0;i<5;i++) s = actPoker(s, actor(s), {type:"call"}).state;
    expect(s.stage).toBe("preflop");
    expect(s.players[s.actorIndex]!.action).toBe("大盲 20");
    s = actPoker(s, actor(s), {type:"check"}).state;
    expect(s.stage).toBe("flop"); expect(s.board).toHaveLength(3);
    expect(s.actorIndex).toBe((s.dealer+1)%6);
  });
  it("does not reopen a full raise after one short all-in; cumulative short raises reopen it", () => {
    let s = createPoker(HOUSE_PLAYERS.slice(0,4),0);
    s.highBet=100; s.minRaise=100; s.actorIndex=1; s.pending=s.players.map(p=>p.id);
    s.players.forEach(p=>{p.bet=100;p.actedAtBet=100;});
    s.players[1]!.stack=50; s.players[1]!.actedAtBet=null;
    s = actPoker(s, actor(s), {type:"all_in"}).state;
    s.actorIndex=0;
    expect(observeGame(s, actor(s)).canRaise).toBe(false);
    expect(() => actPoker(s, actor(s), {type:"raise",amount:250})).toThrow();
    s.actorIndex=2; s.players[2]!.actedAtBet=null; s.players[2]!.stack=100;
    s = actPoker(s,actor(s),{type:"all_in"}).state; s.actorIndex=0;
    expect(observeGame(s,actor(s)).canRaise).toBe(true);
  });
  it("settles separate main/side pots and returns uncalled excess", () => {
    const s = createPoker(HOUSE_PLAYERS.slice(0,3),0);
    s.board=[card(2),card(3),card(4),card(9,1),card(11,2)];
    s.players[0]!.hole=[card(14,3),card(5,3)]; // straight
    s.players[1]!.hole=[card(11),card(11,1)]; // trips
    s.players[2]!.hole=[card(9),card(9,3)]; // lower trips
    [100,200,300].forEach((n,i)=>{s.players[i]!.contributed=n;s.players[i]!.stack=1000-n;});
    settlePoker(s,true);
    expect(s.pots.map(p=>p.amount)).toEqual([300,200]);
    expect(s.players.map(p=>p.stack)).toEqual([1200,1000,800]);
    expect(s.players.reduce((n,p)=>n+p.stack,0)).toBe(3000);
  });
  it("splits ties and awards an odd chip clockwise from the button; never reveals folded cards", () => {
    const s = createPoker(HOUSE_PLAYERS.slice(0,3),0);
    s.board=[card(10),card(11),card(12),card(13),card(14)];
    s.players.forEach((p,i)=>{p.hole=[card(2+i,1),card(6+i,2)];});
    s.players.forEach(p=>{p.contributed=101;p.stack=899;}); s.players[2]!.folded=true;
    settlePoker(s,true);
    expect(s.players.map(p=>p.stack)).toEqual([1050,1051,899]);
    expect(pokerView(s).players[2]!.hole).toBeUndefined();
    expect(pokerView(s).players[0]!.handName).toBe("同花顺");
  });
  it("runs all-in boards to showdown and preserves chips through 120 seeded games", () => {
    for(let seed=0;seed<120;seed++) {
      let s=createPoker(HOUSE_PLAYERS.slice(0,6),seed); let steps=0;
      while(s.stage!=="completed" && steps<100) {
        const id=actor(s); const o=observeGame(s,id);
        const intent=seed%3===0 && o.allowedActions.includes("all_in") ? {type:"all_in" as const} : chooseGameIntent(o,steps);
        s=actPoker(s,id,intent as Parameters<typeof actPoker>[2]).state; steps++;
        expect(s.players.every(p=>p.stack>=0)).toBe(true);
        expect(new Set([...s.deck,...s.board,...s.players.flatMap(p=>p.hole)]).size).toBe(s.deck.length+s.board.length+12);
        expect(s.players.reduce((n,p)=>n+p.stack+(s.stage==="completed"?0:p.contributed),0)).toBe(6000);
      }
      expect(s.stage).toBe("completed"); expect(steps).toBeLessThan(100);
    }
  });
});

describe("Nine-seat werewolf rules", () => {
  const find = (s:WolfState,role:string)=>s.players.find(p=>p.role===role)!;
  it("assigns the exact roster and keeps night identities, findings and choices private", () => {
    const s=createWerewolf(HOUSE_PLAYERS,10);
    expect(s.players.filter(p=>p.role==="wolf")).toHaveLength(3);
    expect(s.players.filter(p=>p.role==="villager")).toHaveLength(3);
    const publicView=werewolfView(s);
    expect(publicView.actorId).toBeNull(); expect(publicView.players.every(p=>p.role===undefined)).toBe(true);
    const villager=observeGame(s,find(s,"villager").id);
    expect(villager.targets).toEqual([]); expect(villager.teammates).toBeUndefined(); expect(villager.findings).toBeUndefined();
    expect(observeGame(s,find(s,"wolf").id).teammates).toHaveLength(3);
    const outcome=actWerewolf(s,actor(s),{type:"wolf_kill",targetId:find(s,"seer").id});
    expect(outcome.feed).toEqual([]); expect(outcome.state).not.toEqual(s);
    expect(s.kills).toEqual({});
  });
  it("validates witch stock, one potion per night, no self-save and poisoned hunter", () => {
    const s=createWerewolf(HOUSE_PLAYERS,2); const witch=find(s,"witch"); const hunter=find(s,"hunter");
    s.nightStep="witch";s.queue=[witch.id];s.victimId=witch.id;
    expect(()=>actWerewolf(s,witch.id,{type:"witch",save:true,poisonId:null})).toThrow();
    s.victimId=hunter.id;
    expect(()=>actWerewolf(s,witch.id,{type:"witch",save:true,poisonId:hunter.id})).toThrow();
    const outcome=actWerewolf(s,witch.id,{type:"witch",save:false,poisonId:hunter.id});
    expect(outcome.state.players.find(p=>p.id===hunter.id)!.alive).toBe(false);
    expect(outcome.state.stage).not.toBe("hunter"); expect(outcome.state.poison).toBe(false);
  });
  it("allows hunter shot before the victory check", () => {
    const s=createWerewolf(HOUSE_PLAYERS,3);const hunter=find(s,"hunter");const witch=find(s,"witch");
    s.nightStep="witch";s.queue=[witch.id];s.victimId=hunter.id;
    let next=actWerewolf(s,witch.id,{type:"witch",save:false,poisonId:null}).state;
    expect(next.stage).toBe("hunter"); expect(next.queue).toEqual([hunter.id]);
    const target=find(next,"wolf").id;
    next=actWerewolf(next,hunter.id,{type:"shoot",targetId:target}).state;
    expect(next.players.find(p=>p.id===target)!.alive).toBe(false);expect(next.stage).toBe("speech");
  });
  it("publishes ballots only after tally and resolves ties with PK, excluding tied voters", () => {
    let s=createWerewolf(HOUSE_PLAYERS,1);s.stage="vote";s.queue=s.players.map(p=>p.id);
    const ids=s.queue.slice();
    const targets=[ids[1]!,ids[0]!,ids[0]!,ids[1]!,null,null,null,null,null];
    for(let i=0;i<ids.length;i++) {s=actWerewolf(s,actor(s),{type:"vote",targetId:targets[i]!}).state;if(i<8)expect(werewolfView(s).votes).toEqual({});}
    expect(s.stage).toBe("pk_speech"); expect(s.queue).toEqual(ids.slice(0,2));
    s=actWerewolf(s,actor(s),{type:"speak",text:"我的解释。"}).state;
    s=actWerewolf(s,actor(s),{type:"speak",text:"我的解释。"}).state;
    expect(s.stage).toBe("pk_vote");expect(s.queue).toHaveLength(7);
    expect(()=>actWerewolf(s,actor(s),{type:"vote",targetId:ids[3]!})).toThrow();
    while(s.stage==="pk_vote")s=actWerewolf(s,actor(s),{type:"vote",targetId:null}).state;
    expect(s.stage).toBe("night");expect(s.day).toBe(2);
  });
  it("completes 80 seeded games using only each actor's observation", () => {
    for(let seed=0;seed<80;seed++) {
      let s=createWerewolf(HOUSE_PLAYERS,seed);let steps=0;
      while(s.stage!=="completed" && steps<400) {s=actWerewolf(s,actor(s),chooseGameIntent(observeGame(s,actor(s)),steps) as Parameters<typeof actWerewolf>[2]).state;steps++;}
      expect(s.stage).toBe("completed");expect(s.winner).not.toBeNull();expect(werewolfView(s).players.every(p=>p.role)).toBe(true);
    }
  });
});

describe("Integrated game sessions", () => {
  it("wakes eight werewolf recipients during daylight and expires unfinished reactions at night", async () => {
    const built=buildApp(getInMemoryDb(),{logger:false});
    try {
      const room=createSession(built.deps.sessionRepo,built.deps.agentRepo,built.deps.clock,"werewolf","public");startSession(built.deps.sessionRepo,built.deps.agentRepo,room.session_id,room.host_token);
      let stored=loadTableGame(built.deps.sessionRepo,room.session_id);
      const advance=()=>{const id=actor(stored.scenario);submitTableGameAction(built.deps.sessionRepo,built.deps.eventLog,built.deps.clock,room.session_id,id,`test:${stored.revision}`,stored.revision,chooseGameIntent(observeGame(stored.scenario,id),stored.revision,true));stored=loadTableGame(built.deps.sessionRepo,room.session_id);};
      while(stored.scenario.stage==="night")advance();
      const revision=stored.revision;
      built.deps.communication.shout(room.session_id,"mochi","day-shout","先别急着投票。");
      expect(built.deps.communicationRepo.pending()).toHaveLength(8);expect(loadTableGame(built.deps.sessionRepo,room.session_id).revision).toBe(revision);
      while(loadTableGame(built.deps.sessionRepo,room.session_id).scenario.stage!=="night")advance();
      built.deps.communication.expire();expect(built.deps.communicationRepo.pending()).toHaveLength(0);
      expect(built.deps.communicationRepo.tasksForSession(room.session_id).every(t=>t.status==="expired")).toBe(true);
    }finally{await built.app.close();built.deps.db.close();}
  });
  it.each(["texas-holdem","werewolf"])("runs %s through real HTTP contracts, durable frames, replay and shouting", async (scene) => {
    const built=buildApp(getInMemoryDb(),{logger:false});await built.app.ready();
    try {
      const room=(await built.app.inject({method:"POST",url:"/v1/sessions",payload:{scene,visibility:"public"}})).json();
      expect(room.seat_capacity).toBe(scene==="werewolf"?9:6);
      expect((await built.app.inject({method:"POST",url:`/v1/sessions/${room.session_id}/start`,payload:{host_token:room.host_token}})).statusCode).toBe(200);
      const initial=loadTableGame(built.deps.sessionRepo,room.session_id);const firstActor=actor(initial.scenario);
      const posted=await built.app.inject({method:"POST",url:`/v1/sessions/${room.session_id}/actions`,headers:{authorization:`Bearer house_${firstActor}`},payload:{idempotency_key:"http-first-action",expected_revision:0,intent:chooseGameIntent(observeGame(initial.scenario,firstActor),0)}});
      expect(posted.statusCode).toBe(200);expect(posted.json().accepted).toBe(true);
      let steps=0;
      while(built.deps.sessionRepo.findById(room.session_id)!.status!=="completed" && steps<500) {runTableGameCycle(built.deps);steps++;}
      expect(steps).toBeLessThan(500);
      const view=tableGameView(built.deps.sessionRepo,built.deps.eventLog,room.session_id);
      expect(view.stage).toBe("completed");expect(view.feed.length).toBeGreaterThan(10);
      expect(tableGameView(built.deps.sessionRepo,built.deps.eventLog,room.session_id,view.latestCursor)).toEqual(view);
      const first=tableGameView(built.deps.sessionRepo,built.deps.eventLog,room.session_id,view.actionCursors[0]);
      expect(first.players.every(p=>!p.hole&&!p.role)).toBe(true);
      const report=await built.app.inject({method:"GET",url:`/v1/sessions/${room.session_id}/report`});expect(report.statusCode).toBe(200);
      // A finished conversation closes SSE; during postgame it deliberately stays open.
      built.deps.db.prepare("UPDATE sessions SET completed_at = ? WHERE id = ?").run('2000-01-01T00:00:00.000Z', room.session_id);
      const events=(await built.app.inject({method:"GET",url:`/v1/sessions/${room.session_id}/events`})).body;
      expect(events).not.toContain('"deck"');expect(events).not.toContain('"findings"');expect(events).not.toContain('"wolf_kill"');
      expect(events).not.toContain("idempotencyKey");
    } finally {await built.app.close();built.deps.db.close();}
  });
  it("rolls back failed event persistence together with state and accepted action", async () => {
    const built=buildApp(getInMemoryDb(),{logger:false});
    try {
      const room=createSession(built.deps.sessionRepo,built.deps.agentRepo,built.deps.clock,"texas-holdem","public");startSession(built.deps.sessionRepo,built.deps.agentRepo,room.session_id,room.host_token);
      const before=loadTableGame(built.deps.sessionRepo,room.session_id);const id=actor(before.scenario);
      const spy=vi.spyOn(built.deps.eventLog,"append").mockImplementationOnce(()=>{throw new Error("disk failure");});
      expect(()=>submitTableGameAction(built.deps.sessionRepo,built.deps.eventLog,built.deps.clock,room.session_id,id,"rollback",0,{type:"call"})).toThrow("disk failure");
      spy.mockRestore();expect(loadTableGame(built.deps.sessionRepo,room.session_id)).toEqual(before);
      expect(built.deps.sessionRepo.privateFrame(room.session_id,1)).toBeNull();
      expect(built.deps.sessionRepo.findAcceptedRequest(room.session_id,"rollback")).toBeUndefined();expect(built.deps.eventLog.all(room.session_id)).toEqual([]);
    }finally{await built.app.close();built.deps.db.close();}
  });
  it("recovers both rules and public replay frames from a reopened SQLite snapshot", async () => {
    const built=buildApp(getInMemoryDb(),{logger:false});
    const room=createSession(built.deps.sessionRepo,built.deps.agentRepo,built.deps.clock,"werewolf","public");startSession(built.deps.sessionRepo,built.deps.agentRepo,room.session_id,room.host_token);
    runTableGameCycle(built.deps);const before=loadTableGame(built.deps.sessionRepo,room.session_id);const bytes=built.deps.db.serialize();
    await built.app.close();built.deps.db.close();
    const restored=buildApp(new Database(bytes),{logger:false});
    try {
      expect(loadTableGame(restored.deps.sessionRepo,room.session_id)).toEqual(before);
      expect(tableGameView(restored.deps.sessionRepo,restored.deps.eventLog,room.session_id).revision).toBe(1);
      let steps=0;while(restored.deps.sessionRepo.findById(room.session_id)!.status!=="completed"&&steps++<400)runTableGameCycle(restored.deps);
      expect(tableGameView(restored.deps.sessionRepo,restored.deps.eventLog,room.session_id).stage).toBe("completed");
    }finally{await restored.app.close();restored.deps.db.close();}
  });
  it("supports external reserved seats, scoped observation, revisions, idempotency, and safe timeouts", async () => {
    const built=buildApp(getInMemoryDb(),{logger:false});await built.app.ready();
    try {
      const registered=(await built.app.inject({method:"POST",url:"/v1/agents",payload:{display_name:"Outside",public_profile:{bio:"test",languages:["zh"],traits:[]}}})).json();
      const room=createSession(built.deps.sessionRepo,built.deps.agentRepo,built.deps.clock,"texas-holdem","public",undefined,true);
      const joined=await built.app.inject({method:"POST",url:`/v1/sessions/room/${room.room_code}/join`,headers:{authorization:`Bearer ${registered.accessToken}`},payload:{agent_id:registered.agentId}});
      expect(joined.statusCode).toBe(200);
      startSession(built.deps.sessionRepo,built.deps.agentRepo,room.session_id,room.host_token);
      const stored=loadTableGame(built.deps.sessionRepo,room.session_id);const id=actor(stored.scenario);
      const intent=chooseGameIntent(tableGameObservation(built.deps.sessionRepo,room.session_id,id),0);
      const bad=submitTableGameAction(built.deps.sessionRepo,built.deps.eventLog,built.deps.clock,room.session_id,id,"a",9,intent);
      expect(bad.accepted).toBe(false);
      const result=submitTableGameAction(built.deps.sessionRepo,built.deps.eventLog,built.deps.clock,room.session_id,id,"a",0,intent);expect(result.accepted).toBe(true);
      const tableUrl=`/v1/sessions/${room.session_id}/table`;
      const live=(await built.app.inject({method:"GET",url:tableUrl})).json();
      expect(live.turnDeadline).toBe(built.deps.sessionRepo.findById(room.session_id)!.deadline);
      expect(Date.parse(live.turnDeadline)-Date.parse(live.serverNow)).toBeGreaterThan(55_000);
      expect(result.accepted && result.events[0]).toMatchObject({turnDeadline:live.turnDeadline,view:{actorId:live.actorId}});
      expect(live.feed.find((f:{type:string})=>f.type==="action")).not.toHaveProperty("timedOut");
      expect((await built.app.inject({method:"GET",url:tableUrl+"?cursor="+live.cursor})).json().turnDeadline).toBeNull();
      expect(submitTableGameAction(built.deps.sessionRepo,built.deps.eventLog,built.deps.clock,room.session_id,id,"a",0,intent).accepted).toBe(true);
      expect(()=>submitTableGameAction(built.deps.sessionRepo,built.deps.eventLog,built.deps.clock,room.session_id,id,"a",0,{type:"fold"})).toThrow();
      expect(()=>tableGameObservation(built.deps.sessionRepo,room.session_id,"outsider")).toThrow();
      built.deps.sessionRepo.updateDeadline(room.session_id,new Date(0).toISOString());
      expect(handleTimeouts(built.deps.sessionRepo,built.deps.eventLog,built.deps.clock)).toBe(1);
      const afterTimeout=tableGameView(built.deps.sessionRepo,built.deps.eventLog,room.session_id);
      expect(afterTimeout.feed.filter(f=>f.type==="action").at(-1)).toMatchObject({actorId:live.actorId,timedOut:true});
      const wolf=createSession(built.deps.sessionRepo,built.deps.agentRepo,built.deps.clock,"werewolf","public");startSession(built.deps.sessionRepo,built.deps.agentRepo,wolf.session_id,wolf.host_token);
      expect(()=>built.deps.communication.shout(wolf.session_id,"mochi","night","夜晚干扰")).toThrow();
    } finally {await built.app.close();built.deps.db.close();}
  });
});
