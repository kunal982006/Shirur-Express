import { useEffect } from "react";

/**
 * When a page is opened from a share link (?item=<id> or ?service=<id>), scrolls to that dish or
 * service once it is on screen and briefly highlights it.
 */
export function useShareFocus(param: "item" | "service") {
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get(param);
    if (!id) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const el = document.querySelector<HTMLElement>(`[data-share-id="${CSS.escape(id)}"]`);
      if (!el) {
        // The menu loads after the page; keep looking for up to ~10 seconds.
        if (tries++ < 40) timer = setTimeout(look, 250);
        return;
      }
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-orange-400", "ring-offset-2", "rounded-xl");
      timer = setTimeout(() => el.classList.remove("ring-2", "ring-orange-400", "ring-offset-2"), 3000);
    };
    timer = setTimeout(look, 300);
    return () => clearTimeout(timer);
  }, [param]);
}
