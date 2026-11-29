"use client";
import { useEffect } from "react";

/** Opens (and scrolls to) the <details> whose id matches the URL hash, so links like /dashboard/radiology#<id> land on the open report. */
export default function OpenFromHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const el = document.getElementById(id);
    if (el instanceof HTMLDetailsElement) el.open = true;
    el?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);
  return null;
}
