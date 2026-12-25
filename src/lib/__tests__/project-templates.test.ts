import { describe, expect, it } from "vitest";
import { buildTemplateTasks } from "@/lib/project-templates";

describe("project templates", () => {
  const anchor = new Date("2026-12-01T00:00:00Z");

  it("returns empty array for BLANK template", () => {
    expect(buildTemplateTasks("BLANK", anchor)).toEqual([]);
  });

  it("builds structured phases, tasks, and milestones for AGILE template", () => {
    const nodes = buildTemplateTasks("AGILE", anchor);
    expect(nodes.length).toBe(3);
    expect(nodes.every((n) => n.type === "PHASE")).toBe(true);
    expect(nodes.flatMap((n) => n.children).some((c) => c.type === "MILESTONE")).toBe(true);
  });

  it("builds structured phases, tasks, and milestones for WATERFALL template", () => {
    const nodes = buildTemplateTasks("WATERFALL", anchor);
    expect(nodes.length).toBe(3);
    expect(nodes.flatMap((n) => n.children).length).toBeGreaterThanOrEqual(6);
  });
});
