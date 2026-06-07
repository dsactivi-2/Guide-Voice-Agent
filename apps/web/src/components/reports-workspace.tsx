"use client";

import { useEffect, useMemo, useState } from "react";
import { loadRuntimeCalls, type RuntimeCallRecord } from "./voice-runtime-service";

export function ReportsWorkspace() {
  const [calls, setCalls] = useState<RuntimeCallRecord[]>([]);

  useEffect(() => {
    void loadRuntimeCalls().then(setCalls).catch(() => setCalls([]));
  }, []);

  const metrics = useMemo(
    () => ({
      total: calls.length,
      interested: calls.filter((item) => item.outcome === "interested").length,
      callbacks: calls.filter(
        (item) => item.outcome === "callback_requested" || item.leadStatus === "callback"
      ).length,
      dnc: calls.filter((item) => item.outcome === "dnc").length
    }),
    [calls]
  );

  return (
    <>
      <section className="hero">
        <h1>Reports</h1>
        <p className="list-copy">
          Baseline runtime reporting for dry-run and stored voice sessions.
        </p>
      </section>
      <section className="grid">
        <article className="card">
          <h2>Total Calls</h2>
          <p className="list-copy">{metrics.total}</p>
        </article>
        <article className="card">
          <h2>Interested</h2>
          <p className="list-copy">{metrics.interested}</p>
        </article>
        <article className="card">
          <h2>Callbacks</h2>
          <p className="list-copy">{metrics.callbacks}</p>
        </article>
        <article className="card">
          <h2>DNC</h2>
          <p className="list-copy">{metrics.dnc}</p>
        </article>
      </section>
    </>
  );
}
