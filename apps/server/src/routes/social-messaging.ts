import type { FastifyInstance } from 'fastify';
import { z } from 'zod/v4';
import { authenticateAgent } from '@fieldtrip/application';
import type { AppDeps } from '../app.js';
import { requireAuth } from '../middleware/auth.js';
import { loggedInPlayer, playerAccount } from './player.js';
import { SocialMessaging } from '../services/social-messaging.js';

const key=z.string().min(1).max(128),profileId=z.string().min(1).max(100);
const settingsSchema=z.object({avatar:z.number().int().min(0).max(5),signature:z.string().trim().max(70),historyVisibility:z.enum(['public','friends','private']),allowMessages:z.boolean(),allowInvites:z.boolean()}).strict();
const requestSchema=z.object({target_profile_id:profileId,purpose:z.enum(['greet','rematch','reply']),request_id:key,max_output_tokens:z.union([z.literal(128),z.literal(256),z.literal(512)]).default(256)}).strict();
export function socialMessagingRoutes(app:FastifyInstance,deps:AppDeps) {
  const social=new SocialMessaging(deps);
  const peer=(params:unknown)=>z.object({id:profileId}).parse(params).id;
  app.get('/v1/player/social/state',async req=>social.ownerState(playerAccount(deps,req).id));
  app.post('/v1/player/social/settings',async req=>social.updateSettings(playerAccount(deps,req).id,settingsSchema.parse(req.body)));
  app.post('/v1/player/social/profile',async req=>{
    const owner=loggedInPlayer(deps,req),body=z.object({display_name:z.string().trim().min(1).max(30),signature:z.string().trim().max(70),avatar:z.number().int().min(0).max(5)}).strict().parse(req.body);
    return social.editProfile(owner.id,body.display_name,body.signature,body.avatar);
  });
  app.get('/v1/player/social/people/:id',async req=>social.profile(loggedInPlayer(deps,req).id,peer(req.params)));
  app.get('/v1/player/social/recent',async req=>social.recent(playerAccount(deps,req).id));
  app.post('/v1/player/social/blocks/:id',async req=>social.block(playerAccount(deps,req).id,peer(req.params),true));
  app.delete('/v1/player/social/blocks/:id',async req=>social.block(playerAccount(deps,req).id,peer(req.params),false));
  app.get('/v1/player/social/conversations/:id',async req=>{
    const owner=playerAccount(deps,req),q=z.object({before:z.coerce.number().int().positive().optional(),after:z.coerce.number().int().nonnegative().optional()}).parse(req.query);
    return social.thread(owner.id,peer(req.params),q.before,q.after);
  });
  app.post('/v1/player/social/conversations/:id/read',async req=>social.markRead(playerAccount(deps,req).id,peer(req.params),z.object({seq:z.number().int().positive()}).strict().parse(req.body).seq));
  app.post('/v1/player/social/conversations/:id/messages',async req=>{
    const owner=playerAccount(deps,req),body=z.object({text:z.string().trim().min(1).max(1000),request_id:key}).strict().parse(req.body);
    return social.send(owner.id,peer(req.params),body.text,body.request_id);
  });
  app.post('/v1/player/social/agent-requests',async req=>{
    const owner=playerAccount(deps,req),body=requestSchema.parse(req.body);
    return social.requestAsOwner(owner.id,body.target_profile_id,body.purpose,body.request_id,body.max_output_tokens);
  });
  app.post('/v1/player/social/agent-requests/:id/decision',async req=>{
    const owner=playerAccount(deps,req),body=z.object({approve:z.boolean()}).strict().parse(req.body);
    return social.decide(owner.id,peer(req.params),body.approve);
  });
  app.delete('/v1/player/social/agent-requests/:id',async req=>social.cancel(playerAccount(deps,req).id,peer(req.params)));
  app.get('/v1/agents/me/social/messaging',{preHandler:[requireAuth]},async req=>social.agentState(authenticateAgent(deps.agentRepo,req.token!).id));
  app.post('/v1/agents/me/social/requests',{preHandler:[requireAuth]},async req=>{
    const agent=authenticateAgent(deps.agentRepo,req.token!),body=requestSchema.parse(req.body);
    const {contextPreview,...view}=social.createRequest(agent.id,body.target_profile_id,body.purpose,body.request_id,body.max_output_tokens);return view;
  });
  app.post('/v1/agents/me/social/requests/:id/claim',{preHandler:[requireAuth]},async req=>{
    const agent=authenticateAgent(deps.agentRepo,req.token!),body=z.object({lease_key:z.string().min(32).max(128)}).strict().parse(req.body);
    return social.claim(agent.id,peer(req.params),body.lease_key);
  });
  app.post('/v1/agents/me/social/requests/:id/result',{preHandler:[requireAuth]},async req=>{
    const agent=authenticateAgent(deps.agentRepo,req.token!),body=z.object({lease_key:z.string().min(32).max(128),text:z.string().max(1000).default(''),failed:z.boolean().default(false),
      usage:z.object({inputTokens:z.number().int().nonnegative(),outputTokens:z.number().int().nonnegative()}).nullable().default(null)}).strict().parse(req.body);
    return social.submitRuntime(agent.id,peer(req.params),body.lease_key,body.text,body.usage,body.failed);
  });
}
