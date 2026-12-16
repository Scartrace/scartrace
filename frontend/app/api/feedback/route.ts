import { NextRequest, NextResponse } from "next/server";
import { submitCloudFeedback } from "@/lib/cloudEngine";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      event_id: string;
      strategy_id: string;
      reward: number;
    };
    return NextResponse.json(submitCloudFeedback(body));
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Feedback error" },
      { status: 400 }
    );
  }
}
