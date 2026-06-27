import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { generateJwt, verifyJwt } from '../utils/jwt';
import { smsService } from './sms.service';
import { config } from '../config/env';

const prisma = new PrismaClient();

// Generate 6-digit OTP
function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export const authService = {
  // ─── Send OTP ──────────────────────────────────────────────
  async sendOtp(phone: string): Promise<void> {
    const code = generateOtp();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Save OTP to DB (upsert: one code per phone at a time)
    await prisma.otpCode.deleteMany({ where: { phone } });
    await prisma.otpCode.create({ data: { phone, code, expiresAt } });

    // Send via Twilio
    await smsService.send(phone, `Your Fridenli code: ${code}. Valid for 5 minutes.`);
  },

  // ─── Verify OTP ────────────────────────────────────────────
  async verifyOtp(phone: string, code: string): Promise<{ otpToken: string }> {
    const record = await prisma.otpCode.findFirst({
      where: { phone, code },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) throw new Error('INVALID_OTP');
    if (record.expiresAt < new Date()) throw new Error('OTP_EXPIRED');

    // Delete used OTP
    await prisma.otpCode.delete({ where: { id: record.id } });

    // Short-lived token to continue registration
    const otpToken = generateJwt({ phone, type: 'otp' }, '10m', config.jwtAccessSecret);
    return { otpToken };
  },

  // ─── Register ──────────────────────────────────────────────
  async register(payload: {
    phone: string;
    otpToken: string;
    email: string;
    password: string;
  }) {
    // Verify OTP token
    const decoded = verifyJwt(payload.otpToken, config.jwtAccessSecret) as any;
    if (decoded.phone !== payload.phone || decoded.type !== 'otp') {
      throw new Error('INVALID_OTP_TOKEN');
    }

    // Check duplicates
    const existing = await prisma.user.findFirst({
      where: { OR: [{ phone: payload.phone }, { email: payload.email }] },
    });
    if (existing) throw new Error('USER_ALREADY_EXISTS');

    const passwordHash = await bcrypt.hash(payload.password, 12);

    const user = await prisma.user.create({
      data: {
        phone: payload.phone,
        email: payload.email.toLowerCase(),
        passwordHash,
      },
    });

    const tokens = await authService._issueTokens(user.id);
    return { user, tokens };
  },

  // ─── Login ─────────────────────────────────────────────────
  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) throw new Error('INVALID_CREDENTIALS');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new Error('INVALID_CREDENTIALS');

    const tokens = await authService._issueTokens(user.id);
    return { user, tokens };
  },

  // ─── Refresh tokens ────────────────────────────────────────
  async refresh(refreshToken: string) {
    const record = await prisma.refreshToken.findUnique({ where: { token: refreshToken } });
    if (!record || record.expiresAt < new Date()) throw new Error('INVALID_REFRESH_TOKEN');

    // Rotate: delete old, issue new
    await prisma.refreshToken.delete({ where: { id: record.id } });
    return authService._issueTokens(record.userId);
  },

  // ─── Logout ────────────────────────────────────────────────
  async logout(refreshToken: string) {
    await prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
  },

  // ─── Get user ──────────────────────────────────────────────
  async getUser(userId: string) {
    return prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, phone: true, email: true,
        firstName: true, lastName: true,
        kycStatus: true, language: true, createdAt: true,
      },
    });
  },

  // ─── Internal: issue access + refresh tokens ───────────────
  async _issueTokens(userId: string) {
    const accessToken = generateJwt({ userId }, config.jwtAccessTtl, config.jwtAccessSecret);

    const refreshToken = generateJwt({ userId }, config.jwtRefreshTtl, config.jwtRefreshSecret);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    await prisma.refreshToken.create({ data: { userId, token: refreshToken, expiresAt } });

    return { accessToken, refreshToken };
  },
};
