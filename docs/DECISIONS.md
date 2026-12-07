# Technical Decision Records (TDR)

## TDR-001: Modular Monolith with Next.js App Router + Domain Services
- **Decision:** Use Next.js App Router (TypeScript) for UI + REST Route Handlers, delegating all business logic to pure calculators and transactional domain services under `src/modules/`.
- **Rationale:** Zero duplication of validation (shared Zod schemas), strict server-side authorization, and clean extraction path if Softrica scales into a multi-tenant SaaS later.

## TDR-002: Database-Backed Revocable Sessions
- **Decision:** Store HMAC-SHA256 hashed random tokens in `sessions` table alongside HTTP-only cookies rather than stateless JWTs alone.
- **Rationale:** Employee deactivation or login disablement must revoke active sessions immediately without waiting for JWT expiry.

## TDR-003: Dual-Scope RBAC + ABAC Isolation
- **Decision:** Permissions are evaluated on the backend combining role permissions (`user_roles -> role_permissions`) with relationship scopes (`SELF`, `DIRECT_REPORTS`, `PROJECT_TEAM`, `COMPANY`).
- **Rationale:** Supports combined `Reporting Manager` + `Project Manager` responsibilities on one account while strictly blocking `Project Manager` access to confidential HR/attendance/leave/document records.

## TDR-004: Configurable Policy Engine in Phase 1
- **Decision:** Shift timings, grace minutes, working days, WFH toggle, half-day/full-day thresholds, and leave types are stored in `company_settings`, `shifts`, and `leave_types` rather than hardcoded.
- **Rationale:** Complies with rule "Do not make assumptions about company policies" while enabling immediate Phase 1 operation.
