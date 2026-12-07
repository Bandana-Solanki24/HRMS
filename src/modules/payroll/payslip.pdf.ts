import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface PayslipPdfInput {
  companyName: string;
  payslipNumber: string;
  periodLabel: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation: string;
  monthlyFixedSalary: number;
  totalWorkingDays: number;
  totalCalendarDays: number;
  presentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  payableDays: number;
  dailySalary: number;
  attendanceSalary: number;
  approvedOvertimeHours: number;
  overtimeHourlyRate: number;
  overtimeAmount: number;
  additionalAllowances: number;
  lateArrivalsCount: number;
  lateDeductionAmount: number;
  earlyDeparturesCount: number;
  earlyDepartureDeductionAmount: number;
  fixedDeductions: number;
  totalDeductions: number;
  manualAdjustmentAmount: number;
  netPayableSalary: number;
  paymentStatus: string;
  adjustments: { label: string; adjustmentType: string; amount: number; reason: string }[];
}

function money(val: number): string {
  return `INR ${val.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function generatePayslipPdfBytes(input: PayslipPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const teal = rgb(0.06, 0.46, 0.43);
  const dark = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.39, 0.45, 0.55);
  const lineColor = rgb(0.88, 0.91, 0.94);
  const bgLight = rgb(0.97, 0.98, 0.99);

  let y = 790;
  const left = 48;
  const right = 547;

  // Header Banner
  page.drawRectangle({ x: left, y: y - 16, width: right - left, height: 54, color: teal });
  page.drawText(input.companyName, {
    x: left + 14,
    y: y + 14,
    size: 14,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(`SALARY SLIP - ${input.periodLabel.toUpperCase()}`, {
    x: left + 14,
    y: y - 4,
    size: 9.5,
    font,
    color: rgb(0.9, 0.97, 0.96),
  });
  page.drawText(`Slip #: ${input.payslipNumber}`, {
    x: right - 165,
    y: y + 14,
    size: 9,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(`Status: ${input.paymentStatus}`, {
    x: right - 165,
    y: y - 4,
    size: 9,
    font,
    color: rgb(0.9, 0.97, 0.96),
  });

  y -= 44;

  // Employee Details Box
  page.drawRectangle({
    x: left,
    y: y - 64,
    width: right - left,
    height: 64,
    color: bgLight,
    borderColor: lineColor,
    borderWidth: 1,
  });

  const empRows = [
    ["Employee Name:", input.employeeName, "Employee ID:", input.employeeCode],
    ["Department:", input.department, "Designation:", input.designation],
    ["Monthly Fixed Salary:", money(input.monthlyFixedSalary), "Daily Salary:", money(input.dailySalary)],
  ];
  let ey = y - 18;
  for (const [l1, v1, l2, v2] of empRows) {
    page.drawText(l1, { x: left + 12, y: ey, size: 9, font, color: muted });
    page.drawText(v1, { x: left + 110, y: ey, size: 9, font: bold, color: dark });
    page.drawText(l2, { x: left + 275, y: ey, size: 9, font, color: muted });
    page.drawText(v2, { x: left + 365, y: ey, size: 9, font: bold, color: dark });
    ey -= 18;
  }

  y -= 86;

  // Attendance Summary Section
  page.drawText("ATTENDANCE & WORKING DAYS SUMMARY", {
    x: left,
    y,
    size: 9.5,
    font: bold,
    color: teal,
  });
  y -= 10;
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: lineColor });
  y -= 18;

  const attSummary = [
    ["Working Days (Month)", String(input.totalWorkingDays), "Present Days", String(input.presentDays)],
    ["Paid Leave Days", String(input.paidLeaveDays), "Unpaid Leave Days", String(input.unpaidLeaveDays)],
    ["Absent Days", String(input.absentDays), "Payable Days", `${input.payableDays} / ${input.totalWorkingDays}`],
  ];
  for (const [l1, v1, l2, v2] of attSummary) {
    page.drawText(l1, { x: left + 4, y, size: 9, font, color: muted });
    page.drawText(v1, { x: left + 150, y, size: 9, font: bold, color: dark });
    page.drawText(l2, { x: left + 275, y, size: 9, font, color: muted });
    page.drawText(v2, { x: left + 410, y, size: 9, font: bold, color: dark });
    y -= 17;
  }

  y -= 14;

  // Earnings & Deductions Table
  page.drawText("EARNINGS & DEDUCTIONS BREAKDOWN", {
    x: left,
    y,
    size: 9.5,
    font: bold,
    color: teal,
  });
  y -= 10;
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1, color: lineColor });
  y -= 18;

  const drawLineItem = (label: string, amount: string, isBold = false, accentColor = dark) => {
    page.drawText(label, { x: left + 4, y, size: 9.5, font: isBold ? bold : font, color: dark });
    page.drawText(amount, {
      x: right - 125,
      y,
      size: 9.5,
      font: isBold ? bold : font,
      color: accentColor,
    });
    y -= 17;
  };

  drawLineItem(
    `Attendance-Based Salary (${input.payableDays} payable days x ${money(input.dailySalary)})`,
    money(input.attendanceSalary)
  );
  drawLineItem(
    `Approved Overtime (${input.approvedOvertimeHours.toFixed(2)} hrs @ ${money(input.overtimeHourlyRate)}/hr)`,
    `+${money(input.overtimeAmount)}`,
    false,
    teal
  );
  drawLineItem("Additional Allowances & Bonuses", `+${money(input.additionalAllowances)}`);

  if (input.fixedDeductions > 0) {
    drawLineItem("Fixed / Statutory Deductions", `-${money(input.fixedDeductions)}`, false, rgb(0.75, 0.11, 0.25));
  }
  if (input.lateDeductionAmount > 0) {
    drawLineItem(
      `Late Arrival Deductions (${input.lateArrivalsCount} occurrence(s))`,
      `-${money(input.lateDeductionAmount)}`,
      false,
      rgb(0.75, 0.11, 0.25)
    );
  }
  if (input.earlyDepartureDeductionAmount > 0) {
    drawLineItem(
      `Early Departure Deductions (${input.earlyDeparturesCount} occurrence(s))`,
      `-${money(input.earlyDepartureDeductionAmount)}`,
      false,
      rgb(0.75, 0.11, 0.25)
    );
  }
  for (const adj of input.adjustments) {
    if (adj.adjustmentType === "DEDUCTION" || adj.adjustmentType === "MANUAL_DEDUCTION") {
      drawLineItem(`Deduction: ${adj.label} (${adj.reason})`, `-${money(adj.amount)}`, false, rgb(0.75, 0.11, 0.25));
    } else if (adj.adjustmentType === "MANUAL_ADDITION") {
      drawLineItem(`Addition: ${adj.label} (${adj.reason})`, `+${money(adj.amount)}`, false, teal);
    }
  }
  drawLineItem("Total Deductions", `-${money(input.totalDeductions)}`, true, rgb(0.75, 0.11, 0.25));

  y -= 8;

  // Net Payable Box
  page.drawRectangle({
    x: left,
    y: y - 34,
    width: right - left,
    height: 36,
    color: rgb(0.94, 0.99, 0.98),
    borderColor: teal,
    borderWidth: 1,
  });
  page.drawText("FINAL NET PAYABLE SALARY", {
    x: left + 12,
    y: y - 21,
    size: 11,
    font: bold,
    color: teal,
  });
  page.drawText(money(input.netPayableSalary), {
    x: right - 140,
    y: y - 21,
    size: 12,
    font: bold,
    color: dark,
  });

  y -= 64;
  page.drawText(
    "This is a computer-generated salary slip from Softrica HRMS and does not require a physical signature.",
    { x: left, y, size: 8, font, color: muted }
  );

  return doc.save();
}
