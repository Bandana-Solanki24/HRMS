import { describe, expect, it } from "vitest";
import { toCsvString } from "@/modules/reports/reports.service";

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3000";

describe("Reports CSV formatting", () => {
  it("properly escapes commas, quotes, and newlines in CSV output", () => {
    const csv = toCsvString([
      { Name: 'Verma, "Rohan"', Reason: "Line1\nLine2", Days: 2 },
    ]);
    expect(csv).toBe('Name,Reason,Days\n"Verma, ""Rohan""","Line1\nLine2",2');
  });
});

describe.skipIf(!process.env.RUN_LIVE_INTEGRATION)(
  "Live API RBAC & Workflow Integration Tests",
  () => {
    it("rejects unauthenticated requests to protected endpoints", async () => {
      const res = await fetch(`${BASE_URL}/api/employees`);
      expect(res.status).toBe(401);
    });
  }
);
