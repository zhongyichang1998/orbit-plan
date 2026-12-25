import { describe, expect, it } from "vitest";
import { buildTemplateTasks } from "@/lib/project-templates";

describe("project templates", () => {
  const anchor = new Date("2026-12-01T00:00:00Z");

  it("returns empty array for BLANK template", () => {
    expect(buildTemplateTasks("BLANK", anchor)).toEqual([]);
  });

  it("builds consistent AGILE phase hours, date envelopes, and unassigned tasks", () => {
    const nodes = buildTemplateTasks("AGILE", anchor);
    expect(nodes.length).toBe(3);
    expect(nodes.every((n) => n.type === "PHASE")).toBe(true);
    expect(nodes.flatMap((n) => n.children).some((c) => c.type === "MILESTONE")).toBe(true);

    for (const phase of nodes) {
      expect(phase.assigneeId ?? null).toBeNull();
      const childSum = phase.children.reduce((sum, c) => sum + c.estimatedHours, 0);
      expect(phase.estimatedHours).toBe(childSum);

      const minStart = Math.min(...phase.children.map((c) => c.startDate.getTime()));
      const maxEnd = Math.max(...phase.children.map((c) => c.endDate.getTime()));
      expect(phase.startDate.getTime()).toBe(minStart);
      expect(phase.endDate.getTime()).toBe(maxEnd);

      for (const child of phase.children) {
        expect(child.assigneeId ?? null).toBeNull();
      }
    }
  });

  it("builds consistent WATERFALL phase hours, date envelopes, and unassigned tasks", () => {
    const nodes = buildTemplateTasks("WATERFALL", anchor);
    expect(nodes.length).toBe(3);
    expect(nodes.flatMap((n) => n.children).length).toBeGreaterThanOrEqual(6);

    for (const phase of nodes) {
      expect(phase.assigneeId ?? null).toBeNull();
      const childSum = phase.children.reduce((sum, c) => sum + c.estimatedHours, 0);
      expect(phase.estimatedHours).toBe(childSum);

      const minStart = Math.min(...phase.children.map((c) => c.startDate.getTime()));
      const maxEnd = Math.max(...phase.children.map((c) => c.endDate.getTime()));
      expect(phase.startDate.getTime()).toBe(minStart);
      expect(phase.endDate.getTime()).toBe(maxEnd);

      for (const child of phase.children) {
        expect(child.assigneeId ?? null).toBeNull();
      }
    }
  });
});
