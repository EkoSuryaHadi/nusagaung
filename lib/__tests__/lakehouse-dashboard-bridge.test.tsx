import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  router: { push: vi.fn() },
  authFetch: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => h.router,
  useParams: () => ({ layer: "silver", table: "penjualan_bersih" }),
}));
vi.mock("@/lib/auth-client", () => ({ authFetch: h.authFetch }));
vi.mock("@/components/CanMutate", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { resolveInitialTableKey } from "@/app/(app)/dashboards/new/_components/constants";
import TableDetailPage from "@/app/(app)/lakehouse/[layer]/[table]/page";

beforeEach(() => vi.clearAllMocks());

describe("resolveInitialTableKey", () => {
  it("parses ?dataSource=layer/table and ?layer=...&table=... case-insensitively", () => {
    expect(resolveInitialTableKey("?dataSource=SILVER%2Fpenjualan_bersih")).toBe("silver/penjualan_bersih");
    expect(resolveInitialTableKey("?layer=GOLD&table=ringkasan_bbm")).toBe("gold/ringkasan_bbm");
    expect(resolveInitialTableKey("?dataSource=bronze/raw_fuel")).toBe("bronze/raw_fuel");
  });

  it("ignores pre-selection when editing an existing dashboard or when layer is invalid", () => {
    expect(resolveInitialTableKey("?edit=12&dataSource=silver/penjualan")).toBe("");
    expect(resolveInitialTableKey("?dataSource=public/users")).toBe("");
    expect(resolveInitialTableKey("")).toBe("");
  });
});

describe("Lakehouse TableDetailPage -> Dashboard bridge", () => {
  it("links 'Buka di Builder' with ?dataSource and creates a dashboard in 1 click via /api/dashboards/auto", async () => {
    h.authFetch.mockImplementation(async (url: string) => {
      if (url === "/api/auth/session") {
        return { ok: true, json: async () => ({ session: { userId: 1, role: "ADMIN" } }) };
      }
      if (url === "/api/lakehouse/silver/penjualan_bersih") {
        return {
          ok: true,
          json: async () => ({
            table: {
              tableName: "penjualan_bersih",
              displayName: "Penjualan Bersih",
              description: null,
              layer: "SILVER",
              rowsCount: 120,
              sizeBytes: 4096,
            },
            columns: ["Tanggal", "Total"],
            rows: [{ Tanggal: "2026-01-01", Total: 500 }],
            totalRows: 120,
          }),
        };
      }
      if (url === "/api/lakehouse/silver/penjualan_bersih/schema") {
        return {
          ok: true,
          json: async () => ({
            tableName: "penjualan_bersih",
            displayName: "Penjualan Bersih",
            description: null,
            layer: "SILVER",
            columns: [
              { name: "Tanggal", type: "timestamp" },
              { name: "Total", type: "double precision" },
            ],
            rowsCount: 120,
            sizeBytes: 4096,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
          }),
        };
      }
      if (url === "/api/dashboards/auto") {
        return { ok: true, json: async () => ({ id: 88, name: "Dashboard Penjualan Bersih" }) };
      }
      return { ok: false, json: async () => ({}) };
    });

    render(<TableDetailPage />);

    const builderLink = await screen.findByRole("link", { name: /Buka di Builder/ });
    expect(builderLink.getAttribute("href")).toBe("/dashboards/new?dataSource=silver%2Fpenjualan_bersih");

    fireEvent.click(screen.getByRole("button", { name: /Buat Dashboard Otomatis/ }));
    await waitFor(() => expect(h.router.push).toHaveBeenCalledWith("/dashboards/88"));

    const autoCall = h.authFetch.mock.calls.find((c) => c[0] === "/api/dashboards/auto");
    expect(autoCall).toBeTruthy();
    expect(JSON.parse(autoCall![1].body)).toEqual({
      dataSource: "silver/penjualan_bersih",
      name: "Penjualan Bersih",
    });
  });

  it("shows an inline alert if /api/dashboards/auto fails", async () => {
    h.authFetch.mockImplementation(async (url: string) => {
      if (url === "/api/auth/session") {
        return { ok: true, json: async () => ({ session: { userId: 1, role: "ADMIN" } }) };
      }
      if (url === "/api/lakehouse/silver/penjualan_bersih") {
        return {
          ok: true,
          json: async () => ({
            table: {
              tableName: "penjualan_bersih",
              displayName: "Penjualan Bersih",
              description: null,
              layer: "SILVER",
              rowsCount: 10,
              sizeBytes: 1024,
            },
            columns: ["Kota"],
            rows: [{ Kota: "Jakarta" }],
            totalRows: 10,
          }),
        };
      }
      if (url === "/api/lakehouse/silver/penjualan_bersih/schema") {
        return { ok: false, json: async () => ({}) };
      }
      if (url === "/api/dashboards/auto") {
        return { ok: false, json: async () => ({ error: "Tabel belum punya kolom angka" }) };
      }
      return { ok: false, json: async () => ({}) };
    });

    render(<TableDetailPage />);

    const btn = await screen.findByRole("button", { name: /Buat Dashboard Otomatis/ });
    fireEvent.click(btn);
    expect((await screen.findByRole("alert")).textContent).toContain("Tabel belum punya kolom angka");
    expect(h.router.push).not.toHaveBeenCalled();
  });
});
