"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 500;

export interface Draft<T> {
  savedAt: number;
  value: T;
}

function readDraft<T>(key: string): Draft<T> | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key) ?? "null") as Draft<T> | null;
    if (draft && Date.now() - draft.savedAt < MAX_AGE_MS) return draft;
    localStorage.removeItem(key);
  } catch {
    // Unreadable or blocked storage: behave as if there is no draft.
  }
  return null;
}

/**
 * Keeps unsaved form work in localStorage and warns before the tab is closed.
 *
 * A stored draft is offered, never applied on its own. Until the user restores
 * or discards it, nothing is written, so it cannot be overwritten by accident.
 */
export function useDraft<T>({ key, value, dirty }: { key: string | null; value: T; dirty: boolean }) {
  // undefined = storage not read yet
  const [pending, setPending] = useState<Draft<T> | null | undefined>(undefined);
  const unsaved = useRef<string | null>(null); // waiting for the debounce
  const wrote = useRef(false);
  const done = useRef(false);

  useEffect(() => {
    setPending(key ? readDraft<T>(key) : null);
  }, [key]);

  const flush = useCallback(() => {
    if (!key || done.current || unsaved.current === null) return;
    try {
      localStorage.setItem(key, `{"savedAt":${Date.now()},"value":${unsaved.current}}`);
      wrote.current = true;
    } catch {
      // Storage full or blocked: the leave warning still applies.
    }
    unsaved.current = null;
  }, [key]);

  const serialized = JSON.stringify(value);

  useEffect(() => {
    if (!key || done.current || pending !== null) return;
    if (!dirty) {
      unsaved.current = null;
      if (wrote.current) localStorage.removeItem(key);
      wrote.current = false;
      return;
    }
    unsaved.current = serialized;
    const timer = setTimeout(flush, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [key, serialized, dirty, pending, flush]);

  // Leaving within the debounce window must not lose the last edit.
  useEffect(() => () => flush(), [flush]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (done.current) return;
      flush();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, flush]);

  /** Returns the stored value and resumes autosaving. */
  const restore = useCallback((): T | null => {
    const stored = pending?.value ?? null;
    wrote.current = stored !== null;
    setPending(null);
    return stored;
  }, [pending]);

  const discard = useCallback(() => {
    if (key) localStorage.removeItem(key);
    setPending(null);
  }, [key]);

  /** Call once the work is saved on the server. */
  const clear = useCallback(() => {
    done.current = true;
    unsaved.current = null;
    if (key) localStorage.removeItem(key);
  }, [key]);

  return { pending: pending ?? null, restore, discard, clear };
}
