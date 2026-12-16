import { NextRequest, NextResponse } from "next/server";
import { saveCloudHumanReview } from "@/lib/cloudEngine";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: { decision_id: string } }
) {
  const body = (await req.json()) as { verdict: string; reviewer?: string };
  return NextResponse.json(
    saveCloudHumanReview(context.params.decision_id, body.verdict, body.reviewer || "Quality Lead")
  );
}
