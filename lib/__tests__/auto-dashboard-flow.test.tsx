import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  router: { push: vi.fn() },
  authFetch: vi.fn(),
  getSession: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => h.router }));
vi.mock("@/lib/auth-client", () => ({ authFetch: h.authFetch }));
vi.mock("@/lib/auth", () => ({ getSession: h.getSession }));
vi.mock("@/lib/prisma", () => ({
  prisma: { lakehouseTable: { findFirst: h.findFirst }, dashboard: { create: h.create } },
}));
vi.mock("@/lib/ai-data-profile", () => ({ buildLiveVisualProfile: vi.fn(async () => undefined) }));

import SuccessScreen from "@/app/(app)/sources/new/_components/SuccessScreen";
import type { ImportedSource } from "@/app/(app)/sources/new/_components/types";
import { POST } from "@/app/api/dashboards/auto/route";
import { formatTableCell, visibleTableColumns } from "@/components/dashboard/widgets/TableWidget";
import { buildHeuristicDashboard } from "@/lib/ai-dashboard-generator";
import { describeReasons, toCleaningSummary } from "@/lib/cleaning-summary";
import { detectTableDomain } from "@/lib/data-quality";

const SALES = [
  { name: "Tanggal", type: "timestamp" },
  { name: "Customer", type: "text" },
  { name: "Kota", type: "text" },
  { name: "Unit", type: "double precision" },
  { name: "Harga_Barang", type: "double precision" },
];

beforeEach(() => vi.clearAllMocks());

describe("telling sales data from sensor data", () => {
  it("does not take a sales file with a Unit column for telemetry", () => {
    expect(detectTableDomain(SALES).domain).toBe("TRANSACTION");
    expect(detectTableDomain(SALES.filter((c) => !/Customer|Harga/.test(c.name))).domain).not.toBe("IOT_TELEMETRY");
  });

  it("still recognises machines, also when the table carries a cost column", () => {
    const machine = [
      { name: "unit", type: "text" },
      { name: "timestamp", type: "timestamp" },
      { name: "temperature", type: "double precision" },
    ];
    expect(detectTableDomain(machine).domain).toBe("IOT_TELEMETRY");
    expect(detectTableDomain([...machine, { name: "price", type: "double precision" }]).domain).toBe("IOT_TELEMETRY");
  });

  it("averages an item price, sums a price that is the only amount", () => {
    const kpis = (cols: typeof SALES) =>
      buildHeuristicDashboard("silver/x", "Penjualan", cols, "")
        .widgets.filter((w) => w.type === "KPI")
        .map((w) => w.title);
    expect(kpis(SALES)).toEqual(expect.arrayContaining(["Total Unit", "Rata-rata Harga Barang"]));
    expect(kpis(SALES.filter((c) => c.name !== "Unit"))).toContain("Total Harga Barang");
  });
});

describe("cleaning summary", () => {
  it("merges the same problem across columns, largest first", () => {
    expect(
      describeReasons({ "TYPE_CORRUPTION:Harga": 1, "DUPLICATE_KEY:Id": 8, "TYPE_CORRUPTION:Unit": 2, LAIN: 1 })
    ).toEqual(["8 data ganda", "3 isi bukan angka (Harga, Unit)", "1 perlu diperiksa"]);
  });

  it("is absent when cleaning did not run", () => {
    expect(toCleaningSummary(null)).toBeUndefined();
    expect(toCleaningSummary({ promoted: false, targetTable: "x" })).toBeUndefined();
  });
});

describe("table widget display", () => {
  it("shows readable dates and leaves other text alone", () => {
    expect(formatTableCell("2025-01-01T00:00:00.000Z")).toBe("1 Jan 2025");
    expect(formatTableCell("2025-01-01T07:19:00.000Z")).toBe("1 Jan 2025 07:19:00");
    expect(formatTableCell("Bandung")).toBe("Bandung");
  });

  it("hides bookkeeping columns unless nothing else is left", () => {
    expect(visibleTableColumns({ Kota: "A", _source_id: 1, _ingested_at: "x" })).toEqual(["Kota"]);
    expect(visibleTableColumns({ _source_id: 1 })).toEqual(["_source_id"]);
    expect(visibleTableColumns(undefined)).toEqual([]);
  });
});

describe("POST /api/dashboards/auto", () => {
  const call = (body: unknown) =>
    POST(new Request("http://localhost/api/dashboards/auto", { method: "POST", body: JSON.stringify(body) }) as never);

  it("requires a login", async () => {
    h.getSession.mockResolvedValue(null);
    expect((await call({ dataSource: "silver/x" })).status).toBe(401);
  });

  it("only finds tables of the caller's own tenant", async () => {
    h.getSession.mockResolvedValue({ userId: 1, tenantId: 7 });
    h.findFirst.mockResolvedValue(null);
    expect((await call({ dataSource: "silver/x" })).status).toBe(404);
    expect(h.findFirst.mock.calls[0][0].where.OR).toEqual([{ tenantId: 7 }, { tenantId: null }]);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("saves a dashboard with automatic time grouping under the caller", async () => {
    h.getSession.mockResolvedValue({ userId: 1, tenantId: 7 });
    h.findFirst.mockResolvedValue({ displayName: "x", schema: JSON.stringify(SALES) });
    h.create.mockResolvedValue({ id: 5, name: "Dashboard Penjualan" });
    const res = await call({ dataSource: "silver/x", name: "Penjualan" });
    expect(await res.json()).toEqual({ id: 5, name: "Dashboard Penjualan" });
    const { data } = h.create.mock.calls[0][0];
    expect(data).toMatchObject({ userId: 1, tenantId: 7, name: "Dashboard Penjualan" });
    const grouped = data.widgets.create.map((w: { config: string }) => JSON.parse(w.config)).filter((c: any) => c.dateGranularity);
    expect(grouped.length).toBeGreaterThan(0);
    expect(grouped.every((c: any) => c.dateGranularity === "auto")).toBe(true);
  });
});

describe("SuccessScreen", () => {
  const success: ImportedSource = {
    id: 1, name: "Penjualan", rows: 610, columns: 6, bronzeTable: "penjualan", cleaningRequested: true,
    cleaning: {
      table: "penjualan_silver", totalRows: 610, cleanRows: 600, separatedRows: 10,
      reasons: ["8 data ganda"], dateColumns: ["Tanggal"], numberColumns: ["Unit"],
    },
  };
  const click = () => fireEvent.click(screen.getByRole("button", { name: /Buat Dashboard Otomatis/ }));
  const sent = () => JSON.parse(h.authFetch.mock.calls[0][1].body).dataSource;

  it("creates the dashboard from the cleaned data and opens it", async () => {
    h.authFetch.mockResolvedValue({ ok: true, json: async () => ({ id: 5 }) });
    render(<SuccessScreen success={success} onReset={() => {}} />);
    expect(screen.getByText(/8 data ganda/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Lihat barisnya" }).getAttribute("href")).toBe("/lakehouse?karantina=penjualan");
    click();
    await waitFor(() => expect(h.router.push).toHaveBeenCalledWith("/dashboards/5"));
    expect(sent()).toBe("silver/penjualan_silver");
  });

  it("falls back to the original data and says so when cleaning failed", async () => {
    h.authFetch.mockResolvedValue({ ok: false, json: async () => ({ error: "Gagal" }) });
    render(<SuccessScreen success={{ ...success, cleaning: undefined }} onReset={() => {}} />);
    expect(screen.getByText(/Pembersihan otomatis gagal/)).toBeTruthy();
    click();
    expect((await screen.findByRole("alert")).textContent).toContain("Gagal");
    expect(sent()).toBe("bronze/penjualan");
    expect(h.router.push).not.toHaveBeenCalled();
  });
});
