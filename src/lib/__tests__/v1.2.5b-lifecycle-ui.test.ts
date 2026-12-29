import { describe, expect, it } from "vitest";
import { getAllowedProjectStatusOptions } from "@/lib/project-status-ui";
import type { ProjectStatus } from "@/types/domain";

const ALL_STATUSES: ProjectStatus[] = [
  "PLANNING",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
];

const PMO_MATRIX: Record<ProjectStatus, ProjectStatus[]> = {
  PLANNING: ["PLANNING", "ACTIVE", "CANCELLED"],
  ACTIVE: ["ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"],
  ON_HOLD: ["ON_HOLD", "ACTIVE", "CANCELLED"],
  COMPLETED: ["COMPLETED", "ARCHIVED", "ACTIVE"],
  ARCHIVED: ["ARCHIVED", "ACTIVE", "PLANNING"],
  CANCELLED: ["CANCELLED", "ACTIVE", "PLANNING", "ARCHIVED"],
};

// 普通 PM：无 PMO 权限，PLANNING/ON_HOLD 进入 ACTIVE 受需求门禁约束
const PM_GATE_OFF: Record<ProjectStatus, ProjectStatus[]> = {
  PLANNING: ["PLANNING", "ACTIVE"],
  ACTIVE: ["ACTIVE", "ON_HOLD", "COMPLETED"],
  ON_HOLD: ["ON_HOLD", "ACTIVE"],
  COMPLETED: ["COMPLETED", "ARCHIVED"],
  ARCHIVED: ["ARCHIVED"],
  CANCELLED: ["CANCELLED"],
};

const PM_GATE_ON_WITH_DEMAND: Record<ProjectStatus, ProjectStatus[]> = {
  ...PM_GATE_OFF,
};

const PM_GATE_ON_NO_DEMAND: Record<ProjectStatus, ProjectStatus[]> = {
  PLANNING: ["PLANNING"],
  ACTIVE: ["ACTIVE", "ON_HOLD", "COMPLETED"],
  ON_HOLD: ["ON_HOLD"],
  COMPLETED: ["COMPLETED", "ARCHIVED"],
  ARCHIVED: ["ARCHIVED"],
  CANCELLED: ["CANCELLED"],
};

describe("v1.2-5b 项目状态下拉矩阵（个人空间）", () => {
  it.each(ALL_STATUSES)("个人空间当前状态 %s 始终开放全部 6 个状态", (currentStatus) => {
    const options = getAllowedProjectStatusOptions({
      currentStatus,
      isPersonal: true,
      canManagePortfolio: false,
      enforceDemandIntake: true,
      hasSourceDemand: false,
    });
    expect(options).toEqual(ALL_STATUSES);
  });
});

describe("v1.2-5b 项目状态下拉矩阵（企业空间 PMO）", () => {
  it.each(ALL_STATUSES)(
    "PMO 当前状态 %s 不受需求门禁与角色限制，严格遵循生命周期矩阵",
    (currentStatus) => {
      for (const enforceDemandIntake of [true, false]) {
        for (const hasSourceDemand of [true, false]) {
          const options = getAllowedProjectStatusOptions({
            currentStatus,
            isPersonal: false,
            canManagePortfolio: true,
            enforceDemandIntake,
            hasSourceDemand,
          });
          expect(options).toEqual(PMO_MATRIX[currentStatus]);
        }
      }
    }
  );
});

describe("v1.2-5b 项目状态下拉矩阵（企业空间普通 PM × 立项门禁）", () => {
  it.each(ALL_STATUSES)("关闭立项门禁时 %s 允许非 PMO 的合法下一状态", (currentStatus) => {
    for (const hasSourceDemand of [true, false]) {
      const options = getAllowedProjectStatusOptions({
        currentStatus,
        isPersonal: false,
        canManagePortfolio: false,
        enforceDemandIntake: false,
        hasSourceDemand,
      });
      expect(options).toEqual(PM_GATE_OFF[currentStatus]);
    }
  });

  it.each(ALL_STATUSES)(
    "开启立项门禁且已关联已批准需求时 %s 允许进入 ACTIVE",
    (currentStatus) => {
      const options = getAllowedProjectStatusOptions({
        currentStatus,
        isPersonal: false,
        canManagePortfolio: false,
        enforceDemandIntake: true,
        hasSourceDemand: true,
      });
      expect(options).toEqual(PM_GATE_ON_WITH_DEMAND[currentStatus]);
    }
  );

  it.each(ALL_STATUSES)(
    "开启立项门禁且未关联已批准需求时 %s 禁止非 PMO 进入 ACTIVE",
    (currentStatus) => {
      const options = getAllowedProjectStatusOptions({
        currentStatus,
        isPersonal: false,
        canManagePortfolio: false,
        enforceDemandIntake: true,
        hasSourceDemand: false,
      });
      expect(options).toEqual(PM_GATE_ON_NO_DEMAND[currentStatus]);
    }
  );

  it("去重保序：当前状态永远排在第一位且不重复", () => {
    for (const currentStatus of ALL_STATUSES) {
      for (const canManagePortfolio of [true, false]) {
        const options = getAllowedProjectStatusOptions({
          currentStatus,
          isPersonal: false,
          canManagePortfolio,
          enforceDemandIntake: true,
          hasSourceDemand: false,
        });
        expect(options[0]).toBe(currentStatus);
        expect(new Set(options).size).toBe(options.length);
      }
    }
  });
});