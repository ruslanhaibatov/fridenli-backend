import { FastifyRequest, FastifyReply } from 'fastify';
import { verifyJwt } from '../utils/jwt';
import { config } from '../config/env';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

export async function authGuard(request: FastifyRequest, reply: FastifyReply) {
  const authHeader = request.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return reply.status(401).send({ statusCode: 401, message: 'Unauthorized' });
  }

  const token = authHeader.slice(7);
  try {
    const payload = verifyJwt(token, config.jwtAccessSecret) as any;
    request.userId = payload.userId;
  } catch {
    return reply.status(401).send({ statusCode: 401, message: 'Token expired or invalid' });
  }
}
