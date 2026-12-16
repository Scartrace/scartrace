import { NextRequest, NextResponse } from "next/server";
import { getGraphData } from "@/lib/cloudEngine";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: { supplier: string } }
) {
  const graph = getGraphData(decodeURIComponent(context.params.supplier || ""));
  if (!graph) {
    return NextResponse.json({ detail: "Supplier not found" }, { status: 404 });
  }
  return NextResponse.json(graph);
}
