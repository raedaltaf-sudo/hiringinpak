"use client";
import { useEffect } from "react";

/** Registers the small worker that shows a proper page when there is no connection. */
export function OfflineSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
