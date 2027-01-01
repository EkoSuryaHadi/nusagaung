import { describe, expect, it } from "vitest";
import { computeUploadQualityProfile } from "@/lib/upload-quality-profile";

describe("computeUploadQualityProfile", () => {
  it("scores clean tabular data as 100 (Baik) with no issues", () => {
    const profile = computeUploadQualityProfile(
      ["Tanggal", "Produk", "Pendapatan"],
      [
        { Tanggal: "2026-01-01", Produk: "Solar", Pendapatan: "150000" },
        { Tanggal: "2026-01-02", Produk: "Pertamax", Pendapatan: "220000" },
        { Tanggal: "2026-01-03", Produk: "Dexlite", Pendapatan: "180000" },
      ]
    );

    expect(profile.score).toBe(100);
    expect(profile.grade).toBe("Baik");
    expect(profile.duplicateRows).toBe(0);
    expect(profile.emptyCellCount).toBe(0);
    expect(profile.issues).toEqual([]);
    expect(profile.columns.find((c) => c.name === "Tanggal")?.inferredType).toBe("date");
    expect(profile.columns.find((c) => c.name === "Pendapatan")?.inferredType).toBe("numeric");
    expect(profile.columns.find((c) => c.name === "Produk")?.inferredType).toBe("text");
  });

  it("detects duplicates, empty cells, empty columns, and mixed numeric formats", () => {
    const profile = computeUploadQualityProfile(
      ["Kode", "Harga", "Catatan"],
      [
        { Kode: "A1", Harga: "Rp 10.000", Catatan: "" },
        { Kode: "A1", Harga: "Rp 10.000", Catatan: "" }, // duplicate
        { Kode: "A2", Harga: "25000", Catatan: "-" },
        { Kode: "A3", Harga: "30000", Catatan: "null" },
        { Kode: "A4", Harga: "gratis", Catatan: "" }, // mixed type in numeric col
      ]
    );

    expect(profile.duplicateRows).toBe(1);
    expect(profile.score).toBeLessThan(85);
    expect(profile.columns.find((c) => c.name === "Catatan")?.inferredType).toBe("empty");
    expect(profile.columns.find((c) => c.name === "Harga")?.inferredType).toBe("numeric");
    expect(profile.columns.find((c) => c.name === "Harga")?.mixedTypeCount).toBe(1);
    expect(profile.issues.some((i) => i.includes("duplikat"))).toBe(true);
    expect(profile.issues.some((i) => i.includes("kosong"))).toBe(true);
    expect(profile.issues.some((i) => i.includes("format campuran"))).toBe(true);
  });

  it("handles empty datasets safely", () => {
    const profile = computeUploadQualityProfile([], []);
    expect(profile.score).toBe(100);
    expect(profile.sampledRows).toBe(0);
    expect(profile.issues).toEqual([]);
  });
});
