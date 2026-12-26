import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const authFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authFetch, clearAuth: vi.fn(), getStoredAuth: () => null }));
// Stable objects, as in Next.js: a new router per render would reload the page forever.
const nav = vi.hoisted(() => ({ params: { id: "1" }, router: { push: () => {} } }));
vi.mock("next/navigation", () => ({
  useParams: () => nav.params,
  useRouter: () => nav.router,
  usePathname: () => "/dashboards/1",
}));

import DashboardViewPage from "@/app/(app)/dashboards/[id]/page";

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const dataCalls = () =>
  authFetch.mock.calls.filter(([url]) => String(url).endsWith("/data")).map(([, init]) => JSON.parse(init.body));

describe("dashboard Dari - Sampai filter", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/dashboards/1");
    authFetch.mockReset().mockImplementation(async (url: string) => {
      if (url.endsWith("/schema")) return json({ columns: [{ name: "order_date", type: "date" }] });
      if (url.endsWith("/data")) {
        return json({
          results: { 5: { rows: [{ name: "a", value: 1 }], truncation: { shown: 200, total: 1540, keeps: "latest" } } },
        });
      }
      return json({
        id: 1, name: "Penjualan", description: null,
        widgets: [{
          id: 5, type: "TABLE", title: "Tren", gridX: 0, gridY: 0, gridW: 6, gridH: 3,
          config: JSON.stringify({ dataSource: "silver/sales", xField: "order_date" }),
        }],
      });
    });
  });

  it("applies chosen dates, rejects a reversed range, and carries it to the print view", async () => {
    render(<DashboardViewPage />);
    const preset = await screen.findByLabelText("Pilihan rentang tanggal");
    expect(await screen.findByText(/200 data terakhir dari 1\.540/)).toBeTruthy();

    await waitFor(() => expect(dataCalls()).toHaveLength(1));
    fireEvent.change(preset, { target: { value: "custom" } });
    expect(dataCalls()).toHaveLength(1);

    const apply = screen.getByRole("button", { name: "Terapkan" }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText("Dari"), { target: { value: "2025-03-01" } });
    fireEvent.change(screen.getByLabelText("Sampai"), { target: { value: "2025-02-01" } });
    expect(apply.disabled).toBe(true);
    expect(screen.getByRole("alert")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Sampai"), { target: { value: "2025-03-31" } });
    fireEvent.click(apply);
    const range = { field: "order_date", preset: "custom", from: "2025-03-01", to: "2025-03-31" };
    await waitFor(() => expect(dataCalls().at(-1).dateRange).toEqual(range));
    expect(JSON.parse(new URLSearchParams(window.location.search).get("dr")!)).toEqual(range);

    const print = screen.getByTitle("Tampilan Cetak / Ekspor PDF") as HTMLAnchorElement;
    expect(JSON.parse(new URL(print.href).searchParams.get("dr")!)).toEqual(range);
  });

  it("restores the dates from a shared URL", async () => {
    const range = { field: "order_date", preset: "custom", from: "2025-01-01", to: "2025-01-31" };
    window.history.replaceState({}, "", `/dashboards/1?dr=${encodeURIComponent(JSON.stringify(range))}`);
    render(<DashboardViewPage />);
    expect(((await screen.findByLabelText("Dari")) as HTMLInputElement).value).toBe("2025-01-01");
    await waitFor(() => expect(dataCalls()[0].dateRange).toEqual(range));
  });
});
