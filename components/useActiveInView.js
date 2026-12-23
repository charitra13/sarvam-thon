"use client";

import { useEffect, useRef } from "react";

// Keeps the row that Enter would pick visible inside its scrolling list. A new search starts at the top.
export function useActiveInView(activeIndex, query) {
  const list = useRef(null);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [query]);
  useEffect(() => {
    const row = list.current?.children[activeIndex];
    if (!row) return;
    const { offsetTop, offsetHeight } = row;
    const { scrollTop, clientHeight } = list.current;
    if (offsetTop < scrollTop) list.current.scrollTop = offsetTop;
    else if (offsetTop + offsetHeight > scrollTop + clientHeight) list.current.scrollTop = offsetTop + offsetHeight - clientHeight;
  }, [activeIndex, query]);
  return list;
}
