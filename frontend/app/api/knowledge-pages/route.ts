import { NextResponse } from "next/server";
import { getCloudKnowledgePages } from "@/lib/cloudEngine";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getCloudKnowledgePages());
}
