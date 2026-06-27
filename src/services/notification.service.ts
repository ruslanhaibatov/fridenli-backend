import { PrismaClient } from '@prisma/client';
import admin from 'firebase-admin';
import { config } from '../config/env';

const prisma = new PrismaClient();

// Initialize Firebase Admin once
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: config.firebaseProjectId,
      clientEmail: config.firebaseClientEmail,
      privateKey: config.firebasePrivateKey.replace(/\\n/g, '\n'),
    }),
  });
}

export const notificationService = {
  // ─── Push notification to user ─────────────────────────────
  async sendToUser(userId: string, payload: { title: string; body: string; data?: Record<string, string> }) {
    // Save notification to DB
    await prisma.notification.create({
      data: {
        userId,
        type: 'TRANSACTION',
        title: payload.title,
        body: payload.body,
        metadata: payload.data ?? {},
      },
    });

    // Get user devices
    const devices = await prisma.device.findMany({ where: { userId } });
    if (!devices.length) return;

    // Send push to each device
    const messages = devices.map((d) => ({
      token: d.fcmToken,
      notification: { title: payload.title, body: payload.body },
      data: payload.data ?? {},
      apns: { payload: { aps: { sound: 'default', badge: 1 } } },
      android: { priority: 'high' as const },
    }));

    try {
      await admin.messaging().sendEach(messages);
    } catch (err) {
      console.error('Push notification failed:', err);
    }
  },

  // ─── Transaction received ──────────────────────────────────
  async notifyTransactionReceived(userId: string, amount: number, currency: string, fromName: string) {
    const formatted = new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(amount);
    await notificationService.sendToUser(userId, {
      title: 'Получено',
      body: `+${formatted} от ${fromName}`,
      data: { type: 'TRANSACTION_IN' },
    });
  },

  // ─── Transaction sent ─────────────────────────────────────
  async notifyTransactionSent(userId: string, amount: number, currency: string, toName: string) {
    const formatted = new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(amount);
    await notificationService.sendToUser(userId, {
      title: 'Отправлено',
      body: `-${formatted} для ${toName}`,
      data: { type: 'TRANSACTION_OUT' },
    });
  },

  // ─── Security alert ────────────────────────────────────────
  async notifyNewLogin(userId: string) {
    await notificationService.sendToUser(userId, {
      title: 'Новый вход в аккаунт',
      body: 'Вход выполнен с нового устройства. Это были вы?',
      data: { type: 'SECURITY' },
    });
  },
};
