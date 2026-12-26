// @vitest-environment node
import { describe, expect, it } from "vitest";
import { computeQualityReportFromRows } from "@/lib/data-quality";
import { normalizeTextColumns } from "@/lib/column-normalizer";
import { splitCleanAndDirtyRows } from "@/lib/silver-promoter";

const text = (...names: string[]) => names.map((name) => ({ name, type: "text" }));
const convert = (name: string, values: (string | null)[]) => {
  const out = normalizeTextColumns(text(name), values.map((v) => ({ [name]: v })));
  return { kind: out.kinds[name], values: out.rows.map((r) => r[name]) };
};

describe("normalizeTextColumns", () => {
  it.each([
    ["day-first", ["13/01/2025", "02/03/2025"], ["2025-01-13 00:00:00", "2025-03-02 00:00:00"]],
    ["month-first when only that fits", ["01/13/2025", "02/03/2025"], ["2025-01-13 00:00:00", "2025-02-03 00:00:00"]],
    ["year-first with time", ["2025-02-12 07:19:00", "2025-02-12T07:19"], ["2025-02-12 07:19:00", "2025-02-12 07:19:00"]],
    ["Indonesian month names", ["17 Agustus 2025", "1 Des 2025"], ["2025-08-17 00:00:00", "2025-12-01 00:00:00"]],
    ["two-digit years", ["31-12-25"], ["2025-12-31 00:00:00"]],
  ])("reads dates: %s", (_label, input, expected) => {
    expect(convert("Kolom", input)).toEqual({ kind: "date", values: expected });
  });

  it.each([
    ["plain", "Jumlah", ["10", "2.5"], [10, 2.5]],
    ["rupiah", "Biaya", ["Rp 1.500.000", "Rp750.000", "-"], [1500000, 750000, null]],
    ["dotted thousands in a money column", "Harga", ["25.000", "750"], [25000, 750]],
    ["three decimals elsewhere", "Suhu", ["23.125", "24.500"], [23.125, 24.5]],
    ["decimal comma", "Berat", ["12,5", "1.200,75"], [12.5, 1200.75]],
    ["English thousands", "Nilai", ["1,500.50", "2,000"], [1500.5, 2000]],
  ])("reads numbers: %s", (_label, name, input, expected) => {
    expect(convert(name, input)).toEqual({ kind: "number", values: expected });
  });

  it.each([
    ["ambiguous comma", "Nilai", ["1,500", "2,250"]],
    ["leading zeros", "Kolom", ["00123", "00456"]],
    ["identifiers", "order_id", ["1001", "1002"]],
    ["mixed text", "Blok", ["12", "12A"]],
    ["impossible dates", "Kolom", ["31/02/2025"]],
  ])("leaves text alone: %s", (_label, name, input) => {
    expect(convert(name, input)).toEqual({ kind: undefined, values: input });
  });
});

describe("automatic cleaning of business files", () => {
  const columns = text("Tanggal", "Customer", "Harga Barang", "Unit", "Phone", "Discount");
  const row = (i: number, extra = {}) => ({
    Tanggal: `${String((i % 28) + 1).padStart(2, "0")}/03/2025`, Customer: `Budi ${i}`,
    "Harga Barang": "Rp 1.500.000", Unit: "2", Phone: "0812-111", Discount: "-", ...extra,
  });

  it("keeps every valid row and stores real types", () => {
    const rows = Array.from({ length: 40 }, (_, i) => row(i));
    const split = splitCleanAndDirtyRows(columns, rows);
    expect(split.reasonCounts).toEqual({});
    expect(split.cleanRows[14]).toEqual({
      Tanggal: "2025-03-15 00:00:00", Customer: "Budi 14", "Harga Barang": 1500000, Unit: 2, Phone: "0812-111", Discount: "-",
    });
    expect(computeQualityReportFromRows(columns, rows).dirtyRowsEstimate).toBe(0);
  });

  it("still separates real problems and keeps the original values", () => {
    const rows = [row(0), row(1), row(1), row(2, { Tanggal: "besok" }), row(3, { "Harga Barang": "ERROR" }), row(4, { Tanggal: "" })];
    const split = splitCleanAndDirtyRows(columns, rows);
    expect(split.reasonCounts).toEqual({ DUPLICATE_KEY: 1, "INVALID_TIMESTAMP:Tanggal": 1, "TYPE_CORRUPTION:Harga Barang": 1 });
    expect(split.quarantinedRows[0].row).toBe(rows[2]);
    expect(split.cleanRows).toHaveLength(3);
  });

  it("accepts birth dates and future due dates", () => {
    const split = splitCleanAndDirtyRows(text("Nama", "Tanggal"), [
      { Nama: "A", Tanggal: "17/08/1985" },
      { Nama: "B", Tanggal: "31/12/2030" },
    ]);
    expect(split.cleanRows).toHaveLength(2);
  });
});
