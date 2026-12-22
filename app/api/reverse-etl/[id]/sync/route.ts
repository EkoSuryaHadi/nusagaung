import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadTable } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { validateLayer, validateIdentifier } from "@/lib/queryGuard";
import { assertSafeOutboundUrl, SsrfBlockedError } from "@/lib/ssrf-guard";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const destId = parseInt(id, 10);
  if (isNaN(destId)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

  const destination = await prisma.reverseEtlDestination.findFirst({
    where: {
      id: destId,
      ...(session.tenantId ? { tenantId: session.tenantId } : {}),
    },
  });

  if (!destination) {
    return NextResponse.json({ error: "Destination not found" }, { status: 404 });
  }

  if (!(await canReadTable(destination.sourceLayer, destination.sourceTable, session.tenantId))) {
    return NextResponse.json({ error: "Tabel sumber tidak ditemukan" }, { status: 404 });
  }

  const startTime = Date.now();
  let syncStatus = "SUCCESS";
  let httpCode = 200;
  let responseText = "";
  let errorMessage: string | null = null;
  let rowCount = 0;

  let ssrfBlocked = false;

  try {
    // 0. SSRF Protection: validate outbound target URL before querying or fetching
    await assertSafeOutboundUrl(destination.targetUrl);

    // 1. Query source table from PostgreSQL Lakehouse (validated identifiers)
    const safeLayer = validateLayer(destination.sourceLayer);
    const safeTable = validateIdentifier(destination.sourceTable, "sourceTable");
    const schemaName = `"${safeLayer}"`;
    const tableName = `"${safeTable}"`;

    let rawRows: Record<string, unknown>[] = [];
    try {
      rawRows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT * FROM ${schemaName}.${tableName} LIMIT 5000`
      );
    } catch (queryErr: any) {
      throw new Error(`Gagal membaca tabel Lakehouse ${destination.sourceLayer}.${destination.sourceTable}: ${queryErr.message}`);
    }

    rowCount = rawRows.length;

    // 2. Parse column mapping if defined
    let mappingObj: Record<string, string> = {};
    if (destination.mapping) {
      try {
        mappingObj = JSON.parse(destination.mapping);
      } catch {
        mappingObj = {};
      }
    }

    // 3. Transform rows (handling BigInt, Dates, & Column Mapping)
    const transformedRows = rawRows.map((row) => {
      const transformed: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(row)) {
        const outKey = mappingObj[key] || key;
        if (typeof val === "bigint") {
          transformed[outKey] = Number(val);
        } else if (val instanceof Date) {
          transformed[outKey] = val.toISOString();
        } else {
          transformed[outKey] = val;
        }
      }
      return transformed;
    });

    // 4. Prepare Headers
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "GaungNusa-ReverseETL/1.0",
    };

    if (destination.headers) {
      try {
        const customHeaders = JSON.parse(destination.headers);
        Object.assign(headers, customHeaders);
      } catch {
        // Ignore JSON parse err
      }
    }

    // 5. Send payload to target URL
    const payload = {
      syncId: `sync_${Date.now()}`,
      destinationId: destination.id,
      destinationName: destination.name,
      type: destination.type,
      sourceLayer: destination.sourceLayer,
      sourceTable: destination.sourceTable,
      totalRows: rowCount,
      syncedAt: new Date().toISOString(),
      data: transformedRows,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {
      const resp = await fetch(destination.targetUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        redirect: "error",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      httpCode = resp.status;
      const resBody = await resp.text();
      responseText = resBody.slice(0, 1000);

      if (!resp.ok) {
        syncStatus = "FAILED";
        errorMessage = `Target endpoint merespons HTTP ${resp.status}: ${resBody.slice(0, 200)}`;
      }
    } catch (fetchErr: any) {
      clearTimeout(timeoutId);
      syncStatus = "FAILED";
      httpCode = 502;
      errorMessage = fetchErr.message || "Gagal menghubungi target URL";
      responseText = errorMessage || "";
    }
  } catch (err: any) {
    syncStatus = "FAILED";
    if (err instanceof SsrfBlockedError) {
      ssrfBlocked = true;
      httpCode = 400;
    } else {
      httpCode = 500;
    }
    errorMessage = err.message;
    responseText = err.message || "";
  }

  const durationMs = Date.now() - startTime;

  // 6. Record log
  const log = await prisma.reverseEtlLog.create({
    data: {
      destinationId: destination.id,
      status: syncStatus,
      rowsPushed: syncStatus === "SUCCESS" ? rowCount : 0,
      durationMs,
      httpCode,
      responseBody: responseText,
      errorMessage,
      triggeredBy: "MANUAL",
    },
  });

  // 7. Update destination metadata
  await prisma.reverseEtlDestination.update({
    where: { id: destination.id },
    data: {
      lastSyncAt: new Date(),
      lastSyncStatus: syncStatus,
      lastSyncRows: syncStatus === "SUCCESS" ? rowCount : 0,
      errorMessage,
    },
  });

  // 8. Record audit log
  await prisma.auditLog.create({
    data: {
      userId: session.userId,
      tenantId: session.tenantId || null,
      action: "REVERSE_ETL_SYNC",
      resource: `ReverseEtlDestination:${destination.id}`,
      details: JSON.stringify({
        destination: destination.name,
        type: destination.type,
        status: syncStatus,
        rowsPushed: syncStatus === "SUCCESS" ? rowCount : 0,
        durationMs,
        httpCode,
      }),
    },
  });

  return NextResponse.json(
    {
      success: syncStatus === "SUCCESS",
      status: syncStatus,
      rowsPushed: syncStatus === "SUCCESS" ? rowCount : 0,
      durationMs,
      httpCode,
      errorMessage,
      logId: log.id,
    },
    { status: ssrfBlocked ? 400 : 200 }
  );
}
