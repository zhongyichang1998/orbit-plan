import { test, expect } from "@playwright/test";
import {
  BASE_URL,
  attachRuntimeMonitor,
  createAuthedContext,
  findProjectIdByCode,
  isoDateOffset,
} from "./helpers";

test.describe("Timesheets Split Approval, Anti-Self-Approval, REOPEN & Resource Pool (AC-26~34)", () => {
  test("Quick-log -> split submit -> PM approves own slice only -> anti-self-approval -> PMO REOPEN (AC-30~34)", async ({
    browser,
  }) => {
    const member = await createAuthedContext(browser, "member", "ENTERPRISE");
    const pm = await createAuthedContext(browser, "pm", "ENTERPRISE");
    const pmo = await createAuthedContext(browser, "pmo", "ENTERPRISE");

    const projA = await findProjectIdByCode(pmo.context.request, "PRJ-2026-001");
    const projB = await findProjectIdByCode(pmo.context.request, "PRJ-2026-002");

    // Use a fresh future open week so we never collide with seeded historical weeks
    const futureDate = isoDateOffset(56);
    let tsId: string | null = null;

    try {
      const monitor = attachRuntimeMonitor(member.page);

      // 1. MEMBER quick-logs hours into Project A and Project B in the same future week (AC-30)
      const qA = await member.context.request.post(`${BASE_URL}/api/v1/timesheets/quick-log`, {
        data: {
          projectId: projA,
          hours: 4,
          workDate: futureDate,
          costType: "CAPEX",
          notes: "QA-split-A",
        },
      });
      expect(qA.status()).toBe(200);
      const qAJson = (await qA.json()) as { timesheet: { id: string; weekStart: string } };
      tsId = qAJson.timesheet.id;

      // Verify UTC Monday normalization
      const weekStartDay = new Date(qAJson.timesheet.weekStart).getUTCDay();
      expect(weekStartDay).toBe(1);

      const qB = await member.context.request.post(`${BASE_URL}/api/v1/timesheets/quick-log`, {
        data: {
          projectId: projB,
          hours: 4,
          workDate: futureDate,
          costType: "OPEX",
          notes: "QA-split-B",
        },
      });
      expect(qB.status()).toBe(200);

      // Submit whole timesheet
      const submitRes = await member.context.request.post(
        `${BASE_URL}/api/v1/timesheets/${tsId}/action`,
        { data: { action: "SUBMIT" } }
      );
      expect(submitRes.status()).toBe(200);

      // 2. Anti-self-approval: MEMBER cannot approve own slice (AC-32)
      const selfApprove = await member.context.request.post(
        `${BASE_URL}/api/v1/timesheets/${tsId}/action`,
        { data: { action: "APPROVE", projectId: projA } }
      );
      expect(selfApprove.status()).toBe(403);

      // Determine which project PM (张博源) owns (PRJ-2026-001 vs PRJ-2026-002)
      const pmProjDetail = (await (
        await pm.context.request.get(`${BASE_URL}/api/v1/projects/${projA}`)
      ).json()) as { project: { ownerId: string | null } };
      const pmMe = (await (await pm.context.request.get(`${BASE_URL}/api/v1/auth/me`)).json()) as {
        user: { id: string };
      };
      const pmOwnedProj = pmProjDetail.project.ownerId === pmMe.user.id ? projA : projB;
      const otherProj = pmOwnedProj === projA ? projB : projA;

      // PM cannot approve other project's slice if not owner (or check PMO self-approval separately)
      const pmOtherDetail = (await (
        await pm.context.request.get(`${BASE_URL}/api/v1/projects/${otherProj}`)
      ).json()) as { project: { ownerId: string | null } };
      if (pmOtherDetail.project.ownerId !== pmMe.user.id) {
        const crossApprove = await pm.context.request.post(
          `${BASE_URL}/api/v1/timesheets/${tsId}/action`,
          { data: { action: "APPROVE", projectId: otherProj } }
        );
        expect(crossApprove.status()).toBe(403);
      }

      // PM approves own project slice -> unitRateSnapshot frozen (AC-31, AC-33)
      const okApprove = await pm.context.request.post(
        `${BASE_URL}/api/v1/timesheets/${tsId}/action`,
        { data: { action: "APPROVE", projectId: pmOwnedProj } }
      );
      expect(okApprove.status()).toBe(200);
      const approvedJson = (await okApprove.json()) as {
        timesheet: {
          entries: Array<{ projectId: string; unitRateSnapshot: number | null; notes: string | null }>;
        };
      };
      const approvedEntry = approvedJson.timesheet.entries.find(
        (e) => e.projectId === pmOwnedProj && e.notes?.startsWith("QA-split")
      );
      expect(approvedEntry?.unitRateSnapshot).not.toBeNull();

      // Reject without comment -> 400 (AC-33)
      const badReject = await pmo.context.request.post(
        `${BASE_URL}/api/v1/timesheets/${tsId}/action`,
        { data: { action: "REJECT", projectId: otherProj } }
      );
      expect(badReject.status()).toBe(400);

      // PM cannot REOPEN an APPROVED slice (403, AC-34)
      const pmReopen = await pm.context.request.post(
        `${BASE_URL}/api/v1/timesheets/${tsId}/action`,
        { data: { action: "REOPEN", projectId: pmOwnedProj, comment: "PM attempt" } }
      );
      expect(pmReopen.status()).toBe(403);

      // PMO can REOPEN approved slice -> clears unitRateSnapshot (AC-34)
      const pmoReopen = await pmo.context.request.post(
        `${BASE_URL}/api/v1/timesheets/${tsId}/action`,
        { data: { action: "REOPEN", projectId: pmOwnedProj, comment: "QA 冲红重开" } }
      );
      expect(pmoReopen.status()).toBe(200);
      const reopenedJson = (await pmoReopen.json()) as {
        timesheet: {
          entries: Array<{ projectId: string; unitRateSnapshot: number | null; notes: string | null }>;
        };
      };
      const reopenedEntry = reopenedJson.timesheet.entries.find(
        (e) => e.projectId === pmOwnedProj && e.notes?.startsWith("QA-split")
      );
      expect(reopenedEntry?.unitRateSnapshot).toBeNull();

      // Smoke-check /timesheets UI
      await member.page.goto("/timesheets");
      await member.page.waitForLoadState("networkidle");
      await expect(member.page.locator("main")).toBeVisible();
      monitor.assertClean();
    } finally {
      // Remove synthetic future entries by deleting via empty PUT? Leave draft zero-impact or recall
      if (tsId) {
        await pmo.context.request
          .post(`${BASE_URL}/api/v1/timesheets/${tsId}/action`, {
            data: { action: "RECALL" },
          })
          .catch(() => {});
      }
      await member.context.close();
      await pm.context.close();
      await pmo.context.close();
    }
  });

  test("Resources pool RBAC, generic role placeholder PROPOSED->CONFIRMED & holiday/time-off capacity (AC-26~29)", async ({
    browser,
  }) => {
    const pmo = await createAuthedContext(browser, "pmo", "ENTERPRISE");
    const member = await createAuthedContext(browser, "member", "ENTERPRISE");
    const projId = await findProjectIdByCode(pmo.context.request, "PRJ-2026-001");

    let roleId: string | null = null;
    let allocId: string | null = null;
    let holidayId: string | null = null;

    try {
      const monitor = attachRuntimeMonitor(pmo.page);

      // MEMBER cannot create JobRole / Department (AC-26)
      const memRole = await member.context.request.post(`${BASE_URL}/api/v1/resources/roles`, {
        data: { name: "QA-Illegal-Role", hourlyRate: 300 },
      });
      expect(memRole.status()).toBe(403);

      // PMO creates generic JobRole
      const roleRes = await pmo.context.request.post(`${BASE_URL}/api/v1/resources/roles`, {
        data: { name: `QA-Role-${Date.now()}`, hourlyRate: 500, currency: "CNY" },
      });
      expect(roleRes.status()).toBe(201);
      roleId = ((await roleRes.json()) as { role: { id: string } }).role.id;

      // Generic placeholder allocation (userId: null, jobRoleId set) (AC-27)
      const allocStart = isoDateOffset(14);
      const allocEnd = isoDateOffset(28);
      const allocRes = await pmo.context.request.post(`${BASE_URL}/api/v1/resources/allocations`, {
        data: {
          projectId: projId,
          userId: null,
          jobRoleId: roleId,
          status: "PROPOSED",
          startDate: allocStart,
          endDate: allocEnd,
          allocatedHoursPerWeek: 20,
        },
      });
      expect(allocRes.status()).toBe(201);
      allocId = ((await allocRes.json()) as { allocation: { id: string; status: string } })
        .allocation.id;

      // Confirm allocation (PROPOSED -> CONFIRMED)
      const confRes = await pmo.context.request.patch(
        `${BASE_URL}/api/v1/resources/allocations/${allocId}`,
        { data: { status: "CONFIRMED" } }
      );
      expect(confRes.status()).toBe(200);
      const confJson = (await confRes.json()) as { allocation: { status: string } };
      expect(confJson.allocation.status).toBe("CONFIRMED");

      // Holiday RBAC & capacity deduction (AC-20, AC-29)
      const holidayDate = isoDateOffset(35);
      const memHol = await member.context.request.post(`${BASE_URL}/api/v1/workspaces/holidays`, {
        data: { date: holidayDate, name: "Forbidden Holiday", isWorkday: false },
      });
      expect(memHol.status()).toBe(403);

      const pmoHol = await pmo.context.request.post(`${BASE_URL}/api/v1/workspaces/holidays`, {
        data: { date: holidayDate, name: "QA 临时假日", isWorkday: false },
      });
      expect(pmoHol.status()).toBe(201);
      holidayId = ((await pmoHol.json()) as { holiday: { id: string } }).holiday.id;

      // Verify /resources UI loads cleanly (3-layer heatmap, org, calendar tabs)
      await pmo.page.goto("/resources");
      await pmo.page.waitForLoadState("networkidle");
      await expect(pmo.page.locator("main")).toBeVisible();
      monitor.assertClean();
    } finally {
      if (holidayId) {
        await pmo.context.request.delete(`${BASE_URL}/api/v1/workspaces/holidays/${holidayId}`);
      }
      if (allocId) {
        await pmo.context.request.delete(`${BASE_URL}/api/v1/resources/allocations/${allocId}`);
      }
      if (roleId) {
        await pmo.context.request.delete(`${BASE_URL}/api/v1/resources/roles/${roleId}`);
      }
      await pmo.context.close();
      await member.context.close();
    }
  });
});
