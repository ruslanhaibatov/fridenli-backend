import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { authGuard } from '../middleware/authGuard';
import { baasService } from '../services/baas.service';
import { notificationService } from '../services/notification.service';
import { isValidIBAN } from 'ibantools';

const prisma = new PrismaClient();

export async function transfersRoutes(app: FastifyInstance) {
  // GET /transfers/recipient?phone=
  app.get('/transfers/recipient', { preHandler: authGuard }, async (req, reply) => {
    const { phone } = req.query as { phone: string };
    if (!phone) return reply.status(400).send({ message: 'Phone is required' });

    const user = await prisma.user.findUnique({
      where: { phone },
      select: { id: true, firstName: true, lastName: true, phone: true },
    });

    if (!user) return reply.status(404).send({ message: 'User not found in Fridenli' });

    return reply.send({
      data: {
        name: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || 'Fridenli User',
        phone: user.phone,
      },
    });
  });

  // POST /transfers/validate-iban
  app.post('/transfers/validate-iban', { preHandler: authGuard }, async (req, reply) => {
    const { iban } = req.body as { iban: string };
    const clean = iban?.replace(/\s/g, '').toUpperCase();
    const valid = isValidIBAN(clean);
    return reply.send({ data: { valid, iban: clean } });
  });

  // POST /transfers/internal
  app.post('/transfers/internal', { preHandler: authGuard }, async (req, reply) => {
    const { recipientPhone, amount, currency, description } = req.body as {
      recipientPhone: string;
      amount: number;
      currency: string;
      description?: string;
    };

    if (!recipientPhone || !amount || amount <= 0) {
      return reply.status(400).send({ message: 'Invalid transfer data' });
    }

    // Get sender account
    const senderAccount = await prisma.account.findUnique({ where: { userId: req.userId } });
    if (!senderAccount || senderAccount.status !== 'ACTIVE') {
      return reply.status(400).send({ message: 'Your account is not active' });
    }

    // Check balance in real-time
    const { balance } = await baasService.getBalance(senderAccount.baasAccountId);
    if (balance < amount) {
      return reply.status(400).send({ message: 'Insufficient funds for this payment.' });
    }

    // Get recipient
    const recipient = await prisma.user.findUnique({ where: { phone: recipientPhone } });
    if (!recipient) return reply.status(404).send({ message: 'Recipient not found' });

    const recipientAccount = await prisma.account.findUnique({ where: { userId: recipient.id } });
    if (!recipientAccount) return reply.status(404).send({ message: 'Recipient has no active account' });

    // Execute via BaaS
    await baasService.internalTransfer({
      fromBaasAccountId: senderAccount.baasAccountId,
      toBaasAccountId: recipientAccount.baasAccountId,
      amount,
      currency: currency ?? 'EUR',
      description,
    });

    // Save both sides locally
    const senderName = (await prisma.user.findUnique({
      where: { id: req.userId },
      select: { firstName: true, lastName: true },
    }));
    const senderDisplayName = `${senderName?.firstName ?? ''} ${senderName?.lastName ?? ''}`.trim();
    const recipientDisplayName = `${recipient.firstName ?? ''} ${recipient.lastName ?? ''}`.trim();

    const txOut = await prisma.transaction.create({
      data: {
        fromAccountId: senderAccount.id,
        amount,
        currency: currency ?? 'EUR',
        type: 'TRANSFER',
        direction: 'OUT',
        status: 'COMPLETED',
        description: description ?? '',
        counterpartyName: recipientDisplayName,
      },
    });

    await prisma.transaction.create({
      data: {
        toAccountId: recipientAccount.id,
        amount,
        currency: currency ?? 'EUR',
        type: 'TRANSFER',
        direction: 'IN',
        status: 'COMPLETED',
        description: description ?? '',
        counterpartyName: senderDisplayName,
      },
    });

    // Push both users
    await notificationService.notifyTransactionSent(req.userId, amount, currency ?? 'EUR', recipientDisplayName);
    await notificationService.notifyTransactionReceived(recipient.id, amount, currency ?? 'EUR', senderDisplayName);

    return reply.send({ data: txOut });
  });

  // POST /transfers/sepa
  app.post('/transfers/sepa', { preHandler: authGuard }, async (req, reply) => {
    const { iban, recipientName, amount, currency, description } = req.body as {
      iban: string;
      recipientName: string;
      amount: number;
      currency: string;
      description?: string;
    };

    const cleanIban = iban?.replace(/\s/g, '').toUpperCase();
    if (!isValidIBAN(cleanIban)) {
      return reply.status(400).send({ message: 'Invalid IBAN. Please check your input.' });
    }

    const senderAccount = await prisma.account.findUnique({ where: { userId: req.userId } });
    if (!senderAccount) return reply.status(404).send({ message: 'Account not found' });

    const { balance } = await baasService.getBalance(senderAccount.baasAccountId);
    if (balance < amount) {
      return reply.status(400).send({ message: 'Insufficient funds for this payment.' });
    }

    await baasService.sepaTransfer({
      fromBaasAccountId: senderAccount.baasAccountId,
      toIban: cleanIban,
      toName: recipientName,
      amount,
      currency: currency ?? 'EUR',
      description,
    });

    const tx = await prisma.transaction.create({
      data: {
        fromAccountId: senderAccount.id,
        amount,
        currency: currency ?? 'EUR',
        type: 'SEPA',
        direction: 'OUT',
        status: 'PENDING',
        description: description ?? '',
        counterpartyName: recipientName,
        counterpartyIban: cleanIban,
      },
    });

    await notificationService.notifyTransactionSent(req.userId, amount, currency ?? 'EUR', recipientName);

    return reply.send({ data: tx });
  });
}
