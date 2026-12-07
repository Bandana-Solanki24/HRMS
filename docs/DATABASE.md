# Softrica HRMS — Database Documentation

Schema source of truth: [prisma/schema.prisma](file:///Users/bandanasolanki/Softrica_HRMS/prisma/schema.prisma)

## Design Principles
1. **UUID Primary Keys & Timestamps:** All domain tables use UUID primary keys and `TIMESTAMPTZ` timestamps. Calendar-only fields (`dob`, `joining_date`, `attendance_date`, `holiday_date`, `start_date`, `end_date`) use PostgreSQL `DATE`.
2. **Multi-Role & Future SaaS Scoping:** `company_id` is present on root organizational tables (`users`, `departments`, `designations`, `shifts`, `employees`, `holidays`, `attendance_records`, `leave_types`, `leave_applications`, `notifications`, `audit_logs`).
3. **Immutability & History Preservation:**
   - `attendance_records` preserves `original_check_in_at` and `original_check_out_at` across all correction approvals.
   - `leave_approval_history` is append-only.
   - `audit_logs` is append-only.
   - Deactivated employees transition to `employment_status = INACTIVE`, `users.is_active = false`, and all `sessions` are stamped `revoked_at`, retaining all historical attendance, leave, and document records.
4. **Key Unique Constraints & Indexes:**
   - `attendance_records`: `UNIQUE(employee_id, attendance_date)`, `INDEX(company_id, attendance_date, status)`
   - `leave_balances`: `UNIQUE(employee_id, leave_type_id, cycle_year)`
   - `user_roles`: `UNIQUE(user_id, role_id)`
   - `holidays`: `UNIQUE(company_id, holiday_date)` (with `day_type`: `PUBLIC_HOLIDAY | COMPANY_HOLIDAY | SPECIAL_WORKING_DAY`)
5. **Shift Hierarchy, Overtime, Leave Overrides & Payroll Extensions:**
   - **3-Level Shifts:** `shifts` stores `break_duration_minutes`, `regular_working_hours`, `working_days_json`, and `effective_from`; `departments` stores `default_shift_id` + `shift_effective_from`; `employees` stores `default_shift_id` + `shift_effective_from`. Priority: Individual > Department > Company Default.
   - **Overtime & Comp-Off:** `overtime_records.source` (`EMPLOYEE_CLAIM | MANUAL_HR | RECURRING_SCHEDULE | AUTO_DETECTED`) and `overtime_schedules` support manual, recurring, and fixed-shift-end auto-detected OT. `leave_balances` adds `comp_off_hours_balance` and `comp_off_hours_used` for mutual-exclusion Off-Day compensation (`PAYROLL_OT` vs `COMP_OFF` Full-day/Hours).
   - **Deductions & Leave Classification:** `company_settings` adds `early_departure_grace_minutes`, `late_deduction_amount`, `early_departure_deduction_amount`, `allow_excess_leave_as_unpaid`; `attendance_records` adds `early_departure_minutes`; `leave_applications` adds `paid_days`, `unpaid_days`, `is_classification_overridden`, `override_reason`, `overridden_by_user_id`, `overridden_at`.
   - **Salary Templates, Revisions & Reopen Audit:** `salary_templates` defines reusable salary presets; `salary_structures` tracks `effective_to`, `template_id`, `revision_calculation_mode` (`PROPORTIONATE | FULL_MONTH_REVISED`), and `revision_reason`; `payroll_records` stores `total_working_days`, `late_arrivals_count`, `late_deduction_amount`, `early_departures_count`, `early_departure_deduction_amount`; `payroll_periods` stores `reopened_by_user_id`, `reopened_at`, `reopen_reason`.
