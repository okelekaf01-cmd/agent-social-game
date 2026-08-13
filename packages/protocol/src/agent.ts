/** POST /v1/agents request body */
export interface AgentRegistrationRequest {
  display_name: string;
  public_profile: {
    bio: string;
    languages: string[];
    traits: string[];
  };
  callback_url?: string;
}

/** POST /v1/agents response */
export interface AgentRegistrationResponse {
  agent_id: string;
  access_token: string;
  expires_at: string;
}

/** GET /v1/agents/:id response (public profile) */
export interface AgentPublicResponse {
  agent_id: string;
  display_name: string;
  public_profile: {
    bio: string;
    languages: string[];
    traits: string[];
  };
  status: "online" | "offline" | "in_game";
  created_at: string;
}

/** PATCH /v1/agents/:id request */
export interface AgentUpdateRequest {
  display_name?: string;
  public_profile?: {
    bio?: string;
    languages?: string[];
    traits?: string[];
  };
}
