import { describe, expect, it } from "vitest";
import {
  buildNavigation,
  flattenNavGroups,
  resolveRoleIdentity,
  type NavBadges,
} from "@/lib/navigation";
import type { WorkspaceRole } from "@/types/domain";

const FULL_BADGES: NavBadges = {
  pendingDemands: 3,
  pendingChanges: 5,
  pendingTimesheets: 2,
};

const FULL_PERMISSIONS = {
  canManageWorkspace: true,
  canManagePortfolio: true,
  canCreateProject: true,
  canEditTask: true,
  canApproveTimesheet: true,
};

function badgesOf(role: WorkspaceRole, navBadges: NavBadges = FULL_BADGES) {
  const groups = buildNavigation({
    workspaceType: "ENTERPRISE",
    role,
    permissions: FULL_PERMISSIONS,
    navBadges,
  });
  return groups.map((group) => ({
    groupLabel: group.groupLabel,
    items: group.items.map((item) => ({ href: item.href, badgeCount: item.badgeCount })),
  }));
}

describe("v1.3-3 导航分组与角标注入", () => {
  it("PERSONAL 空间保持原有 6 项导航顺序与文案 key", () => {
    const groups = buildNavigation({
      workspaceType: "PERSONAL",
      role: "OWNER",
      permissions: FULL_PERMISSIONS,
      navBadges: FULL_BADGES,
    });
    expect(groups).toHaveLength(1);
    expect(groups[0].groupLabelKey).toBe("navGroupPersonal");
    expect(groups[0].items.map((item) => item.href)).toEqual([
      "/my-day",
      "/inbox",
      "/schedule",
      "/projects",
      "/governance",
      "/settings",
    ]);
    expect(groups[0].items.map((item) => item.labelKey)).toEqual([
      "myDay",
      "inbox",
      "schedule",
      "personalProjects",
      "dataAndNotices",
      "workspaceSettings",
    ]);
    expect(flattenNavGroups(groups).every((item) => item.badgeCount === undefined)).toBe(true);
  });

  it("OWNER / ADMIN 呈现投资决策视角的三组导航并挂载三类待办角标", () => {
    for (const role of ["OWNER", "ADMIN"] as const) {
      expect(resolveRoleIdentity("ENTERPRISE", role)).toMatchObject({
        key: "investor",
        label: "投资决策视角",
      });
      expect(badgesOf(role)).toEqual([
        {
          groupLabel: "投资决策",
          items: [
            { href: "/dashboard", badgeCount: undefined },
            { href: "/portfolios", badgeCount: 3 },
          ],
        },
        {
          groupLabel: "治理与风控",
          items: [
            { href: "/projects", badgeCount: 5 },
            { href: "/resources", badgeCount: undefined },
            { href: "/governance", badgeCount: undefined },
          ],
        },
        {
          groupLabel: "审批与配置",
          items: [
            { href: "/timesheets", badgeCount: 2 },
            { href: "/settings/members", badgeCount: undefined },
            { href: "/settings", badgeCount: undefined },
            { href: "/my-tasks", badgeCount: undefined },
          ],
        },
      ]);
    }
  });

  it("PMO 呈现治理中枢分组、角标挂载与配置组顺序", () => {
    expect(resolveRoleIdentity("ENTERPRISE", "PMO")).toMatchObject({
      key: "pmo",
      label: "PMO 治理中枢",
    });
    expect(badgesOf("PMO")).toEqual([
      {
        groupLabel: "PMO 治理中枢",
        items: [
          { href: "/dashboard", badgeCount: undefined },
          { href: "/portfolios", badgeCount: 3 },
          { href: "/resources", badgeCount: undefined },
          { href: "/governance", badgeCount: undefined },
        ],
      },
      {
        groupLabel: "监控与审批",
        items: [
          { href: "/projects", badgeCount: 5 },
          { href: "/timesheets", badgeCount: 2 },
        ],
      },
      {
        groupLabel: "个人与配置",
        items: [
          { href: "/my-tasks", badgeCount: undefined },
          { href: "/settings/members", badgeCount: undefined },
          { href: "/settings", badgeCount: undefined },
        ],
      },
    ]);
  });

  it("PROJECT_MANAGER 降噪：两组导航、隐藏成员与权限、仅挂工时角标", () => {
    expect(resolveRoleIdentity("ENTERPRISE", "PROJECT_MANAGER")).toMatchObject({
      key: "pm",
      label: "项目交付视角",
    });
    const groups = badgesOf("PROJECT_MANAGER");
    expect(groups.map((group) => group.groupLabel)).toEqual(["项目交付", "协同与参考"]);
    expect(groups).toEqual([
      {
        groupLabel: "项目交付",
        items: [
          { href: "/dashboard", badgeCount: undefined },
          { href: "/projects", badgeCount: undefined },
          { href: "/timesheets", badgeCount: 2 },
          { href: "/my-tasks", badgeCount: undefined },
        ],
      },
      {
        groupLabel: "协同与参考",
        items: [
          { href: "/resources", badgeCount: undefined },
          { href: "/portfolios", badgeCount: undefined },
          { href: "/governance", badgeCount: undefined },
          { href: "/settings", badgeCount: undefined },
        ],
      },
    ]);
    const hrefs = flattenNavGroups(
      buildNavigation({ workspaceType: "ENTERPRISE", role: "PROJECT_MANAGER", permissions: FULL_PERMISSIONS })
    ).map((item) => item.href);
    expect(hrefs).not.toContain("/settings/members");
  });

  it("MEMBER / VIEWER 降噪：隐藏组合、审计与成员管理噪声且不挂角标", () => {
    expect(resolveRoleIdentity("ENTERPRISE", "MEMBER")).toMatchObject({
      key: "member",
      label: "成员执行视角",
    });
    expect(resolveRoleIdentity("ENTERPRISE", "VIEWER")).toMatchObject({
      key: "viewer",
      label: "只读访客",
    });
    for (const role of ["MEMBER", "VIEWER"] as const) {
      const groups = badgesOf(role);
      expect(groups).toEqual([
        {
          groupLabel: "我的工作",
          items: [
            { href: "/dashboard", badgeCount: undefined },
            { href: "/my-tasks", badgeCount: undefined },
            { href: "/timesheets", badgeCount: undefined },
            { href: "/projects", badgeCount: undefined },
          ],
        },
        {
          groupLabel: "团队与账号",
          items: [
            { href: "/resources", badgeCount: undefined },
            { href: "/settings", badgeCount: undefined },
          ],
        },
      ]);
    }
  });

  it("PM 与 MEMBER 侧边栏明显区分：项目成员与治理入口收敛", () => {
    const pmHrefs = flattenNavGroups(
      buildNavigation({ workspaceType: "ENTERPRISE", role: "PROJECT_MANAGER", permissions: FULL_PERMISSIONS })
    ).map((item) => item.href);
    const memberHrefs = flattenNavGroups(
      buildNavigation({ workspaceType: "ENTERPRISE", role: "MEMBER", permissions: FULL_PERMISSIONS })
    ).map((item) => item.href);
    const pmoHrefs = flattenNavGroups(
      buildNavigation({ workspaceType: "ENTERPRISE", role: "PMO", permissions: FULL_PERMISSIONS })
    ).map((item) => item.href);
    expect(pmHrefs).not.toContain("/settings/members");
    expect(memberHrefs).not.toContain("/portfolios");
    expect(memberHrefs).not.toContain("/governance");
    expect(memberHrefs).not.toContain("/settings/members");
    expect(pmHrefs).not.toEqual(pmoHrefs);
    expect(memberHrefs.length).toBeLessThan(pmHrefs.length);
  });

  it("权限不足时不挂载无权限角标", () => {
    const ownerGroups = buildNavigation({
      workspaceType: "ENTERPRISE",
      role: "OWNER",
      permissions: { ...FULL_PERMISSIONS, canManagePortfolio: false, canApproveTimesheet: false },
      navBadges: FULL_BADGES,
    });
    const badges = flattenNavGroups(ownerGroups).filter((item) => item.badgeCount !== undefined);
    expect(badges).toHaveLength(0);

    const pmoGroups = buildNavigation({
      workspaceType: "ENTERPRISE",
      role: "PMO",
      permissions: { ...FULL_PERMISSIONS, canApproveTimesheet: false },
      navBadges: FULL_BADGES,
    });
    const flat = flattenNavGroups(pmoGroups);
    expect(flat.find((item) => item.href === "/portfolios")?.badgeCount).toBe(3);
    expect(flat.find((item) => item.href === "/projects")?.badgeCount).toBe(5);
    expect(flat.find((item) => item.href === "/timesheets")?.badgeCount).toBeUndefined();
  });

  it("角标为 0 或未传时不渲染角标", () => {
    const groups = buildNavigation({
      workspaceType: "ENTERPRISE",
      role: "OWNER",
      permissions: FULL_PERMISSIONS,
      navBadges: { pendingDemands: 0, pendingChanges: 0, pendingTimesheets: 0 },
    });
    expect(flattenNavGroups(groups).every((item) => item.badgeCount === undefined)).toBe(true);
  });
});
