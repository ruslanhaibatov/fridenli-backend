// Fridenli Backend — Environment Configuration
// All env vars are validated at startup

function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

function optional(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

export const config = {
  // Server
  port: parseInt(optional('PORT', '3000'), 10),
  nodeEnv: optional('NODE_ENV', 'development'),
  apiPrefix: optional('API_PREFIX', '/v1'),

  // Database
  databaseUrl: required('DATABASE_URL'),

  // Redis
  redisUrl: optional('REDIS_URL', 'redis://localhost:6379'),

  // JWT
  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET'),
  jwtAccessTtl: optional('JWT_ACCESS_TTL', '15m'),   // 15 minutes
  jwtRefreshTtl: optional('JWT_REFRESH_TTL', '30d'),  // 30 days

  // Twilio (SMS)
  twilioAccountSid: required('TWILIO_ACCOUNT_SID'),
  twilioAuthToken: required('TWILIO_AUTH_TOKEN'),
  twilioPhoneNumber: required('TWILIO_PHONE_NUMBER'),

  // Resend (Email)
  resendApiKey: required('RESEND_API_KEY'),
  emailFrom: optional('EMAIL_FROM', 'hello@fridenli.de'),

  // Firebase (Push)
  firebaseProjectId: required('FIREBASE_PROJECT_ID'),
  firebaseClientEmail: required('FIREBASE_CLIENT_EMAIL'),
  firebasePrivateKey: required('FIREBASE_PRIVATE_KEY'),

  // KYC Provider
  kycProvider: optional('KYC_PROVIDER', 'onfido'), // onfido | sumsub
  onfidoApiToken: optional('ONFIDO_API_TOKEN', ''),
  sumsubApiKey: optional('SUMSUB_API_KEY', ''),
  sumsubSecretKey: optional('SUMSUB_SECRET_KEY', ''),
  kycWebhookSecret: required('KYC_WEBHOOK_SECRET'),

  // BaaS Partner
  baasProvider: optional('BAAS_PROVIDER', 'swan'), // solaris | swan
  baasApiKey: required('BAAS_API_KEY'),
  baasApiUrl: required('BAAS_API_URL'),
  baasWebhookSecret: required('BAAS_WEBHOOK_SECRET'),

  // Sentry
  sentryDsn: optional('SENTRY_DSN', ''),
} as const;

export type Config = typeof config;
