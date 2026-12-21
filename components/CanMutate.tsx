"use client";

import type { ReactNode } from "react";
import { useCanMutate } from "@/hooks/useCanMutate";

/** Renders children only for roles that may modify data (ADMIN, ANALYST). */
export default function CanMutate({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const allowed = useCanMutate();
  return <>{allowed ? children : fallback}</>;
}
