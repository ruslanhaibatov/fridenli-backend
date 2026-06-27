import { PrismaClient } from '@prisma/client';
import { config } from '../config/env';
import { notificationService } from './notification.service';

const prisma = new PrismaClient();

// Generic BaaS HTTP client
async function baasRequest(method: string, path: string, body?: object) {
  const res = await fetch(`${config.baasApiUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.baasApiKey}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as any;
    throw new Error(err.message ?? `BaaS error: ${res.status}`);
  }
  return res.json();
}

export const baasService = {
  // ─── Create customer + account after KYC ──────────────────
  async createAccount(userId: string): Promise<void> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.baasClientId) return; // already created

    // Create customer in BaaS
    const customer = await baasRequest('POST', '/customers', {
      externalId: user.id,
      email: user.email,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
    });

    // Create account
    const account = await baasRequest('POST', '/accounts', {
      customerId: customer.id,
      currency: 'EUR',
      type: 'CURRENT',
    });

    // Save to DB
    await prisma.user.update({
      where: { id: userId },
      data: { baasClientId: customer.id },
    });

    await prisma.account.create({
      data: {
        userId,
        iban: account.iban,
        currency: 'EUR',
        status: 'ACTIVE',
        baasAccountId: account.id,
      },
    });
  },

  // ─── Get real-time balance ─────────────────────────────────
  async getBalance(baasAccountId: string): Promise<{ balance: number; currency: string }> {
    const data = await baasRequest('GET', `/accounts/${baasAccountId}`) as any;
    return {
      balance: data.balance / 100, // BaaS usually returns cents
      currency: data.currency,
    };
  },

  // ─── Get transactions ──────────────────────────────────────
  async getTransactions(baasAccountId: string, limit = 50): Promise<any[]> {
    const data = await baasRequest('GET', `/accounts/${baasAccountId}/transactions?limit=${limit}`) as any;
    return data.items ?? data.transactions ?? [];
  },

  // ─── Internal transfer (between Fridenli users) ────────────
  async internalTransfer(opts: {
    fromBaasAccountId: string;
    toBaasAccountId: string;
    amount: number;
    currency: string;
    description?: string;
  }) {
    return baasRequest('POST', '/transfers', {
      fromAccountId: opts.fromBaasAccountId,
      toAccountId: opts.toBaasAccountId,
      amount: Math.round(opts.amount * 100), // convert to cents
      currency: opts.currency,
      description: opts.description ?? 'Fridenli transfer',
    });
  },

  // ─── SEPA transfer ─────────────────────────────────────────
  async sepaTransfer(opts: {
    fromBaasAccountId: string;
    toIban: string;
    toName: string;
    amount: number;
    currency: string;
    description?: string;
  }) {
    return baasRequest('POST', '/sepa/transfers', {
      fromAccountId: opts.fromBaasAccountId,
      creditorIban: opts.toIban,
      creditorName: opts.toName,
      amount: Math.round(opts.amount * 100),
      currency: opts.currency,
      remittanceInfo: opts.description ?? 'FRIDENLI',
    });
  },

  // ─── Issue virtual card ────────────────────────────────────
  async issueVirtualCard(baasAccountId: string) {
    return baasRequest('POST', '/cards', {
      accountId: baasAccountId,
      type: 'VIRTUAL',
      network: 'VISA',
    });
  },

  // ─── Freeze / unfreeze card ────────────────────────────────
  async freezeCard(baasCardId: string) {
    return baasRequest('POST', `/cards/${baasCardId}/freeze`);
  },

  async unfreezeCard(baasCardId: string) {
    return baasRequest('POST', `/cards/${baasCardId}/unfreeze`);
  },

  // ─── Handle BaaS webhook (transaction events) ─────────────
  async handleWebhook(payload: any): Promise<void> {
    const event = payload.type ?? payload.event;
    if (!event?.includes('transaction')) return;

    const tx = payload.transaction ?? payload.data;
    if (!tx) return;

    // Find account in our DB
    const account = await prisma.account.findFirst({
      where: { baasAccountId: tx.accountId },
      include: { user: true },
    });
    if (!account) return;

    const direction = tx.direction === 'CREDIT' ? 'IN' : 'OUT';
    const amount = (tx.amount ?? 0) / 100;

    // Save transaction to our DB
    await prisma.transaction.create({
      data: {
        fromAccountId: direction === 'OUT' ? account.id : undefined,
        toAccountId: direction === 'IN' ? account.id : undefined,
        amount,
        currency: tx.currency ?? 'EUR',
        type: tx.type === 'SEPA' ? 'SEPA' : 'TRANSFER',
        direction,
        status: 'COMPLETED',
        description: tx.description ?? '',
        counterpartyName: tx.counterpartyName ?? '',
        baasTransactionId: tx.id,
      },
    });

    // Send push notification
    if (direction === 'IN') {
      await notificationService.notifyTransactionReceived(
        account.userId, amount, tx.currency ?? 'EUR',
        tx.counterpartyName ?? 'Someone',
      );
    } else {
      await notificationService.notifyTransactionSent(
        account.userId, amount, tx.currency ?? 'EUR',
        tx.counterpartyName ?? 'Someone',
      );
    }
  },
};
