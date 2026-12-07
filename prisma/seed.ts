import {
  AccrualMode,
  AttendanceSource,
  AttendanceStatus,
  EmploymentStatus,
  EmploymentType,
  LeaveType,
  PrismaClient,
  RoleCode,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { PERMISSIONS, ROLE_PERMISSION_DEFAULTS } from "../src/lib/rbac";
import { toDateOnly } from "../src/lib/timezone";

if (!process.env.DATABASE_URL && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore if .env does not exist and environment variables are provided externally
  }
}

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Softrica HRMS database...");

  // 1. Company Settings
  let company = await prisma.companySettings.findFirst();
  if (!company) {
    company = await prisma.companySettings.create({
      data: {
        companyName: "Softrica Innovation Private Limited",
        timezone: "Asia/Kolkata",
        workingDaysJson: [1, 2, 3, 4, 5],
        gracePeriodMinutes: 10,
        earlyDepartureGraceMinutes: 10,
        lateDeductionAmount: 0,
        earlyDepartureDeductionAmount: 0,
        allowExcessLeaveAsUnpaid: true,
        wfhEnabled: true,
        halfDayThresholdHours: 4.0,
        fullDayThresholdHours: 8.0,
        overtimeThresholdMins: 30,
        overtimeMultiplier: 2.0,
      },
    });
  } else {
    company = await prisma.companySettings.update({
      where: { id: company.id },
      data: { overtimeMultiplier: 2.0 },
    });
  }

  // 2. Permissions & Roles
  const permRecords = new Map<string, string>();
  for (const code of Object.values(PERMISSIONS)) {
    const [moduleName] = code.split(".");
    const perm = await prisma.permission.upsert({
      where: { code },
      update: { module: moduleName },
      create: { code, module: moduleName, description: code },
    });
    permRecords.set(code, perm.id);
  }

  const roleDefs: { code: RoleCode; name: string; description: string }[] = [
    { code: RoleCode.SUPER_ADMIN, name: "Super Admin", description: "Full system administration" },
    { code: RoleCode.HR_ADMIN, name: "HR Administrator", description: "HR operations, employees, leave & attendance" },
    { code: RoleCode.REPORTING_MANAGER, name: "Reporting Manager", description: "Direct report approvals and attendance oversight" },
    { code: RoleCode.PROJECT_MANAGER, name: "Project Manager", description: "Project team work updates and blockers" },
    { code: RoleCode.EMPLOYEE, name: "Employee", description: "Self-service employee access" },
  ];

  const roleMap = new Map<RoleCode, string>();
  for (const def of roleDefs) {
    const role = await prisma.role.upsert({
      where: { code: def.code },
      update: { name: def.name, description: def.description },
      create: def,
    });
    roleMap.set(def.code, role.id);

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const defaults = ROLE_PERMISSION_DEFAULTS[def.code] ?? [];
    if (defaults.length > 0) {
      await prisma.rolePermission.createMany({
        data: defaults.map((code) => ({
          roleId: role.id,
          permissionId: permRecords.get(code)!,
        })),
      });
    }
  }

  // 3. Departments & Designations & Default Shift
  const engineeringDept = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: "ENG" } },
    update: {},
    create: { companyId: company.id, name: "Engineering", code: "ENG" },
  });
  const hrDept = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: "HR" } },
    update: {},
    create: { companyId: company.id, name: "Human Resources", code: "HR" },
  });
  const productDept = await prisma.department.upsert({
    where: { companyId_code: { companyId: company.id, code: "PROD" } },
    update: {},
    create: { companyId: company.id, name: "Product & Delivery", code: "PROD" },
  });

  const desigDirector = await prisma.designation.upsert({
    where: { companyId_title: { companyId: company.id, title: "Director of Engineering" } },
    update: {},
    create: { companyId: company.id, title: "Director of Engineering", level: 6 },
  });
  const desigHrMgr = await prisma.designation.upsert({
    where: { companyId_title: { companyId: company.id, title: "HR Manager" } },
    update: {},
    create: { companyId: company.id, title: "HR Manager", level: 4 },
  });
  const desigEngLead = await prisma.designation.upsert({
    where: { companyId_title: { companyId: company.id, title: "Engineering Lead" } },
    update: {},
    create: { companyId: company.id, title: "Engineering Lead", level: 4 },
  });
  const desigPm = await prisma.designation.upsert({
    where: { companyId_title: { companyId: company.id, title: "Project Manager" } },
    update: {},
    create: { companyId: company.id, title: "Project Manager", level: 4 },
  });
  const desigSwe = await prisma.designation.upsert({
    where: { companyId_title: { companyId: company.id, title: "Software Engineer" } },
    update: {},
    create: { companyId: company.id, title: "Software Engineer", level: 2 },
  });

  const generalShift = await prisma.shift.upsert({
    where: { companyId_name: { companyId: company.id, name: "General Shift (IST)" } },
    update: {
      breakDurationMinutes: 60,
      regularWorkingHours: 9.0,
    },
    create: {
      companyId: company.id,
      name: "General Shift (IST)",
      startTime: "09:30",
      endTime: "18:30",
      breakDurationMinutes: 60,
      regularWorkingHours: 9.0,
      graceMinutes: 10,
      halfDayMinutes: 240,
      fullDayMinutes: 480,
      isDefault: true,
    },
  });

  // 4. Leave Types & Holidays
  const leaveTypesData = [
    { code: "CL", name: "Casual Leave", isPaid: true, allowsHalfDay: true, requiresDocument: false, annualQuota: 12, accrualMode: AccrualMode.MONTHLY, maxCarryForward: 0 },
    { code: "SL", name: "Sick Leave", isPaid: true, allowsHalfDay: true, requiresDocument: false, annualQuota: 8, accrualMode: AccrualMode.UPFRONT, maxCarryForward: 0 },
    { code: "PL", name: "Paid Leave", isPaid: true, allowsHalfDay: true, requiresDocument: false, annualQuota: 15, accrualMode: AccrualMode.MONTHLY, maxCarryForward: 15 },
    { code: "LWP", name: "Unpaid Leave (LOP)", isPaid: false, allowsHalfDay: true, requiresDocument: false, annualQuota: 0, accrualMode: AccrualMode.NONE, maxCarryForward: 0 },
    { code: "CO", name: "Compensatory Off", isPaid: true, allowsHalfDay: true, requiresDocument: false, annualQuota: 0, accrualMode: AccrualMode.NONE, maxCarryForward: 0 },
  ];

  const createdLeaveTypes: LeaveType[] = [];
  for (const lt of leaveTypesData) {
    const rec = await prisma.leaveType.upsert({
      where: { companyId_code: { companyId: company.id, code: lt.code } },
      update: {},
      create: { companyId: company.id, ...lt },
    });
    createdLeaveTypes.push(rec);
  }

  const currentYear = new Date().getUTCFullYear();
  const holidaysData = [
    { name: "Republic Day", holidayDate: `${currentYear}-01-26` },
    { name: "Independence Day", holidayDate: `${currentYear}-08-15` },
    { name: "Gandhi Jayanti", holidayDate: `${currentYear}-10-02` },
    { name: "Christmas Day", holidayDate: `${currentYear}-12-25` },
  ];
  for (const h of holidaysData) {
    await prisma.holiday.upsert({
      where: {
        companyId_holidayDate: {
          companyId: company.id,
          holidayDate: toDateOnly(h.holidayDate),
        },
      },
      update: {},
      create: {
        companyId: company.id,
        name: h.name,
        holidayDate: toDateOnly(h.holidayDate),
      },
    });
  }

  // 5. Seed Users & Employees
  const passwordHash = await bcrypt.hash("Softrica@123", 12);

  async function ensurePerson(opts: {
    email: string;
    code: string;
    firstName: string;
    lastName: string;
    deptId: string;
    desigId: string;
    roles: RoleCode[];
    reportingManagerId?: string;
    projectManagerId?: string;
    status?: EmploymentStatus;
    joiningDate?: string;
  }) {
    const existing = await prisma.user.findUnique({
      where: { email: opts.email },
      include: { employee: true },
    });
    if (existing?.employee) {
      return existing.employee;
    }

    const user = await prisma.user.create({
      data: {
        companyId: company!.id,
        email: opts.email,
        passwordHash,
        isActive: true,
      },
    });

    for (const r of opts.roles) {
      await prisma.userRole.create({
        data: { userId: user.id, roleId: roleMap.get(r)! },
      });
    }

    const emp = await prisma.employee.create({
      data: {
        companyId: company!.id,
        userId: user.id,
        employeeCode: opts.code,
        firstName: opts.firstName,
        lastName: opts.lastName,
        departmentId: opts.deptId,
        designationId: opts.desigId,
        reportingManagerId: opts.reportingManagerId ?? null,
        projectManagerId: opts.projectManagerId ?? null,
        shiftId: generalShift.id,
        employmentType: EmploymentType.FULL_TIME,
        employmentStatus: opts.status ?? EmploymentStatus.ACTIVE,
        joiningDate: toDateOnly(opts.joiningDate ?? "2024-04-01"),
      },
    });

    for (const lt of createdLeaveTypes) {
      await prisma.leaveBalance.create({
        data: {
          employeeId: emp.id,
          leaveTypeId: lt.id,
          cycleYear: currentYear,
          openingBalance: lt.code === "LWP" || lt.code === "CO" ? 0 : lt.annualQuota,
          accrued: 0,
          adjusted: 0,
          used: 0,
          pending: 0,
        },
      });
    }

    return emp;
  }

  const adminEmp = await ensurePerson({
    email: "admin@softrica.in",
    code: "SFT-001",
    firstName: "Aarav",
    lastName: "Mehta",
    deptId: engineeringDept.id,
    desigId: desigDirector.id,
    roles: [RoleCode.SUPER_ADMIN, RoleCode.REPORTING_MANAGER, RoleCode.EMPLOYEE],
  });

  const hrEmp = await ensurePerson({
    email: "hr@softrica.in",
    code: "SFT-002",
    firstName: "Priya",
    lastName: "Sharma",
    deptId: hrDept.id,
    desigId: desigHrMgr.id,
    roles: [RoleCode.HR_ADMIN, RoleCode.EMPLOYEE],
    reportingManagerId: adminEmp.id,
  });

  const repMgrEmp = await ensurePerson({
    email: "manager@softrica.in",
    code: "SFT-003",
    firstName: "Rohan",
    lastName: "Verma",
    deptId: engineeringDept.id,
    desigId: desigEngLead.id,
    roles: [RoleCode.REPORTING_MANAGER, RoleCode.PROJECT_MANAGER, RoleCode.EMPLOYEE],
    reportingManagerId: adminEmp.id,
  });

  const pmOnlyEmp = await ensurePerson({
    email: "pm@softrica.in",
    code: "SFT-004",
    firstName: "Neha",
    lastName: "Kapoor",
    deptId: productDept.id,
    desigId: desigPm.id,
    roles: [RoleCode.PROJECT_MANAGER, RoleCode.EMPLOYEE],
    reportingManagerId: adminEmp.id,
  });

  const devEmp1 = await ensurePerson({
    email: "employee@softrica.in",
    code: "SFT-005",
    firstName: "Kabir",
    lastName: "Nair",
    deptId: engineeringDept.id,
    desigId: desigSwe.id,
    roles: [RoleCode.EMPLOYEE],
    reportingManagerId: repMgrEmp.id,
    projectManagerId: pmOnlyEmp.id,
  });

  const devEmp2 = await ensurePerson({
    email: "ananya@softrica.in",
    code: "SFT-006",
    firstName: "Ananya",
    lastName: "Iyer",
    deptId: engineeringDept.id,
    desigId: desigSwe.id,
    roles: [RoleCode.EMPLOYEE],
    reportingManagerId: repMgrEmp.id,
    projectManagerId: repMgrEmp.id,
    status: EmploymentStatus.PROBATION,
    joiningDate: "2026-10-01",
  });

  // 6. Seed default active Salary Structures for demo employees
  const adminUser = await prisma.user.findUnique({ where: { email: "admin@softrica.in" } });
  const salaryPresets = [
    { empId: adminEmp.id, basic: 80000, hra: 32000, special: 28000, deductions: 2500 },
    { empId: hrEmp.id, basic: 45000, hra: 18000, special: 12000, deductions: 1800 },
    { empId: repMgrEmp.id, basic: 60000, hra: 24000, special: 16000, deductions: 2200 },
    { empId: pmOnlyEmp.id, basic: 55000, hra: 22000, special: 13000, deductions: 2000 },
    { empId: devEmp1.id, basic: 20000, hra: 6000, special: 4000, deductions: 0 }, // Exact 30,000 for easy demo verification
    { empId: devEmp2.id, basic: 18000, hra: 5000, special: 2000, deductions: 0 }, // 25,000
  ];
  if (adminUser) {
    await prisma.salaryTemplate.upsert({
      where: { companyId_name: { companyId: company.id, name: "Standard Engineer (30k)" } },
      update: {},
      create: {
        companyId: company.id,
        name: "Standard Engineer (30k)",
        description: "Base template for software engineering roles",
        basicSalary: 20000,
        hra: 6000,
        specialAllowance: 4000,
        monthlyFixedSalary: 30000,
        fixedDeductions: 0,
        createdByUserId: adminUser.id,
      },
    });

    for (const s of salaryPresets) {
      const existingSalary = await prisma.salaryStructure.findFirst({
        where: { employeeId: s.empId, isActive: true },
      });
      if (!existingSalary) {
        await prisma.salaryStructure.create({
          data: {
            companyId: company.id,
            employeeId: s.empId,
            effectiveFrom: toDateOnly("2026-01-01"),
            basicSalary: s.basic,
            hra: s.hra,
            specialAllowance: s.special,
            monthlyFixedSalary: s.basic + s.hra + s.special,
            fixedDeductions: s.deductions,
            isActive: true,
            createdByUserId: adminUser.id,
          },
        });
      }
    }
  }

  // Sample yesterday attendance for Kabir
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yIso = yesterday.toISOString().slice(0, 10);
  await prisma.attendanceRecord.upsert({
    where: {
      employeeId_attendanceDate: {
        employeeId: devEmp1.id,
        attendanceDate: toDateOnly(yIso),
      },
    },
    update: {},
    create: {
      companyId: company.id,
      employeeId: devEmp1.id,
      attendanceDate: toDateOnly(yIso),
      shiftId: generalShift.id,
      status: AttendanceStatus.PRESENT,
      checkInAt: new Date(`${yIso}T04:05:00.000Z`), // 09:35 IST
      checkOutAt: new Date(`${yIso}T13:15:00.000Z`), // 18:45 IST
      originalCheckInAt: new Date(`${yIso}T04:05:00.000Z`),
      originalCheckOutAt: new Date(`${yIso}T13:15:00.000Z`),
      lateMinutes: 0,
      workedMinutes: 550,
      overtimeMinutes: 0,
      source: AttendanceSource.WEB,
    },
  });

  console.log("Seed completed successfully. Default password for all demo users: Softrica@123");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
