import { FastifyInstance } from 'fastify';
import { authService } from '../services/auth.service';
import { authGuard } from '../middleware/authGuard';

export async function authRoutes(app: FastifyInstance) {
  // POST /auth/send-otp
  app.post('/auth/send-otp', async (req, reply) => {
    const { phone } = req.body as { phone: string };
    if (!phone) return reply.status(400).send({ message: 'Phone is required' });

    await authService.sendOtp(phone);
    return reply.send({ data: { message: 'OTP sent successfully' } });
  });

  // POST /auth/verify-otp
  app.post('/auth/verify-otp', async (req, reply) => {
    const { phone, code } = req.body as { phone: string; code: string };
    try {
      const result = await authService.verifyOtp(phone, code);
      return reply.send({ data: result });
    } catch (e: any) {
      if (e.message === 'INVALID_OTP' || e.message === 'OTP_EXPIRED') {
        return reply.status(400).send({ message: 'Invalid or expired code' });
      }
      throw e;
    }
  });

  // POST /auth/register
  app.post('/auth/register', async (req, reply) => {
    const body = req.body as { phone: string; otpToken: string; email: string; password: string };
    try {
      const result = await authService.register(body);
      return reply.status(201).send({ data: result });
    } catch (e: any) {
      if (e.message === 'USER_ALREADY_EXISTS') {
        return reply.status(409).send({ message: 'User with this phone or email already exists' });
      }
      if (e.message === 'INVALID_OTP_TOKEN') {
        return reply.status(401).send({ message: 'Invalid session. Please start over.' });
      }
      throw e;
    }
  });

  // POST /auth/login
  app.post('/auth/login', async (req, reply) => {
    const { email, password } = req.body as { email: string; password: string };
    try {
      const result = await authService.login(email, password);
      return reply.send({ data: result });
    } catch {
      return reply.status(401).send({ message: 'Incorrect email or password' });
    }
  });

  // POST /auth/refresh
  app.post('/auth/refresh', async (req, reply) => {
    const { refreshToken } = req.body as { refreshToken: string };
    try {
      const tokens = await authService.refresh(refreshToken);
      return reply.send({ data: tokens });
    } catch {
      return reply.status(401).send({ message: 'Session expired. Please log in again.' });
    }
  });

  // POST /auth/logout
  app.post('/auth/logout', { preHandler: authGuard }, async (req, reply) => {
    const { refreshToken } = req.body as { refreshToken: string };
    await authService.logout(refreshToken);
    return reply.send({ data: { message: 'Logged out successfully' } });
  });

  // GET /auth/me
  app.get('/auth/me', { preHandler: authGuard }, async (req, reply) => {
    const user = await authService.getUser(req.userId);
    if (!user) return reply.status(404).send({ message: 'User not found' });
    return reply.send({ data: user });
  });
}
