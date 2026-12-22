"use client";

import { useEffect, useState } from "react";

/** True below the `lg` breakpoint. Starts false so server and first client render match. */
export function useIsMobile(query = "(max-width: 991px)"): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (!window.matchMedia) return;
    const media = window.matchMedia(query);
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return isMobile;
}
