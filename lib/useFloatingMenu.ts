"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Dropdown positioning that can't be clipped. Menus inside cards/tables with
 * overflow-hidden (lead header, student table) were cut off when rendered
 * position:absolute. This places the menu position:fixed next to its button,
 * keeps it on-screen, opens upward when there's no room below, and closes on
 * outside click, Escape, page scroll or resize.
 *
 * Usage: wrap button + menu in <div ref={ref}>, put btnRef on the button,
 * onClick={toggle}, and render the menu with className="fixed ..." style={style}.
 */
export function useFloatingMenu({ width = 192, align = "right" as "left" | "right", maxHeight = 320 } = {}) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  function toggle() {
    if (open) { setOpen(false); return; }
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const vw = window.innerWidth, vh = window.innerHeight;
      const rawLeft = align === "right" ? r.right - width : r.left;
      const left = Math.max(8, Math.min(rawLeft, vw - width - 8));
      const below = vh - r.bottom - 8, above = r.top - 8;
      const openUp = below < Math.min(maxHeight, 240) && above > below;
      const room = Math.max(120, (openUp ? above : below) - 4);
      setStyle({
        left,
        minWidth: width,
        maxHeight: Math.min(maxHeight, room),
        overflowY: "auto",
        ...(openUp ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }),
      });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return; // scrolling the menu itself
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  return { open, setOpen, toggle, ref, btnRef, style };
}
