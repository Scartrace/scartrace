import { NextResponse } from "next/server";
import { getCloudStrategies } from "@/lib/cloudEngine";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getCloudStrategies());
}
