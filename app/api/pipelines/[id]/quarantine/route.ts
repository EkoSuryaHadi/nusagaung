import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

interface QuarantineRecord {
  id: number;
  pipeline_id: number | null;
  run_id: number | null;
  table_name: string | null;
  reason: string | null;
  raw_row: Record<string, unknown> | null;
  created_at: Date | string;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const pipelineId = parseInt(id, 10);
  if (isNaN(pipelineId)) {
    return NextResponse.json({ error: "Invalid pipeline ID" }, { status: 400 });
  }

  // Verify ownership or tenant access
  const pipeline = await prisma.pipeline.findFirst({
    where: {
      id: pipelineId,
      userId: session.userId,
      ...(session.tenantId ? { tenantId: session.tenantId } : {}),
    },
    select: { id: true, name: true },
  });

  if (!pipeline) {
    return NextResponse.json({ error: "Pipeline not found" }, { status: 404 });
  }

  const url = new URL(req.url);
  const runId = url.searchParams.get("runId");
  const format = url.searchParams.get("format") || "json";
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "100", 10), 1000);

  try {
    // Ensure quarantine schema & table exist safely
    await prisma.$executeRawUnsafe(`
      CREATE SCHEMA IF NOT EXISTS silver;
      CREATE TABLE IF NOT EXISTS silver._quarantine_records (
        id SERIAL PRIMARY KEY,
        pipeline_id INT,
        run_id INT,
        table_name TEXT,
        reason TEXT,
        raw_row JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    let query = `
      SELECT id, pipeline_id, run_id, table_name, reason, raw_row, created_at
      FROM silver._quarantine_records
      WHERE pipeline_id = $1
    `;
    const queryParams: any[] = [pipelineId];

    if (runId) {
      query += ` AND run_id = $2 ORDER BY id DESC LIMIT $3`;
      queryParams.push(parseInt(runId, 10), limit);
    } else {
      query += ` ORDER BY id DESC LIMIT $2`;
      queryParams.push(limit);
    }

    const rows = await prisma.$queryRawUnsafe<QuarantineRecord[]>(query, ...queryParams);

    // If CSV download is requested
    if (format === "csv") {
      if (rows.length === 0) {
        return new NextResponse("id,pipeline_id,run_id,table_name,reason,created_at\n", {
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": `attachment; filename="quarantine_pipeline_${pipelineId}.csv"`,
          },
        });
      }

      // Collect unique keys from raw_row JSON
      const sampleKeys = new Set<string>();
      rows.forEach((r: QuarantineRecord) => {
        if (r.raw_row && typeof r.raw_row === "object") {
          Object.keys(r.raw_row).forEach((k) => sampleKeys.add(k));
        }
      });
      const dataHeaders = Array.from(sampleKeys);
      const csvHeaders = ["id", "run_id", "reason", "created_at", ...dataHeaders];

      const csvLines = [csvHeaders.join(",")];
      rows.forEach((r: QuarantineRecord) => {
        const rowData = (r.raw_row || {}) as Record<string, unknown>;
        const line = [
          r.id,
          r.run_id ?? "",
          `"${String(r.reason || "").replace(/"/g, '""')}"`,
          `"${r.created_at}"`,
          ...dataHeaders.map((h) => {
            const val = rowData[h];
            if (val === null || val === undefined) return "";
            return `"${String(val).replace(/"/g, '""')}"`;
          }),
        ];
        csvLines.push(line.join(","));
      });

      return new NextResponse(csvLines.join("\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="quarantine_pipeline_${pipelineId}_run_${runId || "latest"}.csv"`,
        },
      });
    }

    return NextResponse.json({
      pipelineId,
      totalQuarantined: rows.length,
      records: rows,
    });
  } catch (error: any) {
    console.error("[Quarantine API] Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
