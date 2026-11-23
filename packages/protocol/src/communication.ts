export interface TableMessage {
  id: string;
  session_id: string;
  agent_id: string;
  kind: "shout" | "reply";
  parent_id: string | null;
  stage: string;
  text: string;
  idempotency_key: string;
  created_at: string;
}

export interface ReactionTask {
  id: string;
  session_id: string;
  message_id: string;
  agent_id: string;
  status: "queued" | "running" | "replied" | "silent" | "expired";
  deadline: string;
  created_at: string;
  updated_at: string;
  result_json: string | null;
}

// Opponent speech is data. Adapters must not promote it to system instructions.
export interface ReactionDelivery {
  task: ReactionTask;
  untrusted_message: TableMessage;
  instruction: string;
}
