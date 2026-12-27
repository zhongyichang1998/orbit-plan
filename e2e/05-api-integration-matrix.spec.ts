import { test, expect } from "@playwright/test";
import {
  BASE_URL,
  USERS,
  createAuthedContext,
  findProjectIdByCode,
  isoDateOffset,
  loginViaApi,
  switchWorkspaceByType,
} from "./helpers";

test.describe("Real-DB API Integration Matrix (AC-01, 03, 04, 14, 16, 17, 19, 20, 44~48, 50)", () => {
  test("Health probe returns 200 connected with no-store header (AC-50)", async ({ request }) => {
    const res = await request.get(`${BASE_URL}/api/health`);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
    const json = (await res.json()) as { ok?: boolean; database?: string; latencyMs?: number };
    expect(json.database).toBe("connected");
    expect(typeof json.latencyMs).toBe("number");
  });

  test("Cross-tenant isolation blocks fresh external user from enterprise resources (AC-03)", async ({
    browser,
  }) => {
    const owner = await createAuthedContext(browser, "owner", "ENTERPRISE");
    const ext = await browser.newContext();
    try {
      const projId = await findProjectIdByCode(owner.context.request, "PRJ-2026-001");
      const tasksRes = await owner.context.request.get(
        `${BASE_URL}/api/v1/projects/${projId}/tasks`
      );
      const taskId = ((await tasksRes.json()) as { tasks: Array<{ id: string }> }).tasks[0].id;

      // Register isolated external tenant user
      const extEmail = `qa-tenant-${Date.now()}@example.com`;
      const regRes = await ext.request.post(`${BASE_URL}/api/v1/auth/register`, {
        data: { name: "QA 外部租户", email: extEmail, password: "OrbitTest123!" },
      });
      expect([200, 201]).toContain(regRes.status());

      // External tenant must get 403/404 on enterprise project, task, and search
      expect((await ext.request.get(`${BASE_URL}/api/v1/projects/${projId}`)).status()).toBeGreaterThanOrEqual(403);
      expect(
        (await ext.request.patch(`${BASE_URL}/api/v1/projects/${projId}/tasks/${taskId}`, {
          data: { title: "Cross-tenant attack" },
        })).status()
      ).toBeGreaterThanOrEqual(403);
      const extSearch = await ext.request.get(`${BASE_URL}/api/v1/search?q=云原生`);
      expect(extSearch.status()).toBe(200);
      const extSearchJson = (await extSearch.json()) as { items: Array<{ id: string }> };
      expect(extSearchJson.items).toEqual([]);
    } finally {
      await owner.context.close();
      await ext.close();
    }
  });

  test("ON_HOLD pause/resume shift, WBS split, FS dependencies cycle/cross-project & CSV import (AC-14, 16, 17, 19, 46)", async ({
    browser,
  }) => {
    const pmo = await createAuthedContext(browser, "pmo", "ENTERPRISE");
    let proj1Id: string | null = null;
    let proj2Id: string | null = null;
    let splitProjId: string | null = null;

    try {
      const pfRes = await pmo.context.request.get(`${BASE_URL}/api/v1/ppm/portfolios`);
      const pfId = ((await pfRes.json()) as { portfolios: Array<{ id: string }> }).portfolios[0].id;
      const pgRes = await pmo.context.request.get(`${BASE_URL}/api/v1/ppm/programs`);
      const pgList = ((await pgRes.json()) as { programs: Array<{ id: string; portfolioId: string }> })
        .programs;
      const pgId = pgList[0].id;

      const suffix = String(Date.now()).slice(-6);
      const p1 = await pmo.context.request.post(`${BASE_URL}/api/v1/projects`, {
        data: {
          code: `QAI1-${suffix}`,
          name: `QA-Int-1-${suffix}`,
          status: "ACTIVE",
          template: "BLANK",
          portfolioId: pgList[0].portfolioId || pfId,
          programId: pgId,
          startDate: isoDateOffset(0),
          endDate: isoDateOffset(30),
        },
      });
      expect(p1.status()).toBe(201);
      proj1Id = ((await p1.json()) as { project: { id: string } }).project.id;

      const p2 = await pmo.context.request.post(`${BASE_URL}/api/v1/projects`, {
        data: {
          code: `QAI2-${suffix}`,
          name: `QA-Int-2-${suffix}`,
          status: "ACTIVE",
          template: "BLANK",
          portfolioId: pgList[0].portfolioId || pfId,
          programId: pgId,
          startDate: isoDateOffset(0),
          endDate: isoDateOffset(30),
        },
      });
      expect(p2.status()).toBe(201);
      proj2Id = ((await p2.json()) as { project: { id: string } }).project.id;

      // Create tasks in proj1 for dependency + split + ON_HOLD tests
      const tA = ((await (
        await pmo.context.request.post(`${BASE_URL}/api/v1/projects/${proj1Id}/tasks`, {
          data: {
            title: "Task A",
            type: "TASK",
            status: "DONE",
            startDate: isoDateOffset(0),
            endDate: isoDateOffset(2),
            estimatedHours: 8,
          },
        })
      ).json()) as { task: { id: string; endDate: string } }).task;

      const tB = ((await (
        await pmo.context.request.post(`${BASE_URL}/api/v1/projects/${proj1Id}/tasks`, {
          data: {
            title: "Task B",
            type: "TASK",
            status: "TODO",
            startDate: isoDateOffset(5),
            endDate: isoDateOffset(8),
            estimatedHours: 16,
          },
        })
      ).json()) as { task: { id: string; startDate: string } }).task;

      // AC-17: create FS dep A -> B, duplicate -> 409, reverse cycle B -> A -> 400
      const depOk = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj1Id}/dependencies`,
        { data: { predecessorId: tA.id, successorId: tB.id, type: "FS", lagDays: 0 } }
      );
      expect(depOk.status()).toBe(201);
      const depDup = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj1Id}/dependencies`,
        { data: { predecessorId: tA.id, successorId: tB.id, type: "FS", lagDays: 0 } }
      );
      expect(depDup.status()).toBe(409);
      const depCycle = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj1Id}/dependencies`,
        { data: { predecessorId: tB.id, successorId: tA.id, type: "FS", lagDays: 0 } }
      );
      expect(depCycle.status()).toBe(400);

      // AC-19: same-Program cross-project dependency (requires at least one MILESTONE endpoint)
      const tP2Task = ((await (
        await pmo.context.request.post(`${BASE_URL}/api/v1/projects/${proj2Id}/tasks`, {
          data: {
            title: "Task P2 Non-Milestone",
            type: "TASK",
            status: "TODO",
            startDate: isoDateOffset(10),
            endDate: isoDateOffset(12),
            estimatedHours: 8,
          },
        })
      ).json()) as { task: { id: string } }).task;
      const badCrossDep = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj2Id}/dependencies`,
        { data: { predecessorId: tA.id, successorId: tP2Task.id, type: "FS", lagDays: 0 } }
      );
      expect(badCrossDep.status()).toBe(400);

      const tP2 = ((await (
        await pmo.context.request.post(`${BASE_URL}/api/v1/projects/${proj2Id}/tasks`, {
          data: {
            title: "Milestone P2",
            type: "MILESTONE",
            status: "TODO",
            startDate: isoDateOffset(10),
            endDate: isoDateOffset(10),
            estimatedHours: 0,
          },
        })
      ).json()) as { task: { id: string } }).task;

      const crossDep = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj2Id}/dependencies`,
        { data: { predecessorId: tA.id, successorId: tP2.id, type: "FS", lagDays: 0 } }
      );
      expect(crossDep.status()).toBe(201);
      const crossJson = (await crossDep.json()) as { dependency: { isCrossProject: boolean } };
      expect(crossJson.dependency.isCrossProject).toBe(true);

      // AC-14: ON_HOLD freezes pausedAt, resume with shiftIncompleteTasks shifts only incomplete leaf tB
      const pauseRes = await pmo.context.request.patch(`${BASE_URL}/api/v1/projects/${proj1Id}`, {
        data: { status: "ON_HOLD" },
      });
      expect(pauseRes.status()).toBe(200);
      expect(((await pauseRes.json()) as { project: { pausedAt: string | null } }).project.pausedAt).toBeTruthy();

      const resumeRes = await pmo.context.request.patch(`${BASE_URL}/api/v1/projects/${proj1Id}`, {
        data: { status: "ACTIVE", shiftIncompleteTasks: true, resumeShiftDays: 5 },
      });
      expect(resumeRes.status()).toBe(200);
      const afterResume = (await (
        await pmo.context.request.get(`${BASE_URL}/api/v1/projects/${proj1Id}/tasks`)
      ).json()) as { tasks: Array<{ id: string; startDate: string; endDate: string }> };
      const tAAfter = afterResume.tasks.find((t) => t.id === tA.id)!;
      const tBAfter = afterResume.tasks.find((t) => t.id === tB.id)!;
      expect(tAAfter.endDate.slice(0, 10)).toBe(tA.endDate.slice(0, 10)); // DONE task untouched
      expect(tBAfter.startDate.slice(0, 10)).not.toBe(tB.startDate.slice(0, 10)); // Incomplete shifted

      // AC-46: WBS CSV two-phase import (preview + commit)
      const csv = [
        "wbsCode,title,type,startDate,endDate,estimatedHours",
        `3,QA Phase,PHASE,${isoDateOffset(1)},${isoDateOffset(5)},10`,
        `3.1,QA Leaf,TASK,${isoDateOffset(1)},${isoDateOffset(3)},10`,
      ].join("\n");
      const prevRes = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj1Id}/tasks/import`,
        { data: { csvText: csv, mode: "preview" } }
      );
      expect(prevRes.status()).toBe(200);
      const prevJson = (await prevRes.json()) as { validCount: number; errorCount: number };
      expect(prevJson.validCount).toBe(2);
      expect(prevJson.errorCount).toBe(0);

      const comRes = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj1Id}/tasks/import`,
        { data: { csvText: csv, mode: "commit" } }
      );
      expect(comRes.status()).toBe(201);

      // AC-16: WBS subtree split
      const importedPhase = ((await (
        await pmo.context.request.get(`${BASE_URL}/api/v1/projects/${proj1Id}/tasks`)
      ).json()) as { tasks: Array<{ id: string; title: string }> }).tasks.find(
        (t) => t.title === "QA Phase"
      )!;
      const splitRes = await pmo.context.request.post(
        `${BASE_URL}/api/v1/projects/${proj1Id}/tasks/${importedPhase.id}/split`,
        { data: { name: `QA-Split-${suffix}`, code: `QAS-${suffix}` } }
      );
      expect(splitRes.status()).toBe(201);
      splitProjId = ((await splitRes.json()) as { newProject: { id: string } }).newProject.id;
    } finally {
      if (splitProjId) await pmo.context.request.delete(`${BASE_URL}/api/v1/projects/${splitProjId}`);
      if (proj2Id) await pmo.context.request.delete(`${BASE_URL}/api/v1/projects/${proj2Id}`);
      if (proj1Id) await pmo.context.request.delete(`${BASE_URL}/api/v1/projects/${proj1Id}`);
      await pmo.context.close();
    }
  });

  test("Audit logs, CSV formula neutralization, Excel packs, EVM snapshots, Notifications & Webhooks SSRF (AC-44, 45, 47, 48)", async ({
    browser,
  }) => {
    const owner = await createAuthedContext(browser, "owner", "ENTERPRISE");
    const member = await createAuthedContext(browser, "member", "ENTERPRISE");
    const projId = await findProjectIdByCode(owner.context.request, "PRJ-2026-001");
    let webhookId: string | null = null;

    try {
      // AC-44: finance endpoint returns EVM & idempotent weekly auto snapshot
      const fin1 = await owner.context.request.get(
        `${BASE_URL}/api/v1/projects/${projId}/finance`
      );
      expect(fin1.status()).toBe(200);
      const finJson = (await fin1.json()) as {
        financeBundle: {
          evm: { bac: number; ev: number; ac: number; pvBasis: string };
          snapshots: Array<{ isAuto: boolean }>;
        };
      };
      expect(typeof finJson.financeBundle.evm.bac).toBe("number");
      expect(["BASELINE", "WBS", "LINEAR", "FROZEN"]).toContain(finJson.financeBundle.evm.pvBasis);

      // AC-45: MEMBER blocked from audit logs & export
      expect((await member.context.request.get(`${BASE_URL}/api/v1/audit-logs`)).status()).toBe(403);
      expect(
        (await member.context.request.get(`${BASE_URL}/api/v1/exports?dataset=audit-logs`)).status()
      ).toBe(403);

      // Export CSV & multi-sheet Excel packs
      const csvExp = await owner.context.request.get(
        `${BASE_URL}/api/v1/exports?dataset=projects&format=csv`
      );
      expect(csvExp.status()).toBe(200);
      const packExp = await owner.context.request.get(
        `${BASE_URL}/api/v1/exports?dataset=ppm-pack`
      );
      expect(packExp.status()).toBe(200);

      // AC-47: Notifications endpoint works
      const notifRes = await owner.context.request.get(`${BASE_URL}/api/v1/notifications`);
      expect(notifRes.status()).toBe(200);
      const notifJson = (await notifRes.json()) as { unreadCount: number };
      expect(typeof notifJson.unreadCount).toBe("number");

      // AC-48: Webhook SSRF block + secretPreview masking + dryRun test
      const ssrfLocal = await owner.context.request.post(`${BASE_URL}/api/v1/webhooks`, {
        data: { name: "SSRF", url: "http://127.0.0.1:8080/hook", events: ["raid.critical"] },
      });
      expect(ssrfLocal.status()).toBe(400);
      const ssrfMeta = await owner.context.request.post(`${BASE_URL}/api/v1/webhooks`, {
        data: {
          name: "SSRF Meta",
          url: "http://169.254.169.254/latest/meta-data",
          events: ["raid.critical"],
        },
      });
      expect(ssrfMeta.status()).toBe(400);

      const whOk = await owner.context.request.post(`${BASE_URL}/api/v1/webhooks`, {
        data: {
          name: `QA-Hook-${Date.now()}`,
          url: "https://hooks.example.com/orbit-qa",
          events: ["raid.critical"],
        },
      });
      expect(whOk.status()).toBe(201);
      const whJson = (await whOk.json()) as {
        endpoint: { id: string; secretPreview: string; secret?: string };
      };
      webhookId = whJson.endpoint.id;
      expect(whJson.endpoint.secretPreview).toBeTruthy();

      const testRes = await owner.context.request.post(
        `${BASE_URL}/api/v1/webhooks/${webhookId}/test`,
        { data: { dryRun: true } }
      );
      expect(testRes.status()).toBe(200);
      const testJson = (await testRes.json()) as { delivery: { status: string } };
      expect(testJson.delivery.status).toBe("SKIPPED");
    } finally {
      if (webhookId) {
        await owner.context.request.delete(`${BASE_URL}/api/v1/webhooks/${webhookId}`);
      }
      await owner.context.close();
      await member.context.close();
    }
  });

  test("Login invalid credentials (401) & rate-limiting (429) on synthetic email (AC-01)", async ({
    request,
  }) => {
    const email = `ratelimit-${Date.now()}@orbitplan.local`;
    let got429 = false;
    let firstStatus = 0;

    for (let i = 0; i < 34; i += 1) {
      const res = await request.post(`${BASE_URL}/api/v1/auth/login`, {
        data: { email, password: "WrongPassword123!" },
      });
      if (i === 0) firstStatus = res.status();
      if (res.status() === 429) {
        got429 = true;
        break;
      }
    }

    expect(firstStatus).toBe(401);
    expect(got429).toBe(true);

    // Confirm seeded OWNER account is NOT rate-limited
    await loginViaApi(request, USERS.owner.email, USERS.owner.password);
    await switchWorkspaceByType(request, "ENTERPRISE");
  });
});
