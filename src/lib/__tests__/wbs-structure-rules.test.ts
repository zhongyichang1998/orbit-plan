import { describe, expect, it } from "vitest";
import { planWbsStructureMove, type WbsStructureTask } from "@/lib/wbs-structure";
import { getTaskTypeChangeError } from "@/lib/wbs-task-rules";

const tasks: WbsStructureTask[] = [
  { id: "a", parentId: null, sortOrder: 1, type: "TASK" },
  { id: "b", parentId: null, sortOrder: 2, type: "TASK" },
  { id: "c", parentId: null, sortOrder: 3, type: "TASK" },
  { id: "m", parentId: null, sortOrder: 4, type: "MILESTONE" },
  { id: "x", parentId: null, sortOrder: 5, type: "TASK" },
  { id: "b1", parentId: "b", sortOrder: 1, type: "TASK" },
];

describe("planWbsStructureMove", () => {
  it("moves a node up/down within siblings and rejects edges", () => {
    expect(planWbsStructureMove(tasks, "b", "move_up")).toEqual({
      ok: true,
      updates: [
        { id: "b", sortOrder: 1 },
        { id: "a", sortOrder: 2 },
      ],
    });
    expect(planWbsStructureMove(tasks, "a", "move_up").ok).toBe(false);
    expect(planWbsStructureMove(tasks, "x", "move_down").ok).toBe(false);
  });

  it("indents under the previous sibling and blocks mounting under a milestone", () => {
    const plan = planWbsStructureMove(tasks, "b", "indent");
    expect(plan).toEqual({
      ok: true,
      updates: [{ id: "b", parentId: "a", sortOrder: 1 }],
    });
    expect(planWbsStructureMove(tasks, "x", "indent").ok).toBe(false);
  });

  it("outdents into parent's sibling list immediately after the parent", () => {
    const plan = planWbsStructureMove(tasks, "b1", "outdent");
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      const update = plan.updates.find((u) => u.id === "b1");
      expect(update).toMatchObject({ parentId: null, sortOrder: 3 });
      expect(plan.updates.some((u) => u.id === "b" && u.sortOrder === 2)).toBe(true);
    }
    expect(planWbsStructureMove(tasks, "a", "outdent").ok).toBe(false);
  });
});

describe("getTaskTypeChangeError", () => {
  it("blocks leaving MILESTONE while deliverables are attached", () => {
    expect(
      getTaskTypeChangeError({
        existingType: "MILESTONE",
        nextType: "TASK",
        childCount: 0,
        deliverableCount: 2,
      })
    ).toContain("交付物");
    expect(
      getTaskTypeChangeError({
        existingType: "MILESTONE",
        nextType: "TASK",
        childCount: 0,
        deliverableCount: 0,
      })
    ).toBeNull();
  });

  it("blocks converting a parent with children into MILESTONE", () => {
    expect(
      getTaskTypeChangeError({
        existingType: "PHASE",
        nextType: "MILESTONE",
        childCount: 3,
        deliverableCount: 0,
      })
    ).toContain("子节点");
  });
});
