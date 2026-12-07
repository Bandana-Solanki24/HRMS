import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { getZonedParts, toDateOnly } from "@/lib/timezone";
import { getShiftRuleForEmployee } from "@/modules/attendance/attendance.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const company = await prisma.companySettings.findUnique({
      where: { id: ctx.companyId },
    });

    const unreadNotifications = await prisma.notification.count({
      where: { userId: ctx.userId, isRead: false },
    });

    let todayAttendance = null;
    let assignedShift = null;
    if (ctx.employeeId && company) {
      const todayIso = getZonedParts(new Date(), company.timezone).isoDate;
      const [att, shiftRule] = await Promise.all([
        prisma.attendanceRecord.findUnique({
          where: {
            employeeId_attendanceDate: {
              employeeId: ctx.employeeId,
              attendanceDate: toDateOnly(todayIso),
            },
          },
        }),
        getShiftRuleForEmployee(ctx.companyId, ctx.employeeId, todayIso),
      ]);
      todayAttendance = att;
      assignedShift = {
        name: shiftRule.shiftName,
        source: shiftRule.shiftSource,
        startTime: shiftRule.config.startTime,
        endTime: shiftRule.config.endTime,
        breakDurationMinutes: shiftRule.config.breakDurationMinutes,
        regularWorkingHours: shiftRule.config.regularWorkingHours,
        workingDays: shiftRule.config.workingDays,
      };
    }

    return jsonOk({
      userId: ctx.userId,
      email: ctx.email,
      employeeId: ctx.employeeId,
      employeeCode: ctx.employeeCode,
      fullName: ctx.fullName,
      roles: ctx.roles,
      permissions: Array.from(ctx.permissions),
      unreadNotifications,
      company: company
        ? {
            companyName: company.companyName,
            timezone: company.timezone,
            wfhEnabled: company.wfhEnabled,
          }
        : null,
      todayAttendance,
      assignedShift,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
