"use client";

import { useCallback, useRef, useState } from "react";

const MAX_HISTORY = 30;

export function useUndoRedo<T>(initialValue: T) {
  const [present, setPresent] = useState<T>(initialValue);
  const pastRef = useRef<T[]>([]);
  const futureRef = useRef<T[]>([]);
  const [historyVersion, setHistoryVersion] = useState(0);

  const setWithHistory = useCallback(
    (updater: T | ((prev: T) => T), options?: { recordHistory?: boolean }) => {
      const shouldRecord = options?.recordHistory ?? true;
      setPresent((prev) => {
        const next = typeof updater === "function" ? (updater as (p: T) => T)(prev) : updater;
        if (shouldRecord && next !== prev) {
          pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), prev];
          futureRef.current = [];
          setHistoryVersion((v) => v + 1);
        }
        return next;
      });
    },
    []
  );

  const resetHistory = useCallback((value: T) => {
    pastRef.current = [];
    futureRef.current = [];
    setPresent(value);
    setHistoryVersion((v) => v + 1);
  }, []);

  const undo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    setPresent((current) => {
      const previous = pastRef.current[pastRef.current.length - 1];
      pastRef.current = pastRef.current.slice(0, -1);
      futureRef.current = [current, ...futureRef.current.slice(0, MAX_HISTORY - 1)];
      setHistoryVersion((v) => v + 1);
      return previous;
    });
  }, []);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    setPresent((current) => {
      const next = futureRef.current[0];
      futureRef.current = futureRef.current.slice(1);
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), current];
      setHistoryVersion((v) => v + 1);
      return next;
    });
  }, []);

  // Reading historyVersion ensures consumers re-render when canUndo/canRedo change
  void historyVersion;

  return {
    state: present,
    setState: setWithHistory,
    resetHistory,
    undo,
    redo,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
  };
}
