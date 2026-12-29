import { describe, expect, it } from "vitest";
import { computeBaselineComparison, detectBaselineStructureDrift } from "@/lib/baseline";
import type { BaselineSnapshotDTO } from "@/types/domain";

describe("computeBaselineComparison", () => {
  it("classifies DELAYED, AHEAD, ON_TRACK, and UNBASELINED tasks accurately", () => {
    const snapshots: BaselineSnapshotDTO[] = [
      {
        id: "s1",
        baselineId: "b1",
        taskId: "t-delayed",
        wbsCode: "1",
        title: "Delayed",
        startDate: "2026-12-01T00:00:00.000Z",
        endDate: "2026-12-05T00:00:00.000Z",
        progress: 40,
        estimatedHours: 16,
      },
      {
        id: "s2",
        baselineId: "b1",
        taskId: "t-ahead",
        wbsCode: "2",
        title: "Ahead",
        startDate: "2026-12-01T00:00:00.000Z",
        endDate: "2026-12-10T00:00:00.000Z",
        progress: 50,
        estimatedHours: 16,
      },
      {
        id: "s3",
        baselineId: "b1",
        taskId: "t-track",
        wbsCode: "3",
        title: "OnTrack",
        startDate: "2026-12-01T00:00:00.000Z",
        endDate: "2026-12-08T00:00:00.000Z",
        progress: 100,
        estimatedHours: 8,
      },
    ];

    const result = computeBaselineComparison(
      [
        {
          id: "t-delayed",
          startDate: "2026-12-01T00:00:00.000Z",
          endDate: "2026-12-08T00:00:00.000Z",
          progress: 55,
        },
        {
          id: "t-ahead",
          startDate: "2026-12-01T00:00:00.000Z",
          endDate: "2026-12-08T00:00:00.000Z",
          progress: 80,
        },
        {
          id: "t-track",
          startDate: "2026-12-01T00:00:00.000Z",
          endDate: "2026-12-08T00:00:00.000Z",
          progress: 100,
        },
        {
          id: "t-new",
          startDate: "2026-12-10T00:00:00.000Z",
          endDate: "2026-12-12T00:00:00.000Z",
          progress: 0,
        },
      ],
      snapshots
    );

    expect(result.byTaskId["t-delayed"]).toMatchObject({
      varianceStatus: "DELAYED",
      endVarianceDays: 3,
      progressVariance: 15,
    });
    expect(result.byTaskId["t-ahead"]).toMatchObject({
      varianceStatus: "AHEAD",
      endVarianceDays: -2,
      progressVariance: 30,
    });
    expect(result.byTaskId["t-track"]).toMatchObject({
      varianceStatus: "ON_TRACK",
      endVarianceDays: 0,
    });
    expect(result.byTaskId["t-new"]).toMatchObject({
      varianceStatus: "UNBASELINED",
      endVarianceDays: null,
    });
    expect(result.summary).toEqual({
      delayedCount: 1,
      aheadCount: 1,
      onTrackCount: 1,
      maxDelayDays: 3,
    });
  });
});

describe("v1.2-4 baseline progress and structure drift rules", () => {
  it("marks tasks DELAYED when dates hold but progress lags more than 10 points", () => {
    const snapshot: BaselineSnapshotDTO = {
      id: "s1",
      baselineId: "b1",
      taskId: "t1",
      wbsCode: "1",
      title: "Lagging",
      startDate: "2026-12-01T00:00:00.000Z",
      endDate: "2026-12-08T00:00:00.000Z",
      progress: 100,
      estimatedHours: 8,
    };
    const delayed = computeBaselineComparison(
      [
        {
          id: "t1",
          startDate: "2026-12-01T00:00:00.000Z",
          endDate: "2026-12-08T00:00:00.000Z",
          progress: 85,
        },
      ],
      [snapshot]
    );
    expect(delayed.byTaskId.t1?.varianceStatus).toBe("DELAYED");
    expect(delayed.byTaskId.t1?.progressVariance).toBe(-15);
    expect(delayed.summary.delayedCount).toBe(1);

    const boundary = computeBaselineComparison(
      [
        {
          id: "t1",
          startDate: "2026-12-01T00:00:00.000Z",
          endDate: "2026-12-08T00:00:00.000Z",
          progress: 90,
        },
      ],
      [snapshot]
    );
    expect(boundary.byTaskId.t1?.varianceStatus).toBe("ON_TRACK");
  });

  it("detects added, removed, and leaf-role-changed tasks", () => {
    const drift = detectBaselineStructureDrift(
      [
        { taskId: "t1", wbsCode: "1", isLeaf: true },
        { taskId: "t2", wbsCode: "2", isLeaf: true },
        { taskId: "t-removed", wbsCode: "3", isLeaf: true },
      ],
      [
        { id: "t1", parentId: null, type: "TASK" },
        { id: "t2", parentId: null, type: "TASK" },
        { id: "t3", parentId: "t2", type: "TASK" },
      ]
    );
    expect(drift).toEqual({
      addedTaskCount: 1,
      removedTaskCount: 1,
      leafRoleChangedCount: 1,
      totalDriftCount: 3,
    });

    const legacy = detectBaselineStructureDrift(
      [
        { taskId: "p1", wbsCode: "1" },
        { taskId: "c1", wbsCode: "1.1" },
      ],
      [
        { id: "p1", parentId: null, type: "PHASE" },
        { id: "c1", parentId: "p1", type: "TASK" },
      ]
    );
    expect(legacy.totalDriftCount).toBe(0);
  });
});
