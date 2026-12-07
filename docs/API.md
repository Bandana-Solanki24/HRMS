# Softrica HRMS — Phase 1 API Documentation

All endpoints return JSON `{ ok: true, data }` on success or `{ ok: false, error, details? }` on error. Protected routes require the HTTP-only `softrica_hrms_session` cookie (or `Authorization: Bearer <token>`).

## Health & Auth
- `GET /api/health` — Database healthcheck (`200` healthy, `503` unhealthy).
- `POST /api/auth/login` — Email/password authentication; rejects inactive/deactivated users (`403`); issues DB-backed session cookie; writes `USER_LOGIN` audit log.
- `POST /api/auth/logout` — Revokes active session token and clears cookie.
- `GET /api/auth/me` — Returns current `AuthContext`, unread notifications count, company settings, today's attendance, and resolved effective shift (`assignedShift`: Individual > Department > Company Default).

## Employees & Document Vault
- `GET /api/employees` — Scoped list (`search`, `departmentId`, `designationId`, `status`). Project Managers only see basic identity for assigned project members.
- `POST /api/employees` — Creates user, role assignments, employee profile, and current-year leave balances (`employees.create`).
- `GET /api/employees/[id]` — Scoped employee profile (`canViewEmployeeProfile`).
- `PATCH /api/employees/[id]` — HR/Admin full update OR employee self-update of permitted contact/emergency fields.
- `DELETE /api/employees/[id]` — Deactivates employee with mandatory `reason`, disables login, revokes all active sessions, and preserves historical data.
- `POST /api/employees/[id]/documents` — Multipart upload (`file`, `category`) to private storage (`documents.manage.all`).
- `GET /api/documents/[docId]` — Authorized file download with `DOCUMENT_DOWNLOADED` audit log (`SELF` or `documents.read.all`).
- `DELETE /api/documents/[docId]` — Soft-delete document (`documents.manage.all`).

## Attendance, Corrections & Overtime
- `POST /api/attendance/punch` — `{ action: "CHECK_IN" | "CHECK_OUT", isWfh?, notes? }`. Evaluates shift + grace period in company timezone (`Asia/Kolkata` default).
- `GET /api/attendance` — Attendance logs (`employeeId`, `startDate`, `endDate`, `team=true`). Blocked for Project Manager-only scope.
- `GET /api/attendance/corrections` — `?scope=self|team`.
- `POST /api/attendance/corrections` — Submit missed-punch correction request and notify reporting manager.
- `PATCH /api/attendance/corrections/[id]` — `{ decision: "APPROVED" | "REJECTED", comment? }`. Self-approval blocked. Preserves `originalCheckInAt`/`originalCheckOutAt`.
- `GET /api/attendance/overtime` — `?scope=self|team`.
- `POST /api/attendance/overtime` — Submit overtime claim (`PAYROLL_OT` or `COMP_OFF`).
- `PATCH /api/attendance/overtime/[id]` — Approve/reject overtime request (`compensateAs`: `PAYROLL_OT` or `COMP_OFF` with `compOffUnit`: `FULL_DAY` or `HOURS`, mutually exclusive). Self-approval blocked.
- `POST /api/attendance/overtime/allocate` — Manual HR overtime allocation for single date, multiple dates, or date range (`attendance.manage.all`).
- `GET /api/attendance/overtime/schedules`, `POST /api/attendance/overtime/schedules`, `DELETE /api/attendance/overtime/schedules?id=...` — Recurring overtime schedules (weekdays/Saturday rules within date bounds).
- `POST /api/attendance/manual` — HR/Admin manual attendance entry/update with mandatory `reason` (blocked on finalized payroll months; preserves `originalCheckInAt`/`originalCheckOutAt`; writes `AuditLog`; triggers auto-OT recalculation).
- `GET /api/attendance/summary` — Monthly attendance summary (`?year=&month=&scope=self|team|all&employeeId=`), including `totalWorkingDays`, `earlyDeparturesCount`, and `missingAttendanceDays`.

## Salary Structures, Monthly Payroll & Payslips
- `GET /api/payroll/templates`, `POST /api/payroll/templates` — Manage reusable Salary Templates (`salary_structure.manage`).
- `GET /api/payroll/salary-structures`, `POST /api/payroll/salary-structures` — View salary structures + `revisionHistory` and create/revise effective-dated employee salary structures (`templateId`, `revisionCalculationMode`: `PROPORTIONATE` or `FULL_MONTH_REVISED`, `revisionReason`).
- `GET /api/payroll/periods`, `POST /api/payroll/periods` — List monthly payroll runs and generate/recalculate automated monthly payroll using Working Days denominator, 2× hourly OT rate, late/early deductions, and mid-month revisions (`{ year, month, notes? }`; blocked once `FINALIZED`).
- `GET /api/payroll/periods/[id]`, `PATCH /api/payroll/periods/[id]` — Inspect period records + pre-finalization warnings (`missingAttendanceTotal` included), mark `REVIEWED`, or `FINALIZED` (locks period and publishes payslips).
- `POST /api/payroll/periods/[id]/reopen` — Super Admin override (`payroll.reopen`) to reopen a `FINALIZED` payroll period with mandatory `reason` and audit logging.
- `POST /api/payroll/adjustments` — Add audited manual allowances, bonuses, or deductions (`reason` required; blocked on `FINALIZED` periods; preserves late/early arrival deductions).
- `GET /api/payroll/records/[id]`, `PATCH /api/payroll/records/[id]` — Inspect detailed salary breakdown (`SELF` only if published, or HR/Admin) and update payment status (`PENDING`, `PARTIALLY_PAID`, `PAID`).
- `GET /api/payroll/records/[id]/pdf` — Download formatted PDF Salary Slip (`application/pdf`; HR/Admin or own published payslip).
- `GET /api/payroll/my-payslips` — List authenticated employee's own finalized and published salary slips.

## Leave Management & Holidays
- `GET /api/leaves/types`, `POST /api/leaves/types` — List and configure leave types.
- `GET /api/leaves/balances`, `POST /api/leaves/balances` — View balances or record HR balance adjustments.
- `GET /api/leaves/applications`, `POST /api/leaves/applications` — List (`scope=self|team|all`, `status`) and submit leave applications (full/half day, overlap check, holiday/weekly-off exclusion, excess leave split to unpaid when enabled, Comp-Off hours/day deduction).
- `PATCH /api/leaves/applications/[id]` — `APPROVED`, `REJECTED` (comment required), `CANCELLED`, `CANCELLATION_REQUESTED`, `CANCELLATION_APPROVED` (reverses balance + attendance sync), `CANCELLATION_REJECTED`.
- `POST /api/leaves/applications/[id]/override` — HR/Admin classification override (`leaves.override.classification`) to reclassify `paidDays`/`unpaidDays` with mandatory `reason`.
- `GET /api/holidays`, `POST /api/holidays`, `DELETE /api/holidays?id=...` — Company working calendar management (`PUBLIC_HOLIDAY`, `COMPANY_HOLIDAY`, `SPECIAL_WORKING_DAY`).

## Dashboard, Notifications, Reports & Settings
- `GET /api/dashboard` — Role-adaptive dashboard payload.
- `GET /api/notifications`, `PATCH /api/notifications` — Notification inbox and mark-read actions.
- `GET /api/reports/export` — `?type=attendance|leave|employees&startDate=&endDate=&departmentId=&format=csv`.
- `GET /api/departments`, `POST /api/departments`
- `GET /api/designations`, `POST /api/designations`
- `GET /api/shifts`, `POST /api/shifts`
- `POST /api/shifts/assign` — Assign default shifts (`shifts.manage`) at Company, Department, or Employee level with `effectiveFrom` date.
- `GET /api/settings/company`, `PATCH /api/settings/company`
- `GET /api/settings/roles`, `PATCH /api/settings/roles`
- `GET /api/audit-logs`
