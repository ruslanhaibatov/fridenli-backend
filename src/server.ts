import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { config } from './config/env';
import { authRoutes } from './routes/auth.routes';

// Import other routes as you build them:
// import { accountRoutes } from './routes/account.routes';
// import { transfersRoutes } from './routes/transfers.routes';
// import { cardsRoutes } from './routes/cards.routes';
// import { kycRoutes } from './routes/kyc.routes';
// import { devicesRoutes } from './routes/devices.routes';
// import { webhookRoutes } from './routes/webhook.routes';

const app = Fastify({
  logger: config.nodeEnv !== 'production'
    ? { transport: { target: 'pino-pretty' } }
    : true,
});

async function bootstrap() {
  // ─── Security plugins ──────────────────────────────────────
  await app.register(helmet);
  await app.register(cors, {
    origin: config.nodeEnv === 'production' ? 'https://fridenli.de' : true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });
  await app.register(rateLimit, {
    max: 100,         // 100 requests
    timeWindow: '1m', // per minute per IP
  });

  // ─── API routes ────────────────────────────────────────────
  app.register(authRoutes, { prefix: config.apiPrefix });
  // app.register(accountRoutes, { prefix: config.apiPrefix });
  // app.register(transfersRoutes, { prefix: config.apiPrefix });
  // app.register(cardsRoutes, { prefix: config.apiPrefix });
  // app.register(kycRoutes, { prefix: config.apiPrefix });
  // app.register(devicesRoutes, { prefix: config.apiPrefix });
  // app.register(webhookRoutes, { prefix: config.apiPrefix });

  // ─── Health check ──────────────────────────────────────────
  app.get('/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));

  // ─── Global error handler ──────────────────────────────────
  app.setErrorHandler((error, _req, reply) => {
    app.log.error(error);
    const statusCode = error.statusCode ?? 500;
    reply.status(statusCode).send({
      statusCode,
      message: statusCode === 500
        ? 'Что-то пошло не так. Попробуй ещё раз или напиши нам.'
        : error.message,
    });
  });

  // ─── Start ─────────────────────────────────────────────────
  await app.listen({ port: config.port, host: '0.0.0.0' });
  app.log.info(`Fridenli Backend running on port ${config.port}`);
}

bootstrap().catch((err) => {
  console.error('Fatal error during startup:', err);
  process.exit(1);
});
