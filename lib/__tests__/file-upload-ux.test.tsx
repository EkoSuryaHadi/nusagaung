import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as XLSX from "xlsx";

const h = vi.hoisted(() => ({
  router: { push: vi.fn() },
  authFetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => h.router }));
vi.mock("@/lib/auth-client", () => ({ authFetch: h.authFetch }));

import FileUploadForm from "@/app/(app)/sources/new/_components/FileUploadForm";
import { useFileUpload } from "@/app/(app)/sources/new/_components/useFileUpload";
import type { ImportedSource } from "@/app/(app)/sources/new/_components/types";

function Harness({ onImported }: { onImported: (src: ImportedSource) => void }) {
  const state = useFileUpload(onImported);
  return <FileUploadForm state={state} />;
}

function makeExcelFile(sheets: Record<string, unknown[][]>, name = "laporan.xlsx"): File {
  const wb = XLSX.utils.book_new();
  for (const [sheetName, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }
  const bytes = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  const file = new File([bytes], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  Object.defineProperty(file, "arrayBuffer", {
    value: async () => bytes,
  });
  return file;
}

const UPLOAD_OK = {
  id: 42,
  name: "laporan",
  status: "SYNCED",
  rowsCount: 120,
  columnsCount: 4,
  bronzeTable: "raw_laporan",
  silverPromotion: {
    promoted: true,
    targetTable: "silver_laporan",
    totalRows: 120,
    cleanRowsCount: 118,
    quarantinedRowsCount: 2,
    reasonCounts: { "DUPLICATE_KEY:id": 2 },
    dateColumns: ["Tanggal"],
    numberColumns: ["Total"],
  },
};

const ANALYSIS_OK = {
  dataSource: "gold/viz_laporan",
  prepared: true,
  columnsBefore: 4,
  columnsUsed: 3,
  metrics: [],
  results: [],
  changes: [],
  usedAi: false,
};

beforeEach(() => vi.clearAllMocks());

describe("FileUploadForm — friendly labels, 1-click dashboard, and Excel sheet picker", () => {
  it("uses plain Indonesian button labels without technical 'Ingest' jargon", () => {
    render(<Harness onImported={() => {}} />);
    expect(screen.queryByText(/Ingest/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Unggah & Bersihkan/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Unggah & Buat Dashboard/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: /Unggah Data/ })).toBeTruthy();
  });

  it("previews multi-sheet Excel files, lets the user pick a sheet, and submits sheetName in 1-click dashboard mode", async () => {
    const excel = makeExcelFile({
      Ringkasan: [
        ["Bulan", "Omzet"],
        ["Jan", 100],
      ],
      DetailTransaksi: [
        ["Tanggal", "Produk", "Qty"],
        ["2025-01-01", "Kopi", 5],
        ["2025-01-02", "Teh", 3],
      ],
    });

    h.authFetch
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => UPLOAD_OK })
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => ANALYSIS_OK })
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => ({ id: 99, name: "Dashboard laporan" }) });

    const onImported = vi.fn();
    render(<Harness onImported={onImported} />);

    const input = screen.getByLabelText("Pilih file data");
    fireEvent.change(input, { target: { files: [excel] } });

    // Multi-sheet selector and first-sheet preview appear automatically
    const select = (await screen.findByLabelText("Pilih Sheet")) as HTMLSelectElement;
    expect(select.value).toBe("Ringkasan");
    expect(screen.getByText("Omzet")).toBeTruthy();

    // Switch to the second sheet and verify preview updates
    fireEvent.change(select, { target: { value: "DetailTransaksi" } });
    expect(await screen.findByText("Kopi")).toBeTruthy();
    expect(screen.getByText("2 baris, 3 kolom")).toBeTruthy();

    // One-click Upload & Build Dashboard
    fireEvent.click(screen.getByRole("button", { name: /Unggah & Buat Dashboard/ }));

    await waitFor(() => expect(h.router.push).toHaveBeenCalledWith("/dashboards/99"));
    expect(h.authFetch).toHaveBeenCalledTimes(3);

    const uploadForm = h.authFetch.mock.calls[0][1].body as FormData;
    expect(uploadForm.get("sheetName")).toBe("DetailTransaksi");
    expect(uploadForm.get("autoPromoteToSilver")).toBe("true");

    expect(h.authFetch.mock.calls[1][0]).toBe("/api/lakehouse/analyze");
    expect(JSON.parse(h.authFetch.mock.calls[1][1].body)).toEqual({ table: "silver_laporan", name: "laporan" });

    expect(h.authFetch.mock.calls[2][0]).toBe("/api/dashboards/auto");
    expect(JSON.parse(h.authFetch.mock.calls[2][1].body)).toEqual({
      dataSource: "gold/viz_laporan",
      name: "laporan",
    });
    expect(onImported).not.toHaveBeenCalled();
  });

  it("still builds the dashboard from the cleaned data when the analysis fails", async () => {
    const csv = new File(["Tanggal,Total\n2025-01-01,100"], "penjualan.csv", { type: "text/csv" });
    h.authFetch
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => UPLOAD_OK })
      .mockResolvedValueOnce({ status: 500, ok: false, json: async () => ({ error: "Gagal" }) })
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => ({ id: 7 }) });
    render(<Harness onImported={() => {}} />);

    fireEvent.change(screen.getByLabelText("Pilih file data"), { target: { files: [csv] } });
    fireEvent.click(screen.getByRole("button", { name: /Unggah & Buat Dashboard/ }));

    await waitFor(() => expect(h.router.push).toHaveBeenCalledWith("/dashboards/7"));
    expect(JSON.parse(h.authFetch.mock.calls[2][1].body).dataSource).toBe("silver/silver_laporan");
  });

  it("does not analyse data the user chose not to clean", async () => {
    const csv = new File(["Tanggal,Total\n2025-01-01,100"], "penjualan.csv", { type: "text/csv" });
    h.authFetch.mockResolvedValueOnce({ status: 200, ok: true, json: async () => ({ ...UPLOAD_OK, silverPromotion: null }) });
    const onImported = vi.fn();
    render(<Harness onImported={onImported} />);

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Pilih file data"), { target: { files: [csv] } });
    fireEvent.click(screen.getByRole("button", { name: /Unggah Data/ }));

    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(h.authFetch).toHaveBeenCalledTimes(1);
  });

  it("falls back safely to SuccessScreen when auto-dashboard fails after upload", async () => {
    const csv = new File(["Tanggal,Total\n2025-01-01,100"], "penjualan.csv", { type: "text/csv" });
    h.authFetch
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => UPLOAD_OK })
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => ANALYSIS_OK })
      .mockResolvedValueOnce({ status: 500, ok: false, json: async () => ({ error: "Timeout" }) });

    const onImported = vi.fn();
    render(<Harness onImported={onImported} />);

    fireEvent.change(screen.getByLabelText("Pilih file data"), { target: { files: [csv] } });
    fireEvent.click(screen.getByRole("button", { name: /Unggah & Buat Dashboard/ }));

    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
    expect(onImported.mock.calls[0][0]).toMatchObject({
      id: 42,
      name: "laporan",
      bronzeTable: "raw_laporan",
    });
    expect(h.router.push).not.toHaveBeenCalled();
  });
});
