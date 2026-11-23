import assert from "node:assert/strict";
import type { GameTable } from "../../../packages/scenarios/table-games/src/types.js";

const base = process.env.GAME_SERVER_URL ?? "http://127.0.0.1:3001";
async function request<T>(path: string, body?: unknown): Promise<T> {
  const res=await fetch(`${base}/v1${path}`,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10_000)});
  const data=await res.json();assert(res.ok,JSON.stringify(data));return data as T;
}
async function smoke(scene:string) {
  const room=await request<{session_id:string;room_code:string;host_token:string}>("/sessions",{scene,visibility:"public"});
  await request(`/sessions/${room.session_id}/start`,{host_token:room.host_token});
  console.log(`${scene}: room ${room.room_code}, following actual HTTP/SSE.`);
  const deadline=Date.now()+180_000;let last=-1;let count=0;let reconnects=0;let completed=false;let hiddenFrameChecked=false;
  while(!completed && Date.now()<deadline) {
    const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),Math.max(1,deadline-Date.now()));
    const res=await fetch(`${base}/v1/sessions/${room.session_id}/events`,{headers:last>=0?{"Last-Event-ID":String(last)}:{},signal:controller.signal});assert.equal(res.status,200);
    const reader=res.body!.getReader();const decoder=new TextDecoder();let buffer="";let disconnect=false;
    try {while(!completed&&!disconnect){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});
      let boundary:number;
      while((boundary=buffer.indexOf("\n\n"))!==-1){const frame=buffer.slice(0,boundary);buffer=buffer.slice(boundary+2);
        if(frame.startsWith("event: completed")){completed=true;break;}
        const id=frame.split("\n").find(line=>line.startsWith("id: "));const data=frame.split("\n").find(line=>line.startsWith("data: "));if(!id||!data)continue;
        const cursor=Number(id.slice(4));assert.equal(cursor,last+1,"Every durable cursor must arrive once, in order.");last=cursor;count++;
        const row=JSON.parse(data.slice(6));const event=JSON.parse(row.event_json);
        assert(!("deck" in event));assert(!("idempotencyKey" in event));
        if(event.type==="game_updated"&&event.view.stage!=="completed") {
          const view=event.view as GameTable;assert(view.players.every(p=>!p.hole));
          if(scene==="werewolf"&&view.stage==="night"){assert.equal(view.actorId,null);assert(view.players.every(p=>!p.role));if(view.day===1)assert.equal(event.feed.length,0);hiddenFrameChecked=true;}
          if(scene==="texas-holdem")hiddenFrameChecked=true;
        }
        if(count===8&&reconnects===0){disconnect=true;break;}
      }
    }}finally{controller.abort();clearTimeout(timeout);await reader.cancel().catch(()=>{});}
    if(disconnect)reconnects++;
  }
  assert(completed,"Game did not complete in time.");assert(hiddenFrameChecked);assert.equal(reconnects,1);
  const view=await request<GameTable>(`/sessions/${room.session_id}/table`);
  const replay=await request<GameTable>(`/sessions/${room.session_id}/table?cursor=${view.latestCursor}`);
  const report=await request<Record<string,unknown>>(`/sessions/${room.session_id}/report`);
  assert.equal(view.status,"completed");assert.deepEqual(replay.players,view.players);assert.deepEqual(replay.board,view.board);assert.deepEqual(replay.votes,view.votes);
  assert.equal(last,view.latestCursor);assert.equal(report.kind,scene);
  if(scene==="texas-holdem"){assert.equal(view.players.reduce((n,p)=>n+(p.stack??0),0),6000);assert(!("seed" in report));}
  return {scene,room_code:room.room_code,session_id:room.session_id,status:"passed",actions:view.revision,sse_events:count,reconnects,winner:view.winner,shouts:view.feed.filter(e=>e.type==="shout").length,replies:view.feed.filter(e=>e.type==="reply").length,replay:"matches persisted public state",mode:"local scripted Agents"};
}
console.log(JSON.stringify(await Promise.all([smoke("texas-holdem"),smoke("werewolf")]),null,2));
