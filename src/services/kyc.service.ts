import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { config } from '../config/env';

const prisma = new PrismaClient();

export const kycService = {
  // ─── Initiate KYC session ──────────────────────────────────
  async initiate(userId: string): Promise<{ sdkToken: string; applicantId: string }> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new Error('USER_NOT_FOUND');

    if (config.kycProvider === 'onfido') {
      return kycService._onfidoInitiate(user);
    }
    return kycService._sumsubInitiate(user);
  },

  // ─── Onfido ────────────────────────────────────────────────
  async _onfidoInitiate(user: any): Promise<{ sdkToken: string; applicantId: string }> {
    const baseUrl = 'https://api.eu.onfido.com/v3.5';
    const headers = {
      Authorization: `Token token=${config.onfidoApiToken}`,
      'Content-Type': 'application/json',
    };

    // Create applicant
    const applicantRes = await fetch(`${baseUrl}/applicants`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ first_name: user.firstName ?? 'User', last_name: user.lastName ?? '', email: user.email }),
    });
    const applicant = await applicantRes.json() as any;

    // Create SDK token
    const tokenRes = await fetch(`${baseUrl}/sdk_token`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ applicant_id: applicant.id, referrer: '*://*/*' }),
    });
    const tokenData = await tokenRes.json() as any;

    // Save applicant ID
    await prisma.user.update({
      where: { id: user.id },
      data: { kycProviderId: applicant.id, kycStatus: 'PENDING' },
    });

    return { sdkToken: tokenData.token, applicantId: applicant.id };
  },

  // ─── Sumsub ────────────────────────────────────────────────
  async _sumsubInitiate(user: any): Promise<{ sdkToken: string; applicantId: string }> {
    const baseUrl = 'https://api.sumsub.com';
    const externalUserId = user.id;

    // Generate HMAC signature for Sumsub
    const ts = Math.floor(Date.now() / 1000).toString();
    const method = 'POST';
    const path = '/resources/applicants?levelName=basic-kyc-level';
    const body = JSON.stringify({ externalUserId });

    const hmac = crypto.createHmac('sha256', config.sumsubSecretKey);
    hmac.update(ts + method + path + body);
    const signature = hmac.digest('hex');

    const applicantRes = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'X-App-Token': config.sumsubApiKey,
        'X-App-Access-Sig': signature,
        'X-App-Access-Ts': ts,
        'Content-Type': 'application/json',
      },
      body,
    });
    const applicant = await applicantRes.json() as any;

    // Generate access token
    const tokenPath = `/resources/accessTokens?userId=${externalUserId}&levelName=basic-kyc-level`;
    const tsToken = Math.floor(Date.now() / 1000).toString();
    const hmacToken = crypto.createHmac('sha256', config.sumsubSecretKey);
    hmacToken.update(tsToken + 'POST' + tokenPath);
    const sigToken = hmacToken.digest('hex');

    const tokenRes = await fetch(`${baseUrl}${tokenPath}`, {
      method: 'POST',
      headers: {
        'X-App-Token': config.sumsubApiKey,
        'X-App-Access-Sig': sigToken,
        'X-App-Access-Ts': tsToken,
      },
    });
    const tokenData = await tokenRes.json() as any;

    await prisma.user.update({
      where: { id: user.id },
      data: { kycProviderId: applicant.id, kycStatus: 'PENDING' },
    });

    return { sdkToken: tokenData.token, applicantId: applicant.id };
  },

  // ─── Handle webhook result ─────────────────────────────────
  async handleWebhook(payload: any, signature: string, rawBody: string): Promise<void> {
    // Verify HMAC signature
    const expected = crypto
      .createHmac('sha256', config.kycWebhookSecret)
      .update(rawBody)
      .digest('hex');

    if (expected !== signature) throw new Error('INVALID_WEBHOOK_SIGNATURE');

    // Determine user by applicant ID
    const applicantId = payload.applicant_id ?? payload.applicantId;
    const user = await prisma.user.findFirst({ where: { kycProviderId: applicantId } });
    if (!user) return;

    // Map provider status to our status
    const isVerified =
      payload.status === 'complete' ||
      payload.reviewResult?.reviewAnswer === 'GREEN' ||
      payload.type === 'applicant.completed';

    const isRejected =
      payload.reviewResult?.reviewAnswer === 'RED' ||
      payload.type === 'applicant.rejected';

    if (isVerified) {
      await prisma.user.update({ where: { id: user.id }, data: { kycStatus: 'VERIFIED' } });
      // Trigger BaaS account creation asynchronously
      await kycService._onKycVerified(user.id);
    } else if (isRejected) {
      await prisma.user.update({ where: { id: user.id }, data: { kycStatus: 'REJECTED' } });
    }
  },

  // ─── After KYC verified: create BaaS account ──────────────
  async _onKycVerified(userId: string): Promise<void> {
    const { baasService } = await import('./baas.service');
    await baasService.createAccount(userId);
  },

  // ─── Get status ────────────────────────────────────────────
  async getStatus(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { kycStatus: true },
    });
    return { kycStatus: user?.kycStatus ?? 'NOT_STARTED' };
  },
};
