import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const { auth, response } = await requireApiAuth();
  if (response) return response;
  return NextResponse.json(auth);
}
