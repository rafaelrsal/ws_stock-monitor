# Stock Monitor

A real-time stock monitoring web application supporting multiple exchanges — B3 (Brasil, Bolsa,
Balcão), NYSE, and NASDAQ. Track custom portfolios, get live price updates over WebSockets,
configure price alerts, and receive notifications across browser push, email, and SMS channels.

## Tech Stack

| Layer      | Technology                                                                 |
|------------|-----------------------------------------------------------------------------|
| Frontend   | Vite, React 18, TypeScript, React Router v6, TailwindCSS, React Query, Socket.IO client |
| Backend    | Express.js, TypeScript, Socket.IO, Prisma ORM, JWT auth, node-cron          |
| Database   | PostgreSQL                                                                  |
| Monorepo   | npm workspaces (`packages/frontend`, `packages/backend`)                   |

## Architecture Overview

```
┌─────────────┐        REST (JWT)        ┌──────────────┐        Prisma        ┌────────────┐
│   Frontend  │ ───────────────────────► │   Backend    │ ───────────────────► │ PostgreSQL │
│ (Vite/React)│ ◄─────────────────────── │  (Express)   │ ◄─────────────────── │            │
└──────┬──────┘        WebSocket         └──────┬───────┘                     └────────────┘
       │              (Socket.IO)               │
       │ ◄───────────────────────────────────────┘
       │        live price updates per portfolio room
       ▼
 Alert engine evaluates each price tick against user-configured thresholds and
 dispatches notifications via a strategy-pattern NotificationService
 (Browser Push / Email / SMS).
```

- **Auth**: JWT access tokens (15 min, sent in `Authorization: Bearer`) + refresh tokens
  (7 days, stored as an httpOnly cookie and in the `RefreshToken` table). The frontend Axios
  client automatically refreshes expired access tokens.
- **Real-time prices**: `marketDataService` simulates quotes across all three exchanges via a
  bounded random walk for 40 tickers (10 B3 stocks, 10 B3 FIIs, 10 NYSE stocks, 10 NASDAQ stocks).
  Replace this service with a real market-data provider when available.
- **WebSocket rooms**: each portfolio has its own Socket.IO room; the server pushes price
  updates on a per-portfolio timer that respects the portfolio's configured refresh interval
  (5s / 10s / 30s / 1m / 5m).
- **In-memory price cache**: `stockService` keeps a `Map` of the latest quote per ticker
  (see `TODO` in the code for swapping in Redis for multi-instance deployments).
- **Alert engine**: every price tick is checked against each user's `ACTIVE` alerts; a breach
  flips the alert to `TRIGGERED` and fans out through `notificationService`, which uses a
  strategy per channel (`BROWSER_PUSH`, `EMAIL`, `SMS`).

## Project Structure

```
/
├── packages/
│   ├── backend/            Express + Prisma + Socket.IO API
│   │   ├── prisma/          schema.prisma, seed.ts
│   │   └── src/
│   │       ├── config/       env.ts
│   │       ├── middleware/    auth.ts, roleGuard.ts
│   │       ├── routes/        auth, portfolios, stocks, alerts, notifications, admin
│   │       ├── services/      authService, portfolioService, stockService, alertService,
│   │       │                  notificationService, marketDataService
│   │       ├── websocket/     stockSocket.ts
│   │       └── utils/         errors.ts
│   └── frontend/           Vite + React SPA
│       └── src/
│           ├── api/          client.ts (axios + refresh interceptor)
│           ├── contexts/      AuthContext.tsx
│           ├── hooks/         useAuth, useStockSocket, useAlerts
│           ├── components/    Layout, StockCard, ProtectedRoute, AdminRoute
│           └── pages/         Login, Register, Dashboard, PortfolioDetail, Alerts,
│                              NotificationSettings, admin/*
```

## Prerequisites

- Node.js 18+
- A running PostgreSQL instance

## Setup

1. **Install dependencies** (from the repo root, resolves both workspaces):

   ```bash
   npm install
   ```

2. **Configure environment variables**:

   ```bash
   cp .env.example .env
   # Edit .env and set at least DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
   ```

   The backend also reads a `.env` in `packages/backend/` if present; the root `.env.example`
   covers every variable used by both packages.

3. **Set up the database**:

   ```bash
   npm run prisma:generate --workspace=packages/backend
   npm run prisma:migrate --workspace=packages/backend
   npm run prisma:seed --workspace=packages/backend
   ```

   The seed script creates:
   - An admin user: `admin@stockmonitor.com` / `Admin@123` (override via `SEED_ADMIN_*` env vars)
   - The 3 supported exchanges (B3, NYSE, NASDAQ) and 40 stocks/FIIs across them

4. **Run the app in development** (starts both backend and frontend):

   ```bash
   npm run dev
   ```

   - Backend: http://localhost:4000
   - Frontend: http://localhost:5173

## Environment Variables

See [`.env.example`](./.env.example) for the full list, including:

- `DATABASE_URL` — PostgreSQL connection string
- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` — JWT signing secrets
- `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` — token lifetimes (default `15m` / `7d`)
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` — Web Push keys (generate with `npx web-push generate-vapid-keys`)
- `EMAIL_PROVIDER` / `EMAIL_API_KEY` — placeholder for Azure Communication Services / SendGrid
- `SMS_PROVIDER` / `SMS_API_KEY` — placeholder for Azure Communication Services / Twilio
- `VITE_API_URL` / `VITE_WS_URL` — frontend API and WebSocket base URLs

## Available Scripts (root)

| Script                  | Description                                  |
|--------------------------|-----------------------------------------------|
| `npm run dev`            | Run backend + frontend dev servers            |
| `npm run build`          | Build both packages for production            |
| `npm run start`          | Start the production backend                  |
| `npm run prisma:generate`| Generate the Prisma client                    |
| `npm run prisma:migrate` | Run Prisma migrations (dev)                   |
| `npm run prisma:seed`    | Seed the admin user and stock catalog         |
| `npm run lint`           | Lint both packages                            |

## Features

- **Auth**: register/login/logout/refresh, bcrypt password hashing, role-based access (`ADMIN`, `USER`)
- **Admin dashboard**: list/create/edit/deactivate users, manage roles
- **Portfolios**: CRUD, add/remove tickers across B3/NYSE/NASDAQ, configurable refresh interval per portfolio
- **Real-time prices**: mock multi-exchange data provider + Socket.IO price streaming per portfolio room
- **Price alerts**: upper/lower thresholds, `ACTIVE` → `TRIGGERED` → `DISMISSED` lifecycle
- **Notifications**: strategy pattern across `BROWSER_PUSH` / `EMAIL` / `SMS`, with history log
- **Multi-exchange support**: B3 🇧🇷, NYSE 🇺🇸, and NASDAQ 🇺🇸, with currency-aware pricing (BRL/USD),
  exchange filters, and per-exchange market-open/closed indicators

## Notes & TODOs

- The price feed is a **mock/random-walk simulation** — swap `marketDataService.ts` for a real
  market-data integration before production use.
- The in-memory price cache is a placeholder for Redis in multi-instance deployments (see TODO
  comment in `stockService.ts`).
- Email and SMS notification strategies are placeholders — wire up Azure Communication Services,
  SendGrid, or Twilio credentials in `notificationService.ts`.
