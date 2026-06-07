"use client";

import { useEffect, useState } from "react";
import { loadRuntimeCalls, type RuntimeCallRecord } from "./voice-runtime-service";

export function QaWorkspace() {
  const [calls, setCalls] = useState<RuntimeCallRecord[]>([]);

  useEffect(() => {
    void loadRuntimeCalls().then(setCalls).catch(() => setCalls([]));
  }, []);

  return (
    <>
      <section className="hero">
        <h1>QA / Review</h1>
        <p className="list-copy">
          Review the latest call outcomes and event trails for baseline runtime QA.
        </p>
      </section>
      <section className="grid">
        {calls.length > 0 ? (
          calls.map((call) => (
            <article key={call.id} className="card">
              <h2>{call.targetNumber}</h2>
              <p className="list-copy">Outcome: {call.outcome}</p>
              <p className="list-copy">Lead Status: {call.leadStatus ?? "none"}</p>
              <p className="list-copy">Events: {call.events.length}</p>
            </article>
          ))
        ) : (
          <article className="card">
            <h2>No reviews yet</h2>
            <p className="list-copy">QA records appear here after the first dry-run or runtime call is stored.</p>
          </article>
        )}
      </section>
    </>
  );
}
