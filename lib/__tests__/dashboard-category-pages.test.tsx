import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  authFetch: vi.fn(),
  download: vi.fn(),
  params: { id: "1" },
  router: { push: () => {} },
  fail: false,
}));
vi.mock("@/lib/auth-client", () => ({ authFetch: h.authFetch, clearAuth: vi.fn(), getStoredAuth: () => null }));
vi.mock("next/navigation", () => ({
  useParams: () => h.params,
  useRouter: () => h.router,
  usePathname: () => "/dashboards/1",
}));
vi.mock("@/lib/formatters", async (original) => ({
  ...(await original<typeof import("@/lib/formatters")>()),
  downloadRowsAsCsv: h.download,
}));

import DashboardViewPage from "@/app/(app)/dashboards/[id]/page";

const TOTAL = 240;
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const requests = () =>
  h.authFetch.mock.calls.filter(([url]) => String(url).endsWith("/data")).map(([, init]) => JSON.parse(init.body));

describe("category chart pages", () => {
  beforeEach(() => {
    h.fail = false;
    h.download.mockReset();
    window.history.replaceState({}, "", "/dashboards/1");
    h.authFetch.mockReset().mockImplementation(async (url: string, init?: { body: string }) => {
      if (url.endsWith("/schema")) return json({ columns: [{ name: "order_date", type: "date" }] });
      if (url.endsWith("/data")) {
        const results: Record<string, unknown> = {};
        for (const w of JSON.parse(init!.body).widgets) {
          if (h.fail) results[w.id] = { rows: [], error: "Koneksi terputus" };
          else if (!w.config.page) results[w.id] = { rows: Array.from({ length: 200 }, (_, i) => ({ name: `c${i}`, value: 1 })) };
          else {
            const { number, size = 20 } = w.config.page;
            const total = w.id === 6 ? 4 : TOTAL;
            results[w.id] = {
              rows: Array.from({ length: Math.min(size, total) }, (_, i) => ({ name: `c${i}`, value: 1 })),
              paging: { number, size, defaultSize: 20, total },
            };
          }
        }
        return json({ results });
      }
      const widget = (id: number, title: string) => ({
        id, type: "BAR", title, gridX: 0, gridY: 0, gridW: 6, gridH: 3,
        config: JSON.stringify({ dataSource: "silver/sales", xField: "customer" }),
      });
      return json({ id: 1, name: "Penjualan", description: null, widgets: [widget(5, "Pelanggan"), widget(6, "Kota")] });
    });
  });

  const next = () => screen.getByRole("button", { name: "Halaman berikutnya" }) as HTMLButtonElement;
  const prev = () => screen.getByRole("button", { name: "Halaman sebelumnya" }) as HTMLButtonElement;

  it("turns pages and changes the size, reloading only that chart", async () => {
    render(<DashboardViewPage />);
    await screen.findByText("1–20 dari 240");
    // The chart with four categories shows no controls.
    expect(screen.getAllByRole("group", { name: /^Halaman / })).toHaveLength(1);
    expect(prev().disabled).toBe(true);

    fireEvent.click(next());
    await screen.findByText("21–40 dari 240");
    expect(requests().at(-1).widgets.map((w: { id: number }) => w.id)).toEqual([5]);

    fireEvent.change(screen.getByLabelText("Per halaman"), { target: { value: "100" } });
    await screen.findByText("1–100 dari 240");
    fireEvent.click(next());
    await screen.findByText("101–200 dari 240");
    fireEvent.click(next());
    await screen.findByText("201–240 dari 240");
    expect(next().disabled).toBe(true);
  });

  it("keeps the page on reload, but starts over with the same size when a filter changes", async () => {
    render(<DashboardViewPage />);
    await screen.findByText("1–20 dari 240");
    fireEvent.change(screen.getByLabelText("Per halaman"), { target: { value: "50" } });
    await screen.findByText("1–50 dari 240");
    fireEvent.click(next());
    await screen.findByText("51–100 dari 240");

    const sent = requests().length;
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(requests().length).toBe(sent + 1));
    expect(requests().at(-1).widgets[0].config.page).toEqual({ number: 2, size: 50 });

    fireEvent.change(screen.getByLabelText("Pilihan rentang tanggal"), { target: { value: "30d" } });
    await waitFor(() => expect(requests().at(-1).dateRange?.preset).toBe("30d"));
    expect(requests().at(-1).widgets[0].config.page).toEqual({ number: 1, size: 50 });
  });

  it("keeps the controls after a failed page, so it can be tried again", async () => {
    render(<DashboardViewPage />);
    await screen.findByText("1–20 dari 240");
    h.fail = true;
    fireEvent.click(next());
    await screen.findByText("Koneksi terputus");
    h.fail = false;
    await waitFor(() => expect(next().disabled).toBe(false));
    fireEvent.click(next());
    await screen.findByText("21–40 dari 240");
    expect(screen.queryByText("Koneksi terputus")).toBeNull();
  });

  it("downloads every category, not just the page on screen", async () => {
    render(<DashboardViewPage />);
    await screen.findByText("1–20 dari 240");
    fireEvent.click(screen.getByRole("button", { name: "Download CSV Pelanggan" }));
    await waitFor(() => expect(h.download).toHaveBeenCalled());
    expect(h.download.mock.calls[0][0]).toHaveLength(200);
    expect(requests().at(-1).widgets[0].config.page).toBeUndefined();
  });
});
