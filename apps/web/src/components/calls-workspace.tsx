"use client";

import { useEffect, useState } from "react";
import {
  loadRuntimeCallAttempts,
  loadRuntimeCallSessions,
  loadRuntimeCalls,
  type RuntimeCallAttemptRecord,
  type RuntimeCallRecord,
  type RuntimeCallSessionRecord
} from "./voice-runtime-service";

export function CallsWorkspace() {
  const [calls, setCalls] = useState<RuntimeCallRecord[]>([]);
  const [sessions, setSessions] = useState<RuntimeCallSessionRecord[]>([]);
  const [attempts, setAttempts] = useState<RuntimeCallAttemptRecord[]>([]);
  const [notice, setNotice] = useState("Loading calls.");

  useEffect(() => {
    void (async () => {
      try {
        const [nextCalls, nextSessions, nextAttempts] = await Promise.all([
          loadRuntimeCalls(),
          loadRuntimeCallSessions(),
          loadRuntimeCallAttempts()
        ]);
        setCalls(nextCalls);
        setSessions(nextSessions);
        setAttempts(nextAttempts);
        setNotice(
          `Loaded ${nextCalls.length} calls, ${nextSessions.length} sessions, and ${nextAttempts.length} attempts.`
        );
      } catch {
        setCalls([]);
        setSessions([]);
        setAttempts([]);
        setNotice("Call runtime is unavailable.");
      }
    })();
  }, []);

  return (
    <>
      <section className="hero">
        <h1>Calls</h1>
        <p className="list-copy">
          Inspect persisted dry-run and runtime calls with provider, outcome, and event timelines.
        </p>
        <div className="status-banner" role="status">
          {notice}
        </div>
      </section>
      <section className="grid">
        <article className="card">
          <h2>Sessions</h2>
          <p className="list-copy">{sessions.length}</p>
        </article>
        <article className="card">
          <h2>Attempts</h2>
          <p className="list-copy">{attempts.length}</p>
        </article>
        <article className="card">
          <h2>Completed</h2>
          <p className="list-copy">{calls.filter((item) => item.status === "completed").length}</p>
        </article>
      </section>
      <section className="grid">
        {calls.length > 0 ? (
          calls.map((call) => (
            <article key={call.id} className="card">
              <h2>{call.targetNumber}</h2>
              <p className="list-copy">{call.agentName} · {call.provider}</p>
              <div className="stack-list">
                <div className="stack-item">
                  <strong>Status</strong>
                  <span>{call.status}</span>
                </div>
                <div className="stack-item">
                  <strong>Outcome</strong>
                  <span>{call.outcome}</span>
                </div>
                {call.callSessionRecordId ? (
                  <div className="stack-item">
                    <strong>Session</strong>
                    <span>{call.callSessionRecordId}</span>
                  </div>
                ) : null}
                {call.callAttemptRecordId ? (
                  <div className="stack-item">
                    <strong>Attempt</strong>
                    <span>{call.callAttemptRecordId}</span>
                  </div>
                ) : null}
                {call.leadStatus ? (
                  <div className="stack-item">
                    <strong>Lead Status</strong>
                    <span>{call.leadStatus}</span>
                  </div>
                ) : null}
                {call.scheduledCallbackAt ? (
                  <div className="stack-item">
                    <strong>Scheduled Callback</strong>
                    <span>{call.scheduledCallbackAt}</span>
                  </div>
                ) : null}
                <div className="stack-item">
                  <strong>From Number</strong>
                  <span>{call.fromNumber}</span>
                </div>
                <div className="stack-item">
                  <strong>Events</strong>
                  <span>{call.events.map((item) => item.eventType).join(", ")}</span>
                </div>
              </div>
            </article>
          ))
        ) : (
          <article className="card">
            <h2>No calls yet</h2>
            <p className="list-copy">Run a dry-run call from Agent Studio to populate the runtime timeline.</p>
          </article>
        )}
      </section>
    </>
  );
}
