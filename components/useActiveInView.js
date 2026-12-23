"use client";

import { useEffect, useRef } from "react";

// Keeps the row that Enter would pick in sight, both inside its list and clear of the bars that stick to
// the page (the page's scroll padding covers those). A new search starts at the top.
export function useActiveInView(activeIndex, query) {
  const list = useRef(null);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [query]);
  useEffect(() => {
    list.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, query]);
  return list;
}
