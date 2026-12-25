import { describe, expect, it } from "vitest";
import { computeBaselineComparison } from "@/lib/baseline";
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
