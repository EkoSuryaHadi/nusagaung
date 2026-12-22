"use client";

import type { ReactNode } from "react";
import { useCanMutate } from "@/hooks/useCanMutate";

/**
 * Renders children only for roles that may modify data (ADMIN, ANALYST).
 * Pass `owner={item.isOwner}` for actions the API restricts to the item's owner.
 */
export default function CanMutate({
  children,
  fallback = null,
  owner,
}: {
  children: ReactNode;
  fallback?: ReactNode;
  owner?: boolean;
}) {
  const allowed = useCanMutate();
  return <>{allowed && owner !== false ? children : fallback}</>;
}
