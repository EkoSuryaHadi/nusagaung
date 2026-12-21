import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { canMutate, isMutatingPage } from "../roles";

const state = vi.hoisted(() => ({ role: "VIEWER" as string | null, path: "/pipelines" }));

vi.mock("@/lib/auth-client", () => ({
  getStoredAuth: () =>
    state.role === null ? null : { token: "t", session: { role: state.role }, ts: Date.now() },
}));
vi.mock("next/navigation", () => ({ usePathname: () => state.path }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import CanMutate from "@/components/CanMutate";
import ReadOnlyRouteGuard from "@/components/ReadOnlyRouteGuard";

describe("lib/roles", () => {
  it("canMutate: ADMIN/ANALYST only, case-insensitive, unknown fails closed", () => {
    expect(canMutate("ADMIN")).toBe(true);
    expect(canMutate("analyst")).toBe(true);
    expect(canMutate("VIEWER")).toBe(false);
    expect(canMutate("GUEST")).toBe(false);
    expect(canMutate("")).toBe(false);
    expect(canMutate(undefined)).toBe(false);
    expect(canMutate(null)).toBe(false);
  });

  it("isMutatingPage matches create/edit routes only", () => {
    for (const p of ["/pipelines/new", "/sources/new", "/dashboards/new", "/sources/12/edit", "/pipelines/new/"]) {
      expect(isMutatingPage(p), p).toBe(true);
    }
    for (const p of ["/pipelines", "/pipelines/12", "/sources/12", "/dashboards/12", "/lakehouse", "/tanya-data"]) {
      expect(isMutatingPage(p), p).toBe(false);
    }
  });
});

describe("<CanMutate>", () => {
  beforeEach(() => {
    state.role = "VIEWER";
    state.path = "/pipelines";
  });

  it("hides children for VIEWER", async () => {
    render(<CanMutate><button>Hapus</button></CanMutate>);
    await waitFor(() => expect(screen.queryByText("Hapus")).toBeNull());
  });

  it("shows fallback for VIEWER when provided", async () => {
    render(<CanMutate fallback={<span>read-only</span>}><button>Hapus</button></CanMutate>);
    await waitFor(() => expect(screen.getByText("read-only")).toBeTruthy());
  });

  it.each(["ADMIN", "ANALYST"])("shows children for %s", async (role) => {
    state.role = role;
    render(<CanMutate><button>Hapus</button></CanMutate>);
    await waitFor(() => expect(screen.getByText("Hapus")).toBeTruthy());
  });
});

describe("<ReadOnlyRouteGuard>", () => {
  it("replaces create pages with a read-only notice for VIEWER", async () => {
    state.role = "VIEWER";
    state.path = "/pipelines/new";
    render(<ReadOnlyRouteGuard><div>wizard</div></ReadOnlyRouteGuard>);
    await waitFor(() => expect(screen.getByText("Akses hanya-baca")).toBeTruthy());
    expect(screen.queryByText("wizard")).toBeNull();
  });

  it("lets VIEWER view read pages", async () => {
    state.role = "VIEWER";
    state.path = "/pipelines";
    render(<ReadOnlyRouteGuard><div>list</div></ReadOnlyRouteGuard>);
    expect(screen.getByText("list")).toBeTruthy();
  });

  it("lets ANALYST open create pages", async () => {
    state.role = "ANALYST";
    state.path = "/pipelines/new";
    render(<ReadOnlyRouteGuard><div>wizard</div></ReadOnlyRouteGuard>);
    expect(screen.getByText("wizard")).toBeTruthy();
  });
});
