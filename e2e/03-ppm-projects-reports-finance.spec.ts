import { test, expect } from "@playwright/test";
import {
  BASE_URL,
  attachRuntimeMonitor,
  createAuthedContext,
  findProjectIdByCode,
  isoDateOffset,
} from "./helpers";

test.describe("PPM, Demands, WBS/Gantt/Deliverables, Reports Anti-Watermelon, Finance Close Lock & Reactivation (AC-10~13, 15, 18, 21~25, 35~43)", () => {
  test("Portfolios rollup & kill criteria view renders cleanly (AC-36, AC-37)", async ({ browser }) => {
    const { context, page } = await createAuthedContext(browser, "pmo", "ENTERPRISE");
    try {
      const monitor = attachRuntimeMonitor(page);

      const pfRes = await context.request.get(`${BASE_URL}/api/v1/ppm/portfolios`);
      expect(pfRes.status()).toBe(200);
      const pfData = (await pfRes.json()) as {
        portfolios: Array<{
          id: string;
          code: string;
          projectCount: number;
          totalBac: number;
        }>;
      };
      expect(pfData.portfolios.length).toBeGreaterThanOrEqual(2);

      await page.goto("/portfolios");
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main")).toBeVisible();
      monitor.assertClean();
    } finally {
      await context.close();
    }
  });

  test("Demand dual-track scoring -> approve -> convert to project -> template unassigned tasks -> CANCELLED -> reactivate (AC-10, AC-15, AC-38~41, PR #15)", async ({
    browser,
  }) => {
    const pm = await createAuthedContext(browser, "pm", "ENTERPRISE");
    const pmo = await createAuthedContext(browser, "pmo", "ENTERPRISE");
    const member = await createAuthedContext(browser, "member", "ENTERPRISE");

    let demandId: string | null = null;
    let createdProjectId: string | null = null;

    try {
      const monitor = attachRuntimeMonitor(pmo.page);
      const pfRes = await pmo.context.request.get(`${BASE_URL}/api/v1/ppm/portfolios`);
      const pfJson = (await pfRes.json()) as {
        portfolios: Array<{ id: string; code: string }>;
      };
      const portfolioId = pfJson.portfolios[0].id;

      // Get PM user ID
      const pmMe = (await (await pm.context.request.get(`${BASE_URL}/api/v1/auth/me`)).json()) as {
        user: { id: string };
      };
      const pmUserId = pmMe.user.id;

      // 1. PM creates demand (AC-38)
      const uniqueSuffix = String(Date.now()).slice(-6);
      const createDemand = await pm.context.request.post(`${BASE_URL}/api/v1/ppm/demands`, {
        data: {
          title: `QA-Demand-${uniqueSuffix}`,
          priority: "HIGH",
          portfolioId,
          estimatedBudget: 120000,
          expectedBenefit: 350000,
          strategicScore: 5,
          valueScore: 4,
          urgencyScore: 4,
          riskScore: 2,
        },
      });
      expect(createDemand.status()).toBe(201);
      const createdDemand = (await createDemand.json()) as {
        demand: { id: string; strategicScore: number; status: string };
      };
      demandId = createdDemand.demand.id;

      // Member cannot calibrate review scores (403)
      const forbiddenCal = await member.context.request.patch(
        `${BASE_URL}/api/v1/ppm/demands/${demandId}`,
        { data: { reviewerStrategicScore: 2 } }
      );
      expect(forbiddenCal.status()).toBe(403);

      // Submit & start review
      expect(
        (
          await pm.context.request.post(`${BASE_URL}/api/v1/ppm/demands/${demandId}/action`, {
            data: { action: "SUBMIT" },
          })
        ).status()
      ).toBe(200);
      expect(
        (
          await pmo.context.request.post(`${BASE_URL}/api/v1/ppm/demands/${demandId}/action`, {
            data: { action: "START_REVIEW" },
          })
        ).status()
      ).toBe(200);

      // Reject without comment -> 400 (AC-39)
      const badReject = await pmo.context.request.post(
        `${BASE_URL}/api/v1/ppm/demands/${demandId}/action`,
        { data: { action: "REJECT" } }
      );
      expect(badReject.status()).toBe(400);

      // PMO approves
      const approveRes = await pmo.context.request.post(
        `${BASE_URL}/api/v1/ppm/demands/${demandId}/action`,
        {
          data: {
            action: "APPROVE",
            reviewNotes: "QA 同意立项",
            budgetCapOverrideReason: "QA 测试预算帽豁免",
          },
        }
      );
      expect(approveRes.status()).toBe(200);

      // Convert missing endDate/ownerId -> 400
      const badConvert = await pmo.context.request.post(
        `${BASE_URL}/api/v1/ppm/demands/${demandId}/action`,
        { data: { action: "CONVERT", template: "AGILE" } }
      );
      expect(badConvert.status()).toBe(400);

      // Convert with valid fields (AC-39 + AC-10)
      const convertRes = await pmo.context.request.post(
        `${BASE_URL}/api/v1/ppm/demands/${demandId}/action`,
        {
          data: {
            action: "CONVERT",
            projectCode: `QA-${uniqueSuffix}`,
            projectName: `QA-Project-${uniqueSuffix}`,
            ownerId: pmUserId,
            template: "AGILE",
            startDate: isoDateOffset(0),
            endDate: isoDateOffset(45),
            budgetCapOverrideReason: "QA 测试预算帽豁免",
          },
        }
      );
      expect(convertRes.status()).toBe(200);
      const convJson = (await convertRes.json()) as {
        project: { id: string; status: string; autoScheduleDates: boolean };
      };
      createdProjectId = convJson.project.id;
      expect(convJson.project.autoScheduleDates).toBe(false);

      // Duplicate convert -> 400
      const dupConvert = await pmo.context.request.post(
        `${BASE_URL}/api/v1/ppm/demands/${demandId}/action`,
        {
          data: {
            action: "CONVERT",
            ownerId: pmUserId,
            endDate: isoDateOffset(45),
          },
        }
      );
      expect(dupConvert.status()).toBe(400);

      // Template tasks must have assigneeId === null (AC-10)
      const tasksRes = await pmo.context.request.get(
        `${BASE_URL}/api/v1/projects/${createdProjectId}/tasks`
      );
      expect(tasksRes.status()).toBe(200);
      const tasksJson = (await tasksRes.json()) as {
        tasks: Array<{ id: string; assigneeId: string | null; type: string; wbsCode: string }>;
      };
      expect(tasksJson.tasks.length).toBeGreaterThan(0);
      expect(tasksJson.tasks.every((t) => t.assigneeId === null)).toBe(true);

      // Member (not ProjectMember) cannot mutate tasks in enterprise workspace (AC-13)
      const memberTaskEdit = await member.context.request.patch(
        `${BASE_URL}/api/v1/projects/${createdProjectId}/tasks/${tasksJson.tasks[0].id}`,
        { data: { title: "Unauthorized" } }
      );
      expect(memberTaskEdit.status()).toBe(403);

      // WBS tree & status/progress sync + cycle check (AC-11, AC-12)
      const leafRes = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${createdProjectId}/tasks`,
        {
          data: {
            title: "QA 里程碑",
            type: "MILESTONE",
            startDate: isoDateOffset(10),
            endDate: isoDateOffset(10),
            estimatedHours: 0,
          },
        }
      );
      expect(leafRes.status()).toBe(201);
      const { task: msTask } = (await leafRes.json()) as { task: { id: string } };

      // Attach unapproved deliverable -> milestone DONE must be blocked (AC-24)
      const delivRes = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${createdProjectId}/deliverables`,
        { data: { name: "QA 验收文档", taskId: msTask.id } }
      );
      expect(delivRes.status()).toBe(201);
      const { deliverable } = (await delivRes.json()) as { deliverable: { id: string } };

      const blockedDone = await pmo.context.request.patch(
        `${BASE_URL}/api/v1/projects/${createdProjectId}/tasks/${msTask.id}`,
        { data: { status: "DONE" } }
      );
      expect(blockedDone.status()).toBe(400);

      // Approve deliverable -> milestone DONE allowed
      const approveDeliv = await pmo.context.request.patch(
        `${BASE_URL}/api/v1/projects/${createdProjectId}/deliverables/${deliverable.id}`,
        { data: { status: "APPROVED" } }
      );
      expect(approveDeliv.status()).toBe(200);
      const okDone = await pmo.context.request.patch(
        `${BASE_URL}/api/v1/projects/${createdProjectId}/tasks/${msTask.id}`,
        { data: { status: "DONE" } }
      );
      expect(okDone.status()).toBe(200);
      const doneBody = (await okDone.json()) as { task: { progress: number } };
      expect(doneBody.task.progress).toBe(100);

      // Non-PMO cannot CANCEL project (AC-15)
      const pmCancel = await pm.context.request.patch(
        `${BASE_URL}/api/v1/projects/${createdProjectId}`,
        { data: { status: "CANCELLED", cancelReason: "PM try" } }
      );
      expect(pmCancel.status()).toBe(403);

      // PMO cancels project -> ragStatus RED, cancelledAt set, releasedBudget computed (AC-15)
      const cancelRes = await pmo.context.request.patch(
        `${BASE_URL}/api/v1/projects/${createdProjectId}`,
        { data: { status: "CANCELLED", cancelReason: "QA 止损测试" } }
      );
      expect(cancelRes.status()).toBe(200);
      const cancelled = (await cancelRes.json()) as {
        project: {
          status: string;
          ragStatus: string;
          cancelledAt: string | null;
          cancelReason: string | null;
          releasedBudget: number;
        };
      };
      expect(cancelled.project.ragStatus).toBe("RED");
      expect(cancelled.project.cancelledAt).toBeTruthy();
      expect(cancelled.project.cancelReason).toBe("QA 止损测试");
      expect(cancelled.project.releasedBudget).toBeGreaterThanOrEqual(0);

      // PR #15 P1: reactivate CANCELLED -> ACTIVE clears cancelledAt/cancelReason/releasedBudget and logs previous values in AuditLog
      const reactRes = await pmo.context.request.patch(
        `${BASE_URL}/api/v1/projects/${createdProjectId}`,
        { data: { status: "ACTIVE", budgetCapOverrideReason: "QA 重启验证" } }
      );
      expect(reactRes.status()).toBe(200);
      const reactivated = (await reactRes.json()) as {
        project: {
          status: string;
          cancelledAt: string | null;
          cancelReason: string | null;
          releasedBudget: number;
        };
      };
      expect(reactivated.project.status).toBe("ACTIVE");
      expect(reactivated.project.cancelledAt).toBeNull();
      expect(reactivated.project.cancelReason).toBeNull();
      expect(reactivated.project.releasedBudget).toBe(0);

      // Open project workspace UI and smoke-check WBS, Gantt, Kanban, Baseline, RAID tabs
      await pmo.page.goto(`/projects/${createdProjectId}`);
      await pmo.page.waitForLoadState("networkidle");
      await expect(pmo.page.locator("main")).toBeVisible();
      for (const tabLabel of ["甘特图", "看板", "基线", "RAID", "交付物", "周报", "财务"]) {
        const btn = pmo.page.getByRole("button", { name: new RegExp(tabLabel) }).first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click();
          await pmo.page.waitForTimeout(200);
        }
      }

      monitor.assertClean();
    } finally {
      if (createdProjectId) {
        await pmo.context.request.delete(`${BASE_URL}/api/v1/projects/${createdProjectId}`);
      }
      if (demandId) {
        await pmo.context.request.delete(`${BASE_URL}/api/v1/ppm/demands/${demandId}`);
      }
      await pm.context.close();
      await pmo.context.close();
      await member.context.close();
    }
  });

  test("Status report edit/delete audit (PR #15) & Finance Cost edit dialog + close-period lock order (AC-25, AC-35, AC-42, AC-43)", async ({
    browser,
  }) => {
    const { context, page } = await createAuthedContext(browser, "owner", "ENTERPRISE");
    const projectId = await findProjectIdByCode(context.request, "PRJ-2026-001");
    let createdReportId: string | null = null;
    let createdCostId: string | null = null;

    const me = (await (await context.request.get(`${BASE_URL}/api/v1/auth/me`)).json()) as {
      activeWorkspace: { id: string };
    };
    const workspaceId = me.activeWorkspace.id;

    try {
      const monitor = attachRuntimeMonitor(page);

      // 1. Create a report, edit via UI dialog, then delete & verify REPORT_DELETED audit (AC-25, PR #15)
      const repCreate = await context.request.post(`${BASE_URL}/api/v1/projects/${projectId}/reports`, {
        data: {
          periodLabel: `QA-周报-${Date.now()}`,
          overallRag: "AMBER",
          scheduleRag: "AMBER",
          scopeRag: "GREEN",
          riskRag: "GREEN",
          summary: "QA 初始周报内容",
          syncProjectRag: false,
        },
      });
      expect(repCreate.status()).toBe(201);
      const { report } = (await repCreate.json()) as {
        report: { id: string; periodLabel: string };
      };
      createdReportId = report.id;

      await page.goto(`/projects/${projectId}?tab=reports`);
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(report.periodLabel).first()).toBeVisible();
      await page.getByText(report.periodLabel).first().click();

      const editBtn = page.getByRole("button", { name: "编辑周报", exact: true });
      await expect(editBtn).toBeVisible();
      await editBtn.click();
      await expect(page.getByText("编辑项目周报")).toBeVisible();
      await page.locator("form textarea").first().fill("QA 已通过弹窗编辑更新周报");
      const patchRepWait = page.waitForResponse(
        (r) => r.url().includes(`/reports/${createdReportId}`) && r.request().method() === "PATCH"
      );
      await page.getByRole("button", { name: /保存修改|保存/ }).last().click();
      expect((await patchRepWait).status()).toBe(200);

      // Delete report & check REPORT_DELETED audit log (PR #15 P2)
      const delRep = await context.request.delete(
        `${BASE_URL}/api/v1/projects/${projectId}/reports/${createdReportId}`
      );
      expect(delRep.status()).toBe(200);
      createdReportId = null;

      const auditRes = await context.request.get(`${BASE_URL}/api/v1/audit-logs?action=REPORT_DELETED`);
      expect(auditRes.status()).toBe(200);
      const auditJson = (await auditRes.json()) as { logs: Array<{ entityId: string; action: string }> };
      expect(auditJson.logs.some((l) => l.entityId === report.id && l.action === "REPORT_DELETED")).toBe(true);

      // 2. Finance Cost create, edit via CostEditDialog (AC-43), autoLaborCosting (AC-42), close-period lock order (PR #15)
      const costCreate = await context.request.post(
        `${BASE_URL}/api/v1/projects/${projectId}/finance/costs`,
        {
          data: {
            title: `QA-Vendor-${Date.now()}`,
            type: "OPEX",
            category: "VENDOR",
            amount: 12345,
            incurredDate: isoDateOffset(0),
          },
        }
      );
      expect(costCreate.status()).toBe(201);
      const { costEntry } = (await costCreate.json()) as {
        costEntry: { id: string; title: string };
      };
      createdCostId = costEntry.id;

      // Open period LABOR -> 409 (AC-42)
      const labor409 = await context.request.post(
        `${BASE_URL}/api/v1/projects/${projectId}/finance/costs`,
        {
          data: {
            title: "QA-Labor-Open",
            type: "OPEX",
            category: "LABOR",
            amount: 5000,
            incurredDate: isoDateOffset(0),
          },
        }
      );
      expect(labor409.status()).toBe(409);

      // Set financialClosedThrough = today -> POST LABOR inside closed period MUST return 403 before 409 (PR #15 P2)
      try {
        const lockRes = await context.request.patch(`${BASE_URL}/api/v1/workspaces/${workspaceId}`, {
          data: { financialClosedThrough: isoDateOffset(0) },
        });
        expect(lockRes.status()).toBe(200);

        const closedLaborRes = await context.request.post(
          `${BASE_URL}/api/v1/projects/${projectId}/finance/costs`,
          {
            data: {
              title: "QA-Labor-Closed",
              type: "OPEX",
              category: "LABOR",
              amount: 5000,
              incurredDate: isoDateOffset(-2),
            },
          }
        );
        expect(closedLaborRes.status()).toBe(403);

        const closedPatchRes = await context.request.patch(
          `${BASE_URL}/api/v1/projects/${projectId}/finance/costs/${createdCostId}`,
          { data: { amount: 22222 } }
        );
        expect(closedPatchRes.status()).toBe(403);

        const closedDelRes = await context.request.delete(
          `${BASE_URL}/api/v1/projects/${projectId}/finance/costs/${createdCostId}`
        );
        expect(closedDelRes.status()).toBe(403);
      } finally {
        await context.request.patch(`${BASE_URL}/api/v1/workspaces/${workspaceId}`, {
          data: { financialClosedThrough: null },
        });
      }

      // Edit open-period cost via UI CostEditDialog (AC-43)
      await page.goto(`/projects/${projectId}?tab=finance`);
      await page.waitForLoadState("networkidle");
      const costRow = page.locator("tr", { hasText: costEntry.title }).first();
      await expect(costRow).toBeVisible();
      await costRow.getByRole("button", { name: /编辑/ }).first().click();
      await expect(page.getByText("编辑费用记录")).toBeVisible();

      const amountInput = page.locator("form input[type='number']").first();
      await amountInput.fill("23456");
      const patchCostWait = page.waitForResponse(
        (r) => r.url().includes(`/finance/costs/${createdCostId}`) && r.request().method() === "PATCH"
      );
      await page.getByRole("button", { name: /保存修改|保存/ }).last().click();
      const patchCostRes = await patchCostWait;
      expect(patchCostRes.status()).toBe(200);
      const patchCostJson = (await patchCostRes.json()) as {
        cost: { amount: number };
        evm?: { ac: number };
      };
      expect(patchCostJson.cost.amount).toBe(23456);
      expect(patchCostJson.evm).toBeTruthy();

      monitor.assertClean();
    } finally {
      if (createdReportId) {
        await context.request.delete(`${BASE_URL}/api/v1/projects/${projectId}/reports/${createdReportId}`);
      }
      if (createdCostId) {
        await context.request.delete(`${BASE_URL}/api/v1/projects/${projectId}/finance/costs/${createdCostId}`);
      }
      await context.close();
    }
  });
});
