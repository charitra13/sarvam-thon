"use client";

import { useEffect, useRef } from "react";

// For a bar that sticks to the bottom of the page: scrolling stops short of it, and it stays above a
// phone's on-screen keyboard, which most browsers draw over the page. `--seen` is the height still visible.
// `onGrow` gets how much more of the page the bar now covers.
export function useDock(onGrow) {
  const ref = useRef(null);
  const latest = useRef(null);
  useEffect(() => {
    latest.current = onGrow;
  });
  useEffect(() => {
    const dock = ref.current;
    const root = document.documentElement;
    const view = window.visualViewport;
    let height = dock.offsetHeight;
    const place = () => {
      // Zooming in also shrinks what is visible, and is not a keyboard.
      const covered = view && view.scale < 1.01 ? Math.max(0, root.clientHeight - view.height - view.offsetTop) : 0;
      dock.style.bottom = `${Math.round(covered)}px`;
      // Room to scroll the end of the page out from under the keyboard.
      dock.parentElement.style.paddingBottom = `${Math.round(covered)}px`;
      dock.style.setProperty("--seen", `${Math.round(root.clientHeight - covered)}px`);
      // With large text it can be taller than the room below the top bar. Then it scrolls with the page, to be seen whole.
      const large = parseFloat(getComputedStyle(root).fontSize) > 16;
      dock.style.position = large && dock.offsetHeight > root.clientHeight - document.querySelector("header").offsetHeight ? "static" : "";
      const over = getComputedStyle(dock).position === "sticky" ? dock.offsetHeight : 0;
      root.style.scrollPaddingBottom = `${Math.ceil(over + covered) + 16}px`;
      const grown = dock.offsetHeight - height;
      height = dock.offsetHeight;
      if (grown > 0) latest.current(grown);
    };
    const watch = new ResizeObserver(place);
    watch.observe(dock);
    view?.addEventListener("resize", place);
    view?.addEventListener("scroll", place);
    return () => {
      watch.disconnect();
      view?.removeEventListener("resize", place);
      view?.removeEventListener("scroll", place);
      root.style.scrollPaddingBottom = "";
    };
  }, []);
  return ref;
}
