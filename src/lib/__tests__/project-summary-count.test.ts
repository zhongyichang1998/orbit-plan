import { describe, expect, it } from "vitest";
import { serializeProject } from "@/lib/serializers";

describe("serializeProject task counts", () => {
  it("includes PHASE nodes in totalTaskCount while taskCount counts leaf nodes", () => {
    const now = new Date("2027-01-01T00:00:00.000Z");
    const dto = serializeProject({
      id: "proj-1",
      workspaceId: "ws-1",
      code: "PRJ-1",
      name: "计数测试项目",
      description: null,
      status: "ACTIVE",
      ragStatus: "GREEN",
      priority: "MEDIUM",
      ownerId: null,
      startDate: now,
      endDate: now,
      progress: 10,
      createdAt: now,
      updatedAt: now,
      tasks: [
        { type: "PHASE", status: "IN_PROGRESS" },
        { type: "PHASE", status: "IN_PROGRESS" },
        { type: "TASK", status: "DONE" },
        { type: "TASK", status: "TODO" },
        { type: "MILESTONE", status: "TODO" },
      ],
    });
    expect(dto.totalTaskCount).toBe(5);
    expect(dto.taskCount).toBe(3);
    expect(dto.doneTaskCount).toBe(1);
    expect(dto.milestoneCount).toBe(1);
  });
});