"use client";

import { useEffect, useState } from "react";
import { loadControlPlaneData } from "./control-plane-service";
import { loadRuntimeCalls, type RuntimeCallRecord } from "./voice-runtime-service";

export function ComplianceWorkspace() {
  const [dncCalls, setDncCalls] = useState<RuntimeCallRecord[]>([]);
  const [validSecrets, setValidSecrets] = useState(0);

  useEffect(() => {
    void loadRuntimeCalls()
      .then((calls) => setDncCalls(calls.filter((item) => item.outcome === "dnc")))
      .catch(() => setDncCalls([]));
    void loadControlPlaneData()
      .then((data) => setValidSecrets(data.secrets.filter((item) => item.status === "valid").length))
      .catch(() => setValidSecrets(0));
  }, []);

  return (
    <>
      <section className="hero">
        <h1>Compliance</h1>
        <p className="list-copy">
          Track DNC-sensitive outcomes and secret readiness for the current outbound runtime.
        </p>
      </section>
      <section className="grid">
        <article className="card">
          <h2>DNC Outcomes</h2>
          <p className="list-copy">{dncCalls.length}</p>
        </article>
        <article className="card">
          <h2>Valid Secrets</h2>
          <p className="list-copy">{validSecrets}</p>
        </article>
        <article className="card">
          <h2>DNC Lead Status Records</h2>
          <p className="list-copy">{dncCalls.filter((item) => item.leadStatus === "dnc").length}</p>
        </article>
      </section>
    </>
  );
}
