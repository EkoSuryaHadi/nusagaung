import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const h = vi.hoisted(() => ({
  getStoredAuth: vi.fn(),
  logoutClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/hooks/useIsMobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/auth-client", () => ({
  getStoredAuth: h.getStoredAuth,
  logoutClient: h.logoutClient,
}));
vi.mock("@/components/CommandPalette", () => ({ default: () => null }));
vi.mock("@/components/NotificationCenter", () => ({ default: () => null }));
vi.mock("@/components/TenantSelector", () => ({ default: () => null }));

import EnterpriseLayout from "@/components/EnterpriseLayout";

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  h.getStoredAuth.mockReturnValue({
    session: { name: "Eko Surya", email: "eko@gaungnusa.com", role: "ADMIN" },
  });
});

describe("EnterpriseLayout — top-right user avatar menu", () => {
  it("opens account menu on avatar click, shows profile & Pengaturan for ADMIN, and logs out on Keluar", () => {
    render(
      <EnterpriseLayout>
        <div>Konten</div>
      </EnterpriseLayout>
    );

    const avatarBtn = screen.getByRole("button", { name: /Menu akun Eko Surya/i });
    expect(avatarBtn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu", { name: "Menu akun" })).toBeNull();

    fireEvent.click(avatarBtn);

    expect(avatarBtn.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByRole("menu", { name: "Menu akun" });
    expect(menu.textContent).toContain("Eko Surya");
    expect(menu.textContent).toContain("eko@gaungnusa.com · ADMIN");
    expect(within(menu).getByRole("menuitem", { name: "Pengaturan" }).getAttribute("href")).toBe("/settings");

    fireEvent.click(within(menu).getByRole("menuitem", { name: "Keluar" }));
    expect(h.logoutClient).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu", { name: "Menu akun" })).toBeNull();
  });

  it("closes on Escape and outside click, and hides Pengaturan for VIEWER", () => {
    h.getStoredAuth.mockReturnValue({
      session: { name: "Budi", email: "budi@gaungnusa.com", role: "VIEWER" },
    });

    render(
      <EnterpriseLayout>
        <div>Konten</div>
      </EnterpriseLayout>
    );

    const avatarBtn = screen.getByRole("button", { name: /Menu akun Budi/i });
    fireEvent.click(avatarBtn);
    const menu = screen.getByRole("menu", { name: "Menu akun" });
    expect(menu).toBeTruthy();
    expect(within(menu).queryByRole("menuitem", { name: "Pengaturan" })).toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Menu akun" })).toBeNull();

    fireEvent.click(avatarBtn);
    expect(screen.getByRole("menu", { name: "Menu akun" })).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu", { name: "Menu akun" })).toBeNull();
  });
});
