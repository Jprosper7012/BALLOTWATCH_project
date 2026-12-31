"use client";

import { useEffect, useState } from "react";

const sections = [
  ["reporting", "Reporting"], ["results", "Results"], ["submissions", "Submissions"], ["incidents", "Incidents"]
] as const;

export function OverviewTabs() {
  const [current, setCurrent] = useState("reporting");
  useEffect(() => {
    const update = () => {
      const hash = window.location.hash.slice(1);
      setCurrent(sections.some(([id]) => id === hash) ? hash : "reporting");
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return <nav className="section-tabs" aria-label="Overview sections">
    {sections.map(([id, label]) => <a key={id} href={"#" + id} aria-current={current === id ? "location" : undefined}>{label}</a>)}
  </nav>;
}
