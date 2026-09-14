import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const dashboard = await prisma.dashboard.findFirst({
    where: { shareToken: token, isPublic: true },
    include: { widgets: { orderBy: { createdAt: "asc" } } },
  });

  if (!dashboard) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Load data for each widget
  const widgetsWithData = await Promise.all(
    dashboard.widgets.map(async (w) => {
      const cfg = JSON.parse(w.config || "{}");
      const layer = cfg.layer || (cfg.dataSource ? cfg.dataSource.split("/")[0].toLowerCase() : null);
      const table = cfg.table || (cfg.dataSource ? cfg.dataSource.split("/").slice(1).join("/") : null);
      let rows: any[] = [];

      // TEXT widgets don't need data
      if (w.type === "TEXT") {
        return { id: w.id, type: w.type, title: w.title, cfg, rows: [] };
      }

      if (layer && table) {
        try {
          let query: string;
          const labelField = cfg.xField || "name";
          const agg = (cfg.aggregation || cfg.yField || "SUM").toUpperCase();
          const validAggs = ["SUM", "AVG", "MIN", "MAX", "COUNT"];
          const fn = validAggs.includes(agg) ? agg : "SUM";

          // Build WHERE clause if filter is set
          let whereClause = "";
          if (cfg.filterField && cfg.filterValue) {
            const isNum = !isNaN(Number(cfg.filterValue));
            const filterVal = isNum ? cfg.filterValue : `'${cfg.filterValue.replace(/'/g, "''")}'`;
            whereClause = ` WHERE "${cfg.filterField}" = ${filterVal}`;
          }

          if (w.type === "KPI") {
            const kpiField = cfg.kpiField || cfg.xField || cfg.field;
            if (kpiField === "COUNT(*)") {
              query = `SELECT COUNT(*) as "COUNT(*)" FROM "${layer}"."${table}"${whereClause}`;
            } else if (kpiField && fn) {
              query = `SELECT ${fn}("${kpiField}") as "${kpiField}" FROM "${layer}"."${table}"${whereClause}`;
            } else {
              query = `SELECT COUNT(*) as "count" FROM "${layer}"."${table}"${whereClause}`;
            }
          } else if (w.type === "TABLE") {
            query = `SELECT * FROM "${layer}"."${table}" LIMIT 500`;
          } else {
            // BAR, LINE, PIE, AREA charts
            const yFields: string[] = Array.isArray(cfg.yFields) && cfg.yFields.length > 0
              ? cfg.yFields
              : cfg.yField ? [cfg.yField] : [];

            const orderDir = w.type === "LINE" ? "ASC" : "DESC";

            if (fn === "COUNT") {
              const orderBy = w.type === "LINE"
                ? ` ORDER BY "${labelField}" ${orderDir}`
                : ` ORDER BY value ${orderDir}`;
              query = `SELECT "${labelField}" as name, COUNT(*) as value FROM "${layer}"."${table}"${whereClause} GROUP BY "${labelField}"${orderBy}`;
            } else if (yFields.length > 1) {
              const metricSelects = yFields.map((f: string) => `${fn}("${f}") as "${f}"`).join(", ");
              query = `SELECT "${labelField}" as name, ${metricSelects} FROM "${layer}"."${table}"${whereClause} GROUP BY "${labelField}" ORDER BY "${labelField}" ASC`;
            } else {
              const valueField = yFields[0] || labelField;
              const orderBy = w.type === "LINE"
                ? ` ORDER BY "${labelField}" ${orderDir}`
                : ` ORDER BY value ${orderDir}`;
              query = `SELECT "${labelField}" as name, ${fn}("${valueField}") as value FROM "${layer}"."${table}"${whereClause} GROUP BY "${labelField}"${orderBy}`;
            }
          }
          rows = await prisma.$queryRawUnsafe(query);
          // Convert BigInt
          rows = JSON.parse(JSON.stringify(rows, (_, v) => typeof v === "bigint" ? Number(v) : v));
        } catch {}
      }
      return { id: w.id, type: w.type, title: w.title, cfg, rows };
    })
  );

  return NextResponse.json({ name: dashboard.name, widgets: widgetsWithData });
}
