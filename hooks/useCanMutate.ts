"use client";

import { useEffect, useState } from "react";
import { getStoredAuth } from "@/lib/auth-client";
import { canMutate } from "@/lib/roles";

/**
 * Whether the signed-in user may create/edit/delete/run things.
 * UX affordance only — the API middleware is the real enforcement.
 * Optimistic (true) until the stored session is read, so ANALYST/ADMIN never see a flicker.
 */
export function useCanMutate(): boolean {
  const [allowed, setAllowed] = useState(true);

  useEffect(() => {
    const auth = getStoredAuth();
    setAllowed(auth ? canMutate(auth.session?.role) : true);
  }, []);

  return allowed;
}
