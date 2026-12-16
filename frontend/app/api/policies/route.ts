import { NextRequest, NextResponse } from "next/server";
import { addCloudPolicy, getCloudPolicies } from "@/lib/cloudEngine";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getCloudPolicies());
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    policy_id: string;
    title?: string;
    site: string;
    line: string;
    part_family: string;
    required_test: string;
    supersedes_id?: string | null;
    approved_by: string;
  };
  return NextResponse.json(addCloudPolicy(body));
}
