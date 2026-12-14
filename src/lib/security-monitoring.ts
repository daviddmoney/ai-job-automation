import { prisma } from "./prisma.ts";
import {
  RATE_LIMIT_CLEANUP_BATCH_SIZE,
  RATE_LIMIT_OPPORTUNISTIC_CLEANUP_EVERY_CHECKS
} from "./rate-limit.ts";

export type RateLimitMonitoringSnapshot = {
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

export async function getRateLimitMonitoringSnapshot(): Promise<RateLimitMonitoringSnapshot> {
  const [metrics] = await prisma.$queryRaw<Array<{
    generatedAt: Date;
    totalBuckets: number;
    expiredBuckets: number;
    deniedLastHour: number;
    deniedLast24Hours: number;
  }>>`
    WITH reference AS (
      SELECT clock_timestamp() AS "now"
    )
    SELECT
      reference."now" AS "generatedAt",
      (SELECT COUNT(*)::int FROM "RateLimitBucket") AS "totalBuckets",
      (SELECT COUNT(*)::int FROM "RateLimitBucket"
        WHERE "resetAt" <= (reference."now" AT TIME ZONE 'UTC')) AS "expiredBuckets",
      (SELECT COUNT(*)::int FROM "AuditEvent"
        WHERE "action" = 'RATE_LIMIT_DENIED'
          AND "createdAt" >= (reference."now" AT TIME ZONE 'UTC') - INTERVAL '1 hour') AS "deniedLastHour",
      (SELECT COUNT(*)::int FROM "AuditEvent"
        WHERE "action" = 'RATE_LIMIT_DENIED'
          AND "createdAt" >= (reference."now" AT TIME ZONE 'UTC') - INTERVAL '24 hours') AS "deniedLast24Hours"
    FROM reference
  `;

  return {
    generatedAt: metrics.generatedAt.toISOString(),
    rateLimits: {
      totalBuckets: metrics.totalBuckets,
      expiredBuckets: metrics.expiredBuckets,
      deniedLastHour: metrics.deniedLastHour,
      deniedLast24Hours: metrics.deniedLast24Hours
    },
    retention: {
      rateLimitDenialEventsDays: 90,
      bucketGracePeriodHours: 1,
      cleanupBatchSize: RATE_LIMIT_CLEANUP_BATCH_SIZE,
      opportunisticCleanupEveryChecks: RATE_LIMIT_OPPORTUNISTIC_CLEANUP_EVERY_CHECKS
    }
  };
}
