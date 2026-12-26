import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readScope, redactSource } from "@/lib/read-scope";
import { SCHEDULE_TIMEZONE } from "@/lib/schedule";
import fs from "fs";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { parse } from "csv-parse/sync";
import * as XLSX from "xlsx";
import { applyRoleMasking } from "@/lib/masking";

/** Sync settings without connection details, safe for everyone who can see the source. */
async function describeSchedule(source: { id: number; type: string; config: string }) {
  if (source.type !== "DATABASE" && source.type !== "GOOGLE_SHEETS") return null;
  let cfg: Record<string, any> = {};
  try {
    cfg = JSON.parse(source.config || "{}");
  } catch {
    // An unreadable config has no schedule.
  }
  const state = await prisma.scheduleState.findUnique({ where: { kind_refId: { kind: "SOURCE", refId: source.id } } });
  return {
    cron: cfg.syncCron || "",
    timezone: SCHEDULE_TIMEZONE,
    syncMode: cfg.syncMode || "full",
    cursorColumn: cfg.cursorColumn || "",
    primaryKey: cfg.primaryKey || [],
    columns: cfg.sourceColumns || [],
    autoPromoteToSilver: Boolean(cfg.autoPromoteToSilver),
    nextRunAt: state?.nextRunAt ?? null,
    lastStatus: state?.lastStatus ?? null,
    lastError: state?.lastError ?? null,
  };
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const source = await prisma.dataSource.findFirst({
    where: { id: parseInt(id), ...readScope(session) },
    include: { pipelines: { where: readScope(session), include: { steps: true } } },
  });

  if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Try to get CSV preview (stream first 100 lines only for large files)
  let preview: { columns: string[]; rows: Record<string, any>[] } | null = null;
  if (source.filePath) {
    try {
      const filePath = path.join(process.cwd(), "uploads", source.filePath);
      if (fs.existsSync(filePath)) {
        // Read just the header + first 100 data lines to avoid memory issues with large files
        const readStream = fs.createReadStream(filePath, { encoding: "utf-8", highWaterMark: 64 * 1024 });
        let header = "";
        let previewLines: string[] = [];
        let lineCount = 0;
        let remaining = "";

        await new Promise<void>((resolve, reject) => {
          readStream.on("data", (chunk) => {
            const text = typeof chunk === "string" ? chunk : (chunk as Buffer).toString("utf-8");
            remaining += text;
            const lines = remaining.split("\n");
            remaining = lines.pop() || "";

            for (const line of lines) {
              if (lineCount === 0) {
                header = line;
              } else if (lineCount <= 100) {
                previewLines.push(line);
              } else {
                readStream.destroy();
                break;
              }
              lineCount++;
            }
          });
          readStream.on("close", resolve);
          readStream.on("error", reject);
        });

        if (header) {
          const csvText = [header, ...previewLines].join("\n");
          const records = parse(csvText, {
            columns: true,
            skip_empty_lines: true,
            relax_column_count: true,
            relax_quotes: true,
          }) as Record<string, any>[];
          const columns = records.length > 0 ? Object.keys(records[0]) : [];
          preview = { columns, rows: applyRoleMasking(records, session.role).rows };
        }
      }
    } catch (e) { /* ignore parse errors */ }
  }

  return NextResponse.json({
    ...redactSource(source, session.userId),
    isOwner: source.userId === session.userId,
    preview,
    schedule: await describeSchedule(source),
  });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const source = await prisma.dataSource.findFirst({
    where: { 
      id: parseInt(id), 
      userId: session.userId,
      ...(session.tenantId ? { tenantId: session.tenantId } : {}), 
    },
  });

  // Fallback: if not found with tenantId, try without (legacy sources with NULL tenantId)
  if (!source && session.tenantId) {
    const legacySource = await prisma.dataSource.findFirst({
      where: { id: parseInt(id), userId: session.userId, tenantId: null },
    });
    if (legacySource) {
      // Auto-fix: assign tenantId
      await prisma.dataSource.update({ where: { id: legacySource.id }, data: { tenantId: session.tenantId! } });
      // Delete file
      if (legacySource.filePath) {
        try {
          const fp = path.join(process.cwd(), "uploads", legacySource.filePath);
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch (e) {}
      }
      await prisma.dataSource.delete({ where: { id: legacySource.id } });
      return NextResponse.json({ success: true });
    }
  }

  if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Delete file
  if (source.filePath) {
    try {
      const filePath = path.join(process.cwd(), "uploads", source.filePath);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (e) {}
  }

  await prisma.dataSource.delete({ where: { id: source.id } });
  return NextResponse.json({ success: true });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const sourceId = parseInt(id);

  let source = await prisma.dataSource.findFirst({
    where: {
      id: sourceId,
      userId: session.userId,
      ...(session.tenantId ? { tenantId: session.tenantId } : {}),
    },
  });

  if (!source && session.tenantId) {
    source = await prisma.dataSource.findFirst({
      where: { id: sourceId, userId: session.userId, tenantId: null },
    });
  }

  if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const contentType = req.headers.get("content-type") || "";

  let name = source.name;
  let status = source.status;
  let fileToUpload: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const nameInput = formData.get("name") as string | null;
    const statusInput = formData.get("status") as string | null;
    if (nameInput) name = nameInput;
    if (statusInput) status = statusInput;
    fileToUpload = formData.get("file") as File | null;
  } else {
    try {
      const body = await req.json();
      if (body.name) name = body.name;
      if (body.status) status = body.status;
    } catch (e) {
      // json parse fallback
    }
  }

  const updateData: any = {
    name,
    status,
    ...(session.tenantId && !source.tenantId ? { tenantId: session.tenantId } : {}),
  };

  if (fileToUpload && fileToUpload.size > 0) {
    const ext = fileToUpload.name.split(".").pop()?.toLowerCase();
    if (!ext || !["csv", "xlsx", "xls"].includes(ext)) {
      return NextResponse.json({ error: "Only CSV and Excel (.xlsx, .xls) files are accepted" }, { status: 400 });
    }

    const fileType = ext === "csv" ? "CSV" : "EXCEL";
    const uploadDir = path.join(process.cwd(), "uploads");
    await mkdir(uploadDir, { recursive: true });

    const newFileName = `${Date.now()}_${fileToUpload.name}`;
    const newFilePath = path.join(uploadDir, newFileName);

    const buffer = Buffer.from(await fileToUpload.arrayBuffer());
    await writeFile(newFilePath, buffer);

    // Delete old file if present
    if (source.filePath) {
      try {
        const oldFp = path.join(uploadDir, source.filePath);
        if (fs.existsSync(oldFp)) fs.unlinkSync(oldFp);
      } catch (e) {}
    }

    let rowsCount = 0;
    let columnsCount = 0;
    try {
      if (fileType === "EXCEL") {
        const workbook = XLSX.read(buffer, { type: "buffer" });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(firstSheet, { header: 1 }) as any[][];
        rowsCount = Math.max(0, data.length - 1);
        columnsCount = data.length > 0 ? (data[0] as any[]).length : 0;
      } else {
        const content = buffer.toString("utf-8");
        const records = parse(content, {
          columns: true,
          skip_empty_lines: true,
          relax_column_count: true,
          relax_quotes: true,
        });
        const typed = records as any[];
        rowsCount = typed.length;
        columnsCount = typed.length > 0 ? Object.keys(typed[0]).length : 0;
      }
    } catch (e) {
      // ignore parse errors
    }

    updateData.type = fileType;
    updateData.fileName = fileToUpload.name;
    updateData.fileSize = buffer.length;
    updateData.filePath = newFileName;
    updateData.rowsCount = rowsCount;
    updateData.columnsCount = columnsCount;
    updateData.lastSyncAt = new Date();
    updateData.config = JSON.stringify({ originalName: fileToUpload.name });
  }

  const updatedSource = await prisma.dataSource.update({
    where: { id: source.id },
    data: updateData,
  });

  return NextResponse.json(updatedSource);
}

