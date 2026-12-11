import type { FastifyInstance } from 'fastify';
import { z } from 'zod/v4';
import { competitionEntrantResults, competitionLeaderboard } from '@fieldtrip/application';
import type { AppDeps } from '../app.js';

const identifier = z.string().min(1).max(100);
const competitionParams = z.object({ competitionId: identifier });
const resultParams = competitionParams.extend({ entrantId: identifier });

export function competitionRoutes(app: FastifyInstance, deps: AppDeps): void {
  app.get('/v1/competitions/:competitionId/leaderboard', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { competitionId } = competitionParams.parse(request.params);
    return competitionLeaderboard(deps.sessionRepo, competitionId, request.query);
  });
  app.get('/v1/competitions/:competitionId/entrants/:entrantId/results', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { competitionId, entrantId } = resultParams.parse(request.params);
    return competitionEntrantResults(deps.sessionRepo, competitionId, entrantId, request.query);
  });
}
