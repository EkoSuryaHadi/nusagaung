import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDraft } from "@/hooks/useDraft";

const KEY = "draft-test";
type Value = { name: string };

const mount = (value: Value, dirty: boolean) =>
  renderHook((p: { value: Value; dirty: boolean }) => useDraft({ key: KEY, ...p }), {
    initialProps: { value, dirty },
  });

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null");
const seed = (name: string, savedAt = Date.now()) =>
  localStorage.setItem(KEY, JSON.stringify({ savedAt, value: { name } }));

describe("useDraft", () => {
  beforeEach(() => {
    // The shared setup stubs localStorage with no-ops; give it real behaviour.
    const data = new Map<string, string>();
    vi.mocked(localStorage.getItem).mockImplementation((k) => data.get(k) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((k, v) => void data.set(k, v));
    vi.mocked(localStorage.removeItem).mockImplementation((k) => void data.delete(k));
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("saves dirty work after a pause, and on unmount", () => {
    const hook = mount({ name: "a" }, true);
    act(() => void vi.advanceTimersByTime(600));
    expect(stored().value).toEqual({ name: "a" });

    hook.rerender({ value: { name: "ab" }, dirty: true });
    hook.unmount();
    expect(stored().value).toEqual({ name: "ab" });
  });

  it("does not overwrite a stored draft until the user decides", () => {
    seed("lama");
    const hook = mount({ name: "baru" }, true);
    act(() => void vi.advanceTimersByTime(600));
    expect(stored().value).toEqual({ name: "lama" });

    let restored: Value | null = null;
    act(() => void (restored = hook.result.current.restore()));
    expect(restored).toEqual({ name: "lama" });
    expect(hook.result.current.pending).toBeNull();
  });

  it("leaves a stored draft alone when the form is untouched", () => {
    seed("lama");
    mount({ name: "" }, false).unmount();
    expect(stored().value).toEqual({ name: "lama" });
  });

  it("ignores drafts older than seven days", () => {
    seed("basi", Date.now() - 8 * 24 * 60 * 60 * 1000);
    expect(mount({ name: "" }, false).result.current.pending).toBeNull();
    expect(stored()).toBeNull();
  });

  it("stays cleared once the work is saved", () => {
    const hook = mount({ name: "a" }, true);
    act(() => hook.result.current.clear());
    act(() => void vi.advanceTimersByTime(600));
    hook.unmount();
    expect(stored()).toBeNull();
  });

  it("warns on tab close only while there is unsaved work", () => {
    const close = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const hook = mount({ name: "" }, false);
    expect(close()).toBe(false);
    hook.rerender({ value: { name: "a" }, dirty: true });
    expect(close()).toBe(true);
  });
});
