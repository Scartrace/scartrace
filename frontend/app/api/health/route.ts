import { NextResponse } from "next/server";
import { getCloudHealth } from "@/lib/cloudEngine";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getCloudHealth());
}
