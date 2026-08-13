/** GET /v1/sessions/:id/report response */
export interface ReportResponse {
  session_id: string;
  seed: number;
  route_vote_winner: string;
  agents: readonly {
    agent_id: string;
    final_stop: string;
    arrived: boolean;
    objective: string;
    objective_completed: boolean;
    final_item_ids: readonly string[];
    mutual_connection_ids: readonly string[];
  }[];
  transfers: readonly {
    item_id: string;
    from_agent_id: string;
    to_agent_id: string;
    stage: string;
  }[];
  shared_clues: readonly {
    clue_id: string;
    by_agent_id: string;
    stage: string;
  }[];
}
