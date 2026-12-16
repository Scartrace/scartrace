import { NextRequest, NextResponse } from "next/server";
import { extractDocToShipment, runCloudComparison } from "@/lib/cloudEngine";
import type { InspectionDepth } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ detail: "Uploaded file missing" }, { status: 400 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.length) {
    return NextResponse.json({ detail: "Uploaded file is empty" }, { status: 400 });
  }
  const depthRaw = String(form.get("inspection_depth") || "normal");
  const depth: InspectionDepth = depthRaw === "light" || depthRaw === "deep" ? depthRaw : "normal";
  const triggerBand = String(form.get("trigger_band") || "false") === "true";

  const { shipment, redactions, secomOverride } = extractDocToShipment(file.name, bytes);
  return NextResponse.json(runCloudComparison(shipment, depth, triggerBand, secomOverride, redactions));
}
