import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { authGuard } from '../middleware/authGuard';
import { baasService } from '../services/baas.service';
import { kycService } from '../services/kyc.service';

const prisma = new PrismaClient();

// ─── Cards Routes ──────────────────────────────────────────────
export async function cardsRoutes(app: FastifyInstance) {
  // GET /cards
  app.get('/cards', { preHandler: authGuard }, async (req, reply) => {
    const account = await prisma.account.findUnique({ where: { userId: req.userId } });
    if (!account) return reply.status(404).send({ message: 'Account not found' });

    const cards = await prisma.card.findMany({ where: { accountId: account.id }, orderBy: { createdAt: 'desc' } });
    return reply.send({ data: cards });
  });

  // POST /cards/virtual
  app.post('/cards/virtual', { preHandler: authGuard }, async (req, reply) => {
    const account = await prisma.account.findUnique({ where: { userId: req.userId } });
    if (!account) return reply.status(404).send({ message: 'Account not found' });

    const baasCard = await baasService.issueVirtualCard(account.baasAccountId) as any;

    const card = await prisma.card.create({
      data: {
        accountId: account.id,
        maskedNumber: baasCard.maskedPan ?? '**** **** **** ****',
        expiryDate: baasCard.expiryDate ?? '',
        status: 'ACTIVE',
        isVirtual: true,
        network: baasCard.network ?? 'VISA',
        baasCardId: baasCard.id,
      },
    });

    return reply.status(201).send({ data: card });
  });

  // POST /cards/:id/freeze
  app.post('/cards/:id/freeze', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const card = await prisma.card.findFirst({
      where: { id, account: { userId: req.userId } },
    });
    if (!card) return reply.status(404).send({ message: 'Card not found' });

    await baasService.freezeCard(card.baasCardId);
    const updated = await prisma.card.update({ where: { id }, data: { status: 'FROZEN' } });
    return reply.send({ data: updated });
  });

  // POST /cards/:id/unfreeze
  app.post('/cards/:id/unfreeze', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const card = await prisma.card.findFirst({
      where: { id, account: { userId: req.userId } },
    });
    if (!card) return reply.status(404).send({ message: 'Card not found' });

    await baasService.unfreezeCard(card.baasCardId);
    const updated = await prisma.card.update({ where: { id }, data: { status: 'ACTIVE' } });
    return reply.send({ data: updated });
  });
}

// ─── KYC Routes ────────────────────────────────────────────────
export async function kycRoutes(app: FastifyInstance) {
  // POST /kyc/initiate
  app.post('/kyc/initiate', { preHandler: authGuard }, async (req, reply) => {
    const result = await kycService.initiate(req.userId);
    return reply.send({ data: result });
  });

  // GET /kyc/status
  app.get('/kyc/status', { preHandler: authGuard }, async (req, reply) => {
    const result = await kycService.getStatus(req.userId);
    return reply.send({ data: result });
  });

  // POST /kyc/webhook  — called by Onfido / Sumsub
  app.post('/kyc/webhook', async (req, reply) => {
    const signature = (req.headers['x-sha2-signature'] ?? req.headers['x-payload-digest'] ?? '') as string;
    const rawBody = JSON.stringify(req.body);
    try {
      await kycService.handleWebhook(req.body, signature, rawBody);
      return reply.send({ received: true });
    } catch (err: any) {
      if (err.message === 'INVALID_WEBHOOK_SIGNATURE') {
        return reply.status(401).send({ message: 'Invalid signature' });
      }
      throw err;
    }
  });
}

// ─── BaaS Webhook Route ────────────────────────────────────────
export async function webhookRoutes(app: FastifyInstance) {
  // POST /webhooks/baas — called by BaaS partner on transaction events
  app.post('/webhooks/baas', async (req, reply) => {
    // Verify BaaS signature (simple shared secret check)
    const secret = req.headers['x-webhook-secret'];
    if (secret !== process.env.BAAS_WEBHOOK_SECRET) {
      return reply.status(401).send({ message: 'Unauthorized' });
    }
    await baasService.handleWebhook(req.body);
    return reply.send({ received: true });
  });
}

// ─── Devices Route ─────────────────────────────────────────────
export async function devicesRoutes(app: FastifyInstance) {
  // POST /devices/register — save FCM token
  app.post('/devices/register', { preHandler: authGuard }, async (req, reply) => {
    const { fcmToken, platform } = req.body as { fcmToken: string; platform: 'ios' | 'android' };
    if (!fcmToken) return reply.status(400).send({ message: 'fcmToken is required' });

    await prisma.device.upsert({
      where: { fcmToken },
      create: { userId: req.userId, fcmToken, platform },
      update: { userId: req.userId, platform },
    });

    return reply.send({ data: { registered: true } });
  });
}
