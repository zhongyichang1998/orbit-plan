import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();
  const startedAt = Date.now();
  const uptimeSeconds = Math.round(process.uptime());

  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - startedAt;
    return NextResponse.json(
      {
        status: "ok",
        app: "orbit-plan",
        version: "0.1.0",
        database: "connected",
        latencyMs,
        uptimeSeconds,
        timestamp,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Health check database failure:", error);
    const latencyMs = Date.now() - startedAt;
    return NextResponse.json(
      {
        status: "degraded",
        app: "orbit-plan",
        version: "0.1.0",
        database: "disconnected",
        latencyMs,
        uptimeSeconds,
        timestamp,
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
