import { NextRequest, NextResponse } from "next/server";
import { findShipment, runCloudComparison } from "@/lib/cloudEngine";
import type { InspectionDepth } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    report_id: string;
    trigger_band?: boolean;
    inspection_depth?: InspectionDepth;
    extended_screen_status?: string;
  };
  const baseShipment = findShipment(body.report_id);
  if (!baseShipment) {
    return NextResponse.json({ detail: `Shipment ${body.report_id} not found` }, { status: 404 });
  }
  const shipment = body.extended_screen_status
    ? { ...baseShipment, extended_screen_status: body.extended_screen_status }
    : baseShipment;
  const depth = body.inspection_depth || "normal";
  return NextResponse.json(runCloudComparison(shipment, depth, Boolean(body.trigger_band)));
}
