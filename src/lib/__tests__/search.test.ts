import { describe, expect, it } from "vitest";
import { interleaveSearchBuckets, parseGlobalSearchParams } from "@/lib/search";
import type { GlobalSearchItemDTO } from "@/types/domain";

function makeItem(type: GlobalSearchItemDTO["type"], id: string): GlobalSearchItemDTO {
  return {
    type,
    id,
    code: id.toUpperCase(),
    title: `Item ${id}`,
    subtitle: "测试副标题",
    url: `/test/${id}`,
  };
}

describe("global search helpers", () => {
  it("validates query length and trims whitespace", () => {
    expect(parseGlobalSearchParams({ q: "" })).toMatchObject({ ok: false });
    expect(parseGlobalSearchParams({ q: "   " })).toMatchObject({ ok: false });
    expect(parseGlobalSearchParams({ q: "a".repeat(81) })).toMatchObject({ ok: false });
    expect(parseGlobalSearchParams({ q: "  星轨  " })).toEqual({
      ok: true,
      query: "星轨",
      types: ["project", "task", "demand", "raid", "deliverable"],
      limit: 20,
    });
  });

  it("parses, deduplicates, and rejects invalid search types", () => {
    expect(
      parseGlobalSearchParams({ q: "ERP", types: "project, task, project" })
    ).toMatchObject({
      ok: true,
      types: ["project", "task"],
    });
    expect(parseGlobalSearchParams({ q: "ERP", types: "project,unknown" })).toMatchObject({
      ok: false,
    });
    expect(parseGlobalSearchParams({ q: "ERP", types: ",,," })).toMatchObject({
      ok: false,
    });
  });

  it("validates and caps limit between 1 and 50", () => {
    expect(parseGlobalSearchParams({ q: "ERP", limit: "0" })).toMatchObject({ ok: false });
    expect(parseGlobalSearchParams({ q: "ERP", limit: "-5" })).toMatchObject({ ok: false });
    expect(parseGlobalSearchParams({ q: "ERP", limit: "abc" })).toMatchObject({ ok: false });
    expect(parseGlobalSearchParams({ q: "ERP", limit: "10" })).toMatchObject({
      ok: true,
      limit: 10,
    });
    expect(parseGlobalSearchParams({ q: "ERP", limit: "120" })).toMatchObject({
      ok: true,
      limit: 50,
    });
  });

  it("round-robin interleaves buckets up to limit", () => {
    const projects = [makeItem("project", "p1"), makeItem("project", "p2")];
    const tasks = [makeItem("task", "t1"), makeItem("task", "t2"), makeItem("task", "t3")];
    const demands = [makeItem("demand", "d1")];

    expect(interleaveSearchBuckets([projects, tasks, demands], 5).map((x) => x.id)).toEqual([
      "p1",
      "t1",
      "d1",
      "p2",
      "t2",
    ]);
    expect(interleaveSearchBuckets([projects, tasks], 0)).toEqual([]);
  });
});
