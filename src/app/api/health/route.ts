import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      {
        status: "ok",
        app: "orbit-plan",
        version: "0.1.0",
        database: "connected",
        timestamp,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Health check database failure:", error);
    return NextResponse.json(
      {
        status: "degraded",
        app: "orbit-plan",
        version: "0.1.0",
        database: "disconnected",
        timestamp,
      },
      { status: 503 }
    );
  }
}
