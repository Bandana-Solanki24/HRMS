import { NextRequest } from "next/server";
import {
  ApprovalStatus,
  AttendanceStatus,
  EmploymentStatus,
  LeaveApplicationStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";
import { getZonedParts, toDateOnly } from "@/lib/timezone";
import { getLeaveBalancesForEmployee } from "@/modules/leave/leave.service";
import { getMonthlyAttendanceSummaries } from "@/modules/attendance/attendance.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const company = await prisma.companySettings.findUniqueOrThrow({
      where: { id: ctx.companyId },
    });

    const todayIso = getZonedParts(new Date(), company.timezone).isoDate;
    const todayDate = toDateOnly(todayIso);
    const year = Number(todayIso.slice(0, 4));
    const month = Number(todayIso.slice(5, 7));

    const [
      todayAttendance,
      myLeaveBalances,
      myPendingLeaves,
      recentNotifications,
      upcomingHolidays,
      myMonthlySummaryRows,
      latestPayslip,
    ] = await Promise.all([
      ctx.employeeId
        ? prisma.attendanceRecord.findUnique({
            where: {
              employeeId_attendanceDate: {
                employeeId: ctx.employeeId,
                attendanceDate: todayDate,
              },
            },
          })
        : null,
      ctx.employeeId ? getLeaveBalancesForEmployee(ctx, ctx.employeeId, year) : [],
      ctx.employeeId
        ? prisma.leaveApplication.count({
            where: {
              employeeId: ctx.employeeId,
              status: LeaveApplicationStatus.PENDING,
            },
          })
        : 0,
      prisma.notification.findMany({
        where: { userId: ctx.userId },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.holiday.findMany({
        where: { companyId: ctx.companyId, holidayDate: { gte: todayDate } },
        orderBy: { holidayDate: "asc" },
        take: 4,
      }),
      ctx.employeeId
        ? getMonthlyAttendanceSummaries(ctx, { year, month, scope: "self" })
        : Promise.resolve([]),
      ctx.employeeId
        ? prisma.payrollRecord.findFirst({
            where: {
              employeeId: ctx.employeeId,
              isPublished: true,
            },
            include: {
              payrollPeriod: { select: { year: true, month: true } },
            },
            orderBy: [{ payrollPeriod: { year: "desc" } }, { payrollPeriod: { month: "desc" } }],
          })
        : null,
    ]);

    let managerSummary = null;
    if (
      hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_TEAM) ||
      hasPermission(ctx, PERMISSIONS.LEAVES_APPROVE_TEAM)
    ) {
      const teamIds = ctx.directReportIds;
      const [
        teamAttendanceToday,
        pendingTeamLeaves,
        pendingCorrections,
        pendingOvertime,
      ] = await Promise.all([
        prisma.attendanceRecord.findMany({
          where: { employeeId: { in: teamIds }, attendanceDate: todayDate },
          select: { status: true },
        }),
        prisma.leaveApplication.count({
          where: {
            employeeId: { in: teamIds },
            status: {
              in: [
                LeaveApplicationStatus.PENDING,
                LeaveApplicationStatus.CANCELLATION_REQUESTED,
              ],
            },
          },
        }),
        prisma.attendanceCorrection.count({
          where: { employeeId: { in: teamIds }, status: ApprovalStatus.PENDING },
        }),
        prisma.overtimeRecord.count({
          where: { employeeId: { in: teamIds }, status: ApprovalStatus.PENDING },
        }),
      ]);

      managerSummary = {
        teamSize: teamIds.length,
        presentToday: teamAttendanceToday.filter(
          (a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.WFH
        ).length,
        lateToday: teamAttendanceToday.filter((a) => a.status === AttendanceStatus.LATE).length,
        onLeaveToday: teamAttendanceToday.filter((a) => a.status === AttendanceStatus.ON_LEAVE)
          .length,
        pendingTeamLeaves,
        pendingCorrections,
        pendingOvertime,
      };
    }

    let hrAdminSummary = null;
    if (hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_ALL)) {
      const [
        totalEmployees,
        activeEmployees,
        probationEmployees,
        todayCompanyAttendance,
        pendingAllLeaves,
        pendingAllCorrections,
        pendingAllOvertimes,
        departmentCounts,
        currentPayrollPeriod,
      ] = await Promise.all([
        prisma.employee.count({ where: { companyId: ctx.companyId } }),
        prisma.employee.count({
          where: {
            companyId: ctx.companyId,
            employmentStatus: { in: [EmploymentStatus.ACTIVE, EmploymentStatus.PROBATION] },
          },
        }),
        prisma.employee.count({
          where: { companyId: ctx.companyId, employmentStatus: EmploymentStatus.PROBATION },
        }),
        prisma.attendanceRecord.findMany({
          where: { companyId: ctx.companyId, attendanceDate: todayDate },
          select: { status: true },
        }),
        prisma.leaveApplication.count({
          where: {
            companyId: ctx.companyId,
            status: {
              in: [
                LeaveApplicationStatus.PENDING,
                LeaveApplicationStatus.CANCELLATION_REQUESTED,
              ],
            },
          },
        }),
        prisma.attendanceCorrection.count({
          where: { employee: { companyId: ctx.companyId }, status: ApprovalStatus.PENDING },
        }),
        prisma.overtimeRecord.count({
          where: { companyId: ctx.companyId, status: ApprovalStatus.PENDING },
        }),
        prisma.department.findMany({
          where: { companyId: ctx.companyId, isActive: true },
          select: { name: true, _count: { select: { employees: true } } },
        }),
        prisma.payrollPeriod.findUnique({
          where: { companyId_year_month: { companyId: ctx.companyId, year, month } },
          include: {
            records: { select: { netPayableSalary: true } },
          },
        }),
      ]);

      hrAdminSummary = {
        totalEmployees,
        activeEmployees,
        probationEmployees,
        presentToday: todayCompanyAttendance.filter(
          (a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.WFH
        ).length,
        lateToday: todayCompanyAttendance.filter((a) => a.status === AttendanceStatus.LATE).length,
        onLeaveToday: todayCompanyAttendance.filter((a) => a.status === AttendanceStatus.ON_LEAVE)
          .length,
        pendingAllLeaves,
        pendingAllCorrections,
        pendingAllOvertimes,
        departmentDistribution: departmentCounts.map((d) => ({
          name: d.name,
          count: d._count.employees,
        })),
        payrollStatus: currentPayrollPeriod
          ? {
              id: currentPayrollPeriod.id,
              year: currentPayrollPeriod.year,
              month: currentPayrollPeriod.month,
              status: currentPayrollPeriod.status,
              employeeCount: currentPayrollPeriod.records.length,
              totalNetPayable: currentPayrollPeriod.records.reduce(
                (s, r) => s + Number(r.netPayableSalary),
                0
              ),
            }
          : null,
      };
    }

    let projectSummary = null;
    if (hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_PROJECT)) {
      projectSummary = {
        assignedTeamMembers: ctx.projectMemberIds.length,
        note: "Work updates and blocker boards are scheduled in Phase 2. Confidential HR/attendance/salary records remain isolated.",
      };
    }

    return jsonOk({
      todayIso,
      timezone: company.timezone,
      employeeSummary: {
        todayAttendance,
        myLeaveBalances,
        myPendingLeaves,
        recentNotifications,
        upcomingHolidays,
        myMonthlySummary: myMonthlySummaryRows[0]?.summary ?? null,
        latestPayslip: latestPayslip
          ? {
              id: latestPayslip.id,
              year: latestPayslip.payrollPeriod.year,
              month: latestPayslip.payrollPeriod.month,
              payslipNumber: latestPayslip.payslipNumber,
              netPayableSalary: Number(latestPayslip.netPayableSalary),
              payableDays: Number(latestPayslip.payableDays),
              totalCalendarDays: latestPayslip.totalCalendarDays,
            }
          : null,
      },
      managerSummary,
      hrAdminSummary,
      projectSummary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
