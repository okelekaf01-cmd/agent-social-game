import type { FastifyRequest, FastifyReply } from "fastify";
import { ErrorCode } from "@fieldtrip/protocol";

export function extractToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }
  return header.slice(7);
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const token = extractToken(request);
  if (!token) {
    await reply.status(401).send({
      error: {
        code: ErrorCode.UNAUTHORIZED,
        reason: "Missing or invalid Authorization header.",
      },
    });
    return;
  }
  request.token = token;
}

declare module "fastify" {
  interface FastifyRequest {
    token?: string;
  }
}
