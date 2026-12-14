"use client";

import { useCallback, useEffect, useState } from "react";

type MonitoringSnapshot = {
  generatedAt: string;
  rateLimits: {
    totalBuckets: number;
    expiredBuckets: number;
    deniedLastHour: number;
    deniedLast24Hours: number;
  };
  retention: {
    rateLimitDenialEventsDays: number;
    bucketGracePeriodHours: number;
    cleanupBatchSize: number;
    opportunisticCleanupEveryChecks: number;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMonitoringSnapshot(value: unknown): value is MonitoringSnapshot {
  if (!isRecord(value) || typeof value.generatedAt !== "string") return false;
  if (!isRecord(value.rateLimits) || !isRecord(value.retention)) return false;

  return [
    value.rateLimits.totalBuckets,
    value.rateLimits.expiredBuckets,
    value.rateLimits.deniedLastHour,
    value.rateLimits.deniedLast24Hours,
    value.retention.rateLimitDenialEventsDays,
    value.retention.bucketGracePeriodHours,
    value.retention.cleanupBatchSize,
    value.retention.opportunisticCleanupEveryChecks
  ].every((metric) => typeof metric === "number" && Number.isFinite(metric));
}

function getErrorMessage(body: unknown, fallback: string): string {
  return isRecord(body) && typeof body.message === "string" ? body.message : fallback;
}

export default function SecurityMonitoringPanel() {
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/security/monitoring", { cache: "no-store" });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(getErrorMessage(body, "Unable to load security metrics."));
      if (!isMonitoringSnapshot(body)) throw new Error("The security metrics response was invalid.");
      setSnapshot(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load security metrics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <section className="panel security-monitoring" aria-labelledby="security-monitoring-title">
      <div className="security-monitoring-header">
        <div>
          <h2 id="security-monitoring-title">Rate-limit security monitoring</h2>
          <p className="panel-sub">Database-backed request-limit activity and cleanup status.</p>
        </div>
        <button className="button" type="button" onClick={() => void refresh()} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {loading && !snapshot ? <p role="status">Loading security metrics...</p> : null}
      {error ? <p className="security-monitoring-error" role="alert">{error}</p> : null}

      {snapshot ? (
        <>
          <div className="security-monitoring-metrics">
            <article className="security-monitoring-metric">
              <strong>{snapshot.rateLimits.deniedLastHour.toLocaleString()}</strong>
              <span>Rate-limit denials · 1 hour</span>
            </article>
            <article className="security-monitoring-metric">
              <strong>{snapshot.rateLimits.deniedLast24Hours.toLocaleString()}</strong>
              <span>Rate-limit denials · 24 hours</span>
            </article>
            <article className="security-monitoring-metric">
              <strong>{snapshot.rateLimits.totalBuckets.toLocaleString()}</strong>
              <span>Active and retained buckets</span>
            </article>
            <article className="security-monitoring-metric">
              <strong>{snapshot.rateLimits.expiredBuckets.toLocaleString()}</strong>
              <span>Expired buckets awaiting cleanup</span>
            </article>
          </div>
          <dl className="security-monitoring-policy">
            <div><dt>Denial-event retention</dt><dd>{snapshot.retention.rateLimitDenialEventsDays} days</dd></div>
            <div><dt>Bucket cleanup grace period</dt><dd>{snapshot.retention.bucketGracePeriodHours} hour</dd></div>
            <div><dt>Maximum rows per cleanup batch</dt><dd>{snapshot.retention.cleanupBatchSize.toLocaleString()}</dd></div>
            <div><dt>Opportunistic cleanup frequency</dt><dd>Every {snapshot.retention.opportunisticCleanupEveryChecks} checks per process</dd></div>
          </dl>
          <p className="security-monitoring-caption">
            Counts are aggregate and contain no account or IP identifiers. Snapshot time:{" "}
            <time dateTime={snapshot.generatedAt}>{new Date(snapshot.generatedAt).toLocaleString()}</time>.
          </p>
        </>
      ) : null}
    </section>
  );
}
