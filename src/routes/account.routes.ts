import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { authGuard } from '../middleware/authGuard';
import { baasService } from '../services/baas.service';

const prisma = new PrismaClient();

export async function accountRoutes(app: FastifyInstance) {
  // GET /account — balance + IBAN (real-time from BaaS)
  app.get('/account', { preHandler: authGuard }, async (req, reply) => {
    const account = await prisma.account.findUnique({ where: { userId: req.userId } });
    if (!account) {
      return reply.status(404).send({ message: 'Account not found. Please complete verification first.' });
    }

    const { balance, currency } = await baasService.getBalance(account.baasAccountId);

    return reply.send({
      data: {
        id: account.id,
        iban: account.iban,
        balance,
        currency,
        status: account.status,
      },
    });
  });

  // GET /account/transactions
  app.get('/account/transactions', { preHandler: authGuard }, async (req, reply) => {
    const query = req.query as { limit?: string; offset?: string };
    const limit = parseInt(query.limit ?? '20', 10);
    const offset = parseInt(query.offset ?? '0', 10);

    const transactions = await prisma.transaction.findMany({
      where: {
        OR: [
          { fromAccount: { userId: req.userId } },
          { toAccount: { userId: req.userId } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });

    return reply.send({ data: transactions });
  });

  // GET /account/transactions/:id
  app.get('/account/transactions/:id', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const tx = await prisma.transaction.findFirst({
      where: {
        id,
        OR: [
          { fromAccount: { userId: req.userId } },
          { toAccount: { userId: req.userId } },
        ],
      },
    });

    if (!tx) return reply.status(404).send({ message: 'Transaction not found' });
    return reply.send({ data: tx });
  });
}
