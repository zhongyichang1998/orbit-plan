import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  loadMyTimesheetWeek,
  loadTimesheetApprovals,
  putTimesheetSchema,
  saveWeeklyTimesheet,
} from "@/lib/timesheets";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  const workspaceId = auth.activeWorkspace.id;
  const { searchParams } = req.nextUrl;
  const scope = searchParams.get("scope") ?? "mine";
  const isPmoPlus = auth.permissions.canManagePortfolio;

  if (scope === "approvals") {
    if (!auth.permissions.canApproveTimesheet) {
      return NextResponse.json(
        { error: "仅项目负责人或 PMO 及以上角色可查看工时审批列表" },
        { status: 403 }
      );
    }

    const payload = await loadTimesheetApprovals({
      workspaceId,
      userId: auth.user.id,
      isPmoPlus,
      statusParam: searchParams.get("status"),
      workspaceType: auth.activeWorkspace.type,
      canApproveTimesheet: auth.permissions.canApproveTimesheet,
    });
    return NextResponse.json(payload);
  }

  const payload = await loadMyTimesheetWeek({
    workspaceId,
    userId: auth.user.id,
    isPmoPlus,
    canApproveTimesheet: auth.permissions.canApproveTimesheet,
    weekStartParam: searchParams.get("weekStart"),
    workspaceType: auth.activeWorkspace.type,
  });
  return NextResponse.json(payload);
}

export async function PUT(req: NextRequest) {
  const { auth, response } = await requireApiAuth();
  if (response) return response;

  if (!auth.permissions.canEditTask) {
    return NextResponse.json({ error: "当前只读角色无权填报工时" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = putTimesheetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数校验失败" },
        { status: 400 }
      );
    }

    const result = await saveWeeklyTimesheet({
      workspaceId: auth.activeWorkspace.id,
      userId: auth.user.id,
      input: parsed.data,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ timesheet: result.timesheet });
  } catch (error) {
    console.error("Save timesheet error:", error);
    return NextResponse.json({ error: "保存工时单失败" }, { status: 500 });
  }
}
