import { randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod/v4';
import { AppError } from '../../../../packages/application/src/app-error.js';
import { ErrorCode } from '@fieldtrip/protocol';
import type { AppDeps } from '../app.js';
import { assertPlayerOrigin, cookieName, playerAccount, playerProfile, playerToken } from './player.js';

const scrypt = promisify(derive);
const password = z.string().min(10, '密码至少 10 位。').max(128, '密码最多 128 位。');
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, '账号使用 3–24 位字母、数字或下划线。');
async function passwordHash(value: string, salt = randomBytes(16).toString('hex')) {
  const key = await scrypt(value, salt, 64) as Buffer;
  return `scrypt:${salt}:${key.toString('hex')}`;
}
async function matches(value: string, encoded?: string) {
  // An unknown account incurs the same KDF work as an incorrect password.
  const parts = (encoded ?? 'scrypt:unknown-account:00').split(':');
  const candidate = (await passwordHash(value, parts[1])).split(':')[2]!;
  const expected = Buffer.from(parts[2]!, 'hex'), actual = Buffer.from(candidate, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function accountRoutes(app: FastifyInstance, deps: AppDeps) {
  const buckets = new Map<string, { at: number; count: number }>();
  function limit(request: FastifyRequest) {
    assertPlayerOrigin(request);
    const now = deps.clock.epochMs();
    for (const [key, b] of buckets) if (now - b.at >= 60_000) buckets.delete(key);
    const b = buckets.get(request.ip) ?? { at: now, count: 0 };
    if (buckets.size >= 2000 && !buckets.has(request.ip) || ++b.count > 12) throw new AppError(ErrorCode.INVALID_REQUEST, '尝试过于频繁，请一分钟后重试。', 429);
    buckets.set(request.ip, b);
  }
  function login(profileId: string, request: FastifyRequest, reply: FastifyReply) {
    const token = randomBytes(32).toString('hex'), ttl = 30 * 24 * 60 * 60;
    deps.playerRepo.logout(playerToken(request));
    deps.playerRepo.createLogin(profileId, token, new Date(deps.clock.epochMs() + ttl * 1000).toISOString());
    reply.header('Set-Cookie', `${cookieName}=${token}; Path=/v1/player; HttpOnly; SameSite=Strict; Max-Age=${ttl}${request.protocol === 'https' ? '; Secure' : ''}`);
    reply.header('Cache-Control', 'no-store');
    return playerProfile(deps, deps.playerRepo.byId(profileId)!);
  }
  app.post('/v1/player/account/register', async (request, reply) => {
    limit(request);
    const owner = playerAccount(deps, request);
    const body = z.object({ username, password, display_name: z.string().trim().min(1).max(30) }).parse(request.body);
    if (deps.playerRepo.account(owner.id)) throw new AppError(ErrorCode.INVALID_REQUEST, '当前身份已经有账号。', 409);
    if (deps.playerRepo.accountByName(body.username)) throw new AppError(ErrorCode.INVALID_REQUEST, '这个账号已被使用，请换一个。', 409);
    const encoded = await passwordHash(body.password);
    return deps.sessionRepo.transaction(() => {
      // Recheck after the asynchronous KDF so simultaneous registrations cannot overwrite identity.
      if (deps.playerRepo.account(owner.id) || deps.playerRepo.accountByName(body.username)) throw new AppError(ErrorCode.INVALID_REQUEST, '身份或账号已被注册，请刷新后重试。', 409);
      deps.playerRepo.register(owner.id, body.username, encoded, body.display_name);
      return login(owner.id, request, reply);
    });
  });
  app.post('/v1/player/account/login', async (request, reply) => {
    limit(request);
    const body = z.object({ username, password: z.string().min(1).max(128) }).parse(request.body);
    const account = deps.playerRepo.accountByName(body.username);
    if (!await matches(body.password, account?.password_hash) || !account) throw new AppError(ErrorCode.UNAUTHORIZED, '账号或密码不正确。', 401);
    return deps.sessionRepo.transaction(() => {
      if (deps.playerRepo.account(account.profile_id)?.password_hash !== account.password_hash) throw new AppError(ErrorCode.UNAUTHORIZED, '账号或密码不正确。', 401);
      return login(account.profile_id, request, reply);
    });
  });
  app.post('/v1/player/account/logout', async (request, reply) => {
    assertPlayerOrigin(request); deps.playerRepo.logout(playerToken(request));
    reply.header('Cache-Control', 'no-store');
    reply.header('Set-Cookie', `${cookieName}=; Path=/v1/player; HttpOnly; SameSite=Strict; Max-Age=0${request.protocol === 'https' ? '; Secure' : ''}`);
    return { ok: true };
  });
  app.post('/v1/player/account/password', async (request, reply) => {
    limit(request); const owner = playerAccount(deps, request), account = deps.playerRepo.account(owner.id);
    const body = z.object({ current_password: z.string().min(1).max(128), password }).parse(request.body);
    if (!account || !await matches(body.current_password, account.password_hash)) throw new AppError(ErrorCode.UNAUTHORIZED, '原密码不正确。', 401);
    const encoded = await passwordHash(body.password);
    return deps.sessionRepo.transaction(() => {
      if (deps.playerRepo.account(owner.id)?.password_hash !== account.password_hash) throw new AppError(ErrorCode.INVALID_REQUEST, '密码已变更，请重新登录。', 409);
      deps.playerRepo.changePassword(owner.id, encoded); return login(owner.id, request, reply);
    });
  });
}
