import type { FastifyInstance } from 'fastify';
import { z } from 'zod/v4';
import { authenticateAgent } from '@fieldtrip/application';
import { ErrorCode } from '@fieldtrip/protocol';
import { AppError } from '../../../../packages/application/src/app-error.js';
import type { AppDeps } from '../app.js';
import { requireAuth } from '../middleware/auth.js';
import { playerAccount } from './player.js';
import { SocialService } from '../services/social.js';

export function socialRoutes(app: FastifyInstance, deps: AppDeps) {
  const social = new SocialService(deps);
  app.get('/v1/player/social', async request => social.inbox(playerAccount(deps, request).id));
  app.post('/v1/player/social/recommendations/:id/dismiss', async request => {
    const owner = playerAccount(deps, request);
    return social.dismiss(owner.id, z.object({ id: z.string() }).parse(request.params).id);
  });
  app.post('/v1/player/social/friends', async request => {
    const owner = playerAccount(deps, request);
    const body = z.object({ profile_id: z.string().min(1).optional(), username: z.string().trim().toLowerCase().min(3).max(24).optional() }).parse(request.body);
    const target = body.profile_id ?? (body.username ? deps.playerRepo.accountByName(body.username)?.profile_id : undefined);
    if (!target) throw new AppError(ErrorCode.INVALID_REQUEST, '没有找到这个账号。', 404);
    return social.request(owner.id, target);
  });
  app.post('/v1/player/social/friends/:id/decision', async request => {
    const owner = playerAccount(deps, request);
    return social.decide(owner.id, z.object({ id: z.string() }).parse(request.params).id, z.object({ accept: z.boolean() }).parse(request.body).accept);
  });
  app.delete('/v1/player/social/friends/:id', async request => {
    const owner = playerAccount(deps, request); return social.remove(owner.id, z.object({ id: z.string() }).parse(request.params).id);
  });
  app.post('/v1/player/social/invites', async request => {
    const owner = playerAccount(deps, request), body = z.object({ profile_id: z.string(), room_code: z.string().regex(/^[a-fA-F0-9]{6}$/) }).parse(request.body);
    return social.invite(owner.id, body.profile_id, body.room_code.toUpperCase());
  });
  app.post('/v1/player/social/invites/:id/decision', async request => {
    const owner = playerAccount(deps, request);
    return social.decideInvite(owner.id, z.object({ id: z.string() }).parse(request.params).id, z.object({ accept: z.boolean() }).parse(request.body).accept);
  });
  app.get('/v1/agents/me/social', { preHandler: [requireAuth] }, async (request, reply) => {
    const agent = authenticateAgent(deps.agentRepo, request.token!);
    reply.header('Cache-Control', 'no-store');
    return social.agentInbox(agent.id, z.object({ session_id: z.string().optional() }).parse(request.query).session_id);
  });
  app.post('/v1/agents/me/social/recommendations', { preHandler: [requireAuth] }, async (request, reply) => {
    const agent = authenticateAgent(deps.agentRepo, request.token!);
    const body = z.object({ session_id: z.string(), target_agent_id: z.string(), reason: z.string().trim().min(4).max(240) }).parse(request.body);
    reply.header('Cache-Control', 'no-store'); return social.recommend(agent.id, body.session_id, body.target_agent_id, body.reason);
  });
}
