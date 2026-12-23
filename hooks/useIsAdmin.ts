"use client";

import { useEffect, useState } from "react";
import { getStoredAuth } from "@/lib/auth-client";

/**
 * Whether the signed-in user is an ADMIN, for actions the API restricts to administrators.
 * UX affordance only. Starts false so the control never flashes for other roles.
 */
export function useIsAdmin(): boolean {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    setIsAdmin(getStoredAuth()?.session?.role?.toUpperCase() === "ADMIN");
  }, []);

  return isAdmin;
}
