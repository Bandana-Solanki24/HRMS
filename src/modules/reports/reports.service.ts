import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http";
import { AuthContext, hasAnyPermission, hasPermission, PERMISSIONS } from "@/lib/rbac";
import { formatDateOnly, toDateOnly } from "@/lib/timezone";

export interface ReportFilters {
  type: "attendance" | "leave" | "employees" | "payroll";
  startDate?: string;
  endDate?: string;
  departmentId?: string;
  employeeId?: string;
  year?: number;
  month?: number;
}

export async function generateReportRows(ctx: AuthContext, filters: ReportFilters) {
  const canAttendanceAll = hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_ALL);
  const canAttendanceTeam = hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_TEAM);
  const canLeaveAll = hasPermission(ctx, PERMISSIONS.LEAVES_READ_ALL);
  const canLeaveTeam = hasPermission(ctx, PERMISSIONS.LEAVES_READ_TEAM);
  const canEmpAll = hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_ALL);
  const canEmpTeam = hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_TEAM);

  if (filters.type === "attendance") {
    if (!canAttendanceAll && !canAttendanceTeam) {
      throw new ApiError(403, "Forbidden: attendance reports require Manager or HR access");
    }
    const records = await prisma.attendanceRecord.findMany({
      where: {
        companyId: ctx.companyId,
        ...(!canAttendanceAll ? { employeeId: { in: ctx.directReportIds } } : {}),
        ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
        ...(filters.departmentId ? { employee: { departmentId: filters.departmentId } } : {}),
        ...(filters.startDate || filters.endDate
          ? {
              attendanceDate: {
                ...(filters.startDate ? { gte: toDateOnly(filters.startDate) } : {}),
                ...(filters.endDate ? { lte: toDateOnly(filters.endDate) } : {}),
              },
            }
          : {}),
      },
      include: {
        employee: {
          select: {
            employeeCode: true,
            firstName: true,
            lastName: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: [{ attendanceDate: "desc" }],
      take: 1000,
    });

    return records.map((r) => ({
      Date: formatDateOnly(r.attendanceDate),
      EmployeeID: r.employee.employeeCode,
      EmployeeName: `${r.employee.firstName} ${r.employee.lastName}`,
      Department: r.employee.department?.name ?? "",
      Status: r.status,
      WFH: r.isWfh ? "Yes" : "No",
      CheckInUTC: r.checkInAt ? r.checkInAt.toISOString() : "",
      CheckOutUTC: r.checkOutAt ? r.checkOutAt.toISOString() : "",
      LateMinutes: r.lateMinutes,
      WorkedHours: (r.workedMinutes / 60).toFixed(2),
      OvertimeMinutes: r.overtimeMinutes,
      Source: r.source,
    }));
  }

  if (filters.type === "leave") {
    if (!canLeaveAll && !canLeaveTeam) {
      throw new ApiError(403, "Forbidden: leave reports require Manager or HR access");
    }
    const apps = await prisma.leaveApplication.findMany({
      where: {
        companyId: ctx.companyId,
        ...(!canLeaveAll ? { employeeId: { in: ctx.directReportIds } } : {}),
        ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
        ...(filters.departmentId ? { employee: { departmentId: filters.departmentId } } : {}),
        ...(filters.startDate || filters.endDate
          ? {
              startDate: {
                ...(filters.startDate ? { gte: toDateOnly(filters.startDate) } : {}),
                ...(filters.endDate ? { lte: toDateOnly(filters.endDate) } : {}),
              },
            }
          : {}),
      },
      include: {
        leaveType: { select: { code: true, name: true } },
        employee: {
          select: {
            employeeCode: true,
            firstName: true,
            lastName: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: [{ startDate: "desc" }],
      take: 1000,
    });

    return apps.map((a) => ({
      EmployeeID: a.employee.employeeCode,
      EmployeeName: `${a.employee.firstName} ${a.employee.lastName}`,
      Department: a.employee.department?.name ?? "",
      LeaveType: a.leaveType.name,
      StartDate: formatDateOnly(a.startDate),
      EndDate: formatDateOnly(a.endDate),
      Portion: a.dayPortion,
      TotalDays: Number(a.totalDays).toFixed(1),
      Status: a.status,
      Reason: a.reason,
    }));
  }

  if (filters.type === "payroll") {
    if (!hasAnyPermission(ctx, [PERMISSIONS.PAYROLL_READ_ALL, PERMISSIONS.PAYROLL_MANAGE, PERMISSIONS.REPORTS_PAYROLL])) {
      throw new ApiError(403, "Forbidden: payroll reports require HR/Admin access");
    }

    const records = await prisma.payrollRecord.findMany({
      where: {
        companyId: ctx.companyId,
        ...(filters.year || filters.month
          ? {
              payrollPeriod: {
                ...(filters.year ? { year: filters.year } : {}),
                ...(filters.month ? { month: filters.month } : {}),
              },
            }
          : {}),
        ...(filters.departmentId ? { employee: { departmentId: filters.departmentId } } : {}),
        ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
      },
      include: {
        payrollPeriod: { select: { year: true, month: true, status: true } },
        employee: {
          select: {
            employeeCode: true,
            firstName: true,
            lastName: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: [
        { payrollPeriod: { year: "desc" } },
        { payrollPeriod: { month: "desc" } },
        { employee: { employeeCode: "asc" } },
      ],
      take: 1000,
    });

    return records.map((r) => ({
      Period: `${r.payrollPeriod.year}-${String(r.payrollPeriod.month).padStart(2, "0")}`,
      PeriodStatus: r.payrollPeriod.status,
      EmployeeID: r.employee.employeeCode,
      EmployeeName: `${r.employee.firstName} ${r.employee.lastName}`,
      Department: r.employee.department?.name ?? "",
      MonthlyFixedSalary: Number(r.monthlyFixedSalary).toFixed(2),
      WorkingDays: r.totalWorkingDays,
      CalendarDays: r.totalCalendarDays,
      PresentDays: Number(r.presentDays).toFixed(1),
      PaidLeaveDays: Number(r.paidLeaveDays).toFixed(1),
      UnpaidLeaveDays: Number(r.unpaidLeaveDays).toFixed(1),
      AbsentDays: Number(r.absentDays).toFixed(1),
      PayableDays: Number(r.payableDays).toFixed(1),
      DailySalary: Number(r.dailySalary).toFixed(2),
      AttendanceSalary: Number(r.attendanceSalary).toFixed(2),
      ApprovedOTHours: Number(r.approvedOvertimeHours).toFixed(2),
      OvertimeAmount: Number(r.overtimeAmount).toFixed(2),
      AdditionalAllowances: Number(r.additionalAllowances).toFixed(2),
      LateDeduction: Number(r.lateDeductionAmount).toFixed(2),
      EarlyDepartureDeduction: Number(r.earlyDepartureDeductionAmount).toFixed(2),
      Deductions: Number(r.deductionsAmount).toFixed(2),
      ManualAdjustment: Number(r.manualAdjustmentAmount).toFixed(2),
      NetPayableSalary: Number(r.netPayableSalary).toFixed(2),
      PaymentStatus: r.paymentStatus,
    }));
  }

  // employees report
  if (!canEmpAll && !canEmpTeam) {
    throw new ApiError(403, "Forbidden: employee reports require Manager or HR access");
  }
  const emps = await prisma.employee.findMany({
    where: {
      companyId: ctx.companyId,
      ...(!canEmpAll ? { id: { in: ctx.directReportIds } } : {}),
      ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
    },
    include: {
      department: { select: { name: true } },
      designation: { select: { title: true } },
      user: { select: { email: true, isActive: true } },
    },
    orderBy: [{ employeeCode: "asc" }],
  });

  return emps.map((e) => ({
    EmployeeID: e.employeeCode,
    FullName: `${e.firstName} ${e.lastName}`,
    Email: e.user.email,
    Department: e.department?.name ?? "",
    Designation: e.designation?.title ?? "",
    EmploymentType: e.employmentType,
    Status: e.employmentStatus,
    JoiningDate: formatDateOnly(e.joiningDate),
    LoginActive: e.user.isActive ? "Yes" : "No",
  }));
}

export function toCsvString(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? "" : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => escape(row[h])).join(","));
  }
  return lines.join("\n");
}
