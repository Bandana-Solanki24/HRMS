import { NextRequest } from "next/server";
import { EmploymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createUserSession, SESSION_COOKIE_NAME, verifyPassword } from "@/lib/auth";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { ApiError, handleApiError, jsonOk, parseBody } from "@/lib/http";
import { loginSchema } from "@/lib/validation/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await parseBody(req, loginSchema);
    const ipAddress = extractRequestIp(req.headers);

    const user = await prisma.user.findUnique({
      where: { email: body.email },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employmentStatus: true } },
        userRoles: { include: { role: true } },
      },
    });

    if (!user || user.deletedAt) {
      throw new ApiError(401, "Invalid email or password");
    }

    const valid = await verifyPassword(body.password, user.passwordHash);
    if (!valid) {
      throw new ApiError(401, "Invalid email or password");
    }

    if (!user.isActive || user.employee?.employmentStatus === EmploymentStatus.INACTIVE) {
      throw new ApiError(403, "Your account has been deactivated. Contact HR Administrator.");
    }

    const { rawToken, expiresAt } = await createUserSession(
      user.id,
      ipAddress,
      req.headers.get("user-agent")
    );

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await recordAuditLog({
      companyId: user.companyId,
      actorUserId: user.id,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: user.id,
      ipAddress,
    });

    const response = jsonOk({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.employee
          ? `${user.employee.firstName} ${user.employee.lastName}`
          : user.email,
        roles: user.userRoles.map((r) => r.role.code),
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });

    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
