# Softrica HRMS — Softrica Innovation Private Limited

Internal Human Resource Management System (Phase 1 Core HR MVP implemented; architecture prepared for Phases 2–5 and future multi-tenant SaaS evolution).

## Tech Stack
- **Frontend & API:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Database & ORM:** PostgreSQL 16 + Prisma ORM (`prisma/schema.prisma`)
- **Validation & Security:** Zod, DB-backed revocable sessions, RBAC + scoped ABAC, immutable `AuditLog`
- **Testing:** Vitest (unit/integration), Playwright (E2E)

## Quick Start (Local Development)
1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL via Docker:
   ```bash
   docker compose up -d postgres
   ```
3. Push schema & seed demo accounts:
   ```bash
   npx prisma generate
   npx prisma db push
   npm run db:seed
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Seeded demo credentials (default password: `Softrica@123`):
   - Super Admin: `admin@softrica.in`
   - HR Admin: `hr@softrica.in`
   - Reporting + Project Manager (dual role): `manager@softrica.in`
   - Project Manager only: `pm@softrica.in`
   - Employee: `employee@softrica.in`

## Documentation
- [API Documentation](file:///Users/bandanasolanki/Softrica_HRMS/docs/API.md)
- [Database Documentation](file:///Users/bandanasolanki/Softrica_HRMS/docs/DATABASE.md)
- [Technical Decision Records](file:///Users/bandanasolanki/Softrica_HRMS/docs/DECISIONS.md)
- [Pending Policy Confirmations](file:///Users/bandanasolanki/Softrica_HRMS/docs/PENDING_POLICIES.md)
- [Test Results](file:///Users/bandanasolanki/Softrica_HRMS/docs/TEST_RESULTS.md)
