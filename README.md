# Fridenli Backend API

> Node.js + TypeScript + Fastify — REST API for the Fridenli neobank app.

---

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 LTS |
| Framework | Fastify 4 |
| Language | TypeScript 5 |
| Database | PostgreSQL 15 |
| ORM | Prisma |
| Cache / Queues | Redis + BullMQ |
| Auth | JWT (access + refresh tokens) |
| SMS | Twilio |
| Email | Resend |
| Push | Firebase Admin SDK |
| KYC | Onfido / Sumsub |
| BaaS | Solaris Bank / Swan.io |
| Infra | Hetzner Cloud (Docker) |
| CI/CD | GitHub Actions |
| Monitoring | Sentry |

---

## Project Structure

```
src/
├── routes/
│   ├── auth.routes.ts
│   ├── account.routes.ts
│   ├── transfers.routes.ts
│   ├── cards.routes.ts
│   ├── kyc.routes.ts
│   └── devices.routes.ts
├── controllers/
│   ├── auth.controller.ts
│   ├── account.controller.ts
│   ├── transfers.controller.ts
│   ├── cards.controller.ts
│   └── kyc.controller.ts
├── services/
│   ├── auth.service.ts
│   ├── baas.service.ts
│   ├── kyc.service.ts
│   ├── notification.service.ts
│   └── sms.service.ts
├── middleware/
│   ├── authGuard.ts
│   └── errorHandler.ts
├── models/
│   └── schema.prisma
├── config/
│   └── env.ts
└── utils/
    ├── jwt.ts
    ├── hash.ts
    └── ibanValidator.ts
```

---

## API Endpoints

### Auth
```
POST /auth/send-otp        Send OTP to phone
POST /auth/verify-otp      Verify OTP, get otpToken
POST /auth/register        Complete registration
POST /auth/login           Login with email + password
POST /auth/refresh         Refresh JWT
POST /auth/logout          Logout
GET  /auth/me              Get current user
```

### Account
```
GET  /account              Balance + IBAN (real-time from BaaS)
GET  /account/transactions Transaction history
GET  /account/transactions/:id  Single transaction
GET  /account/statement    PDF statement
```

### Transfers
```
GET  /transfers/recipient?phone=  Find recipient
POST /transfers/validate-iban     Validate IBAN
POST /transfers/internal          Internal transfer
POST /transfers/sepa              SEPA transfer
```

### Cards
```
GET  /cards                List cards
POST /cards/virtual        Issue virtual card
POST /cards/:id/freeze     Freeze card
POST /cards/:id/unfreeze   Unfreeze card
GET  /cards/:id/details    Card details (PIN protected)
POST /cards/:id/apple-pay-token
POST /cards/:id/google-pay-token
```

### KYC
```
POST /kyc/initiate         Start KYC session
GET  /kyc/status           Get verification status
POST /kyc/webhook          KYC provider webhook (Onfido/Sumsub)
```

### Webhooks (from BaaS)
```
POST /webhooks/baas        BaaS transaction events
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Set up environment variables
cp .env.example .env
# Fill in your keys in .env

# Start PostgreSQL and Redis (Docker)
docker-compose up -d

# Run database migrations
npx prisma migrate dev

# Start development server
npm run dev
```

---

## Environment Variables

See `.env.example` for all required variables.

---

*Fridenli Backend — secure, fast, German-regulated.*
