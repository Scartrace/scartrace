import { NextRequest, NextResponse } from "next/server";
import { extractDocToShipment, InvalidShipmentFileError, runCloudComparison } from "@/lib/cloudEngine";
import type { InspectionDepth } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ detail: "Invalid file: no file was provided." }, { status: 400 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!bytes.length) {
      return NextResponse.json({ detail: "Invalid file: uploaded file is empty." }, { status: 400 });
    }
    const depthRaw = String(form.get("inspection_depth") || "normal");
    const depth: InspectionDepth = depthRaw === "light" || depthRaw === "deep" ? depthRaw : "normal";
    const triggerBand = String(form.get("trigger_band") || "false") === "true";

    const { shipment, redactions, secomOverride } = extractDocToShipment(file.name, bytes);
    return NextResponse.json(runCloudComparison(shipment, depth, triggerBand, secomOverride, redactions));
  } catch (err) {
    if (err instanceof InvalidShipmentFileError) {
      return NextResponse.json({ detail: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Could not process uploaded file." },
      { status: 400 }
    );
  }
}
