import { prisma } from "../src/lib/prisma.ts";
import {
  cleanupExpiredRateLimitBuckets,
  RATE_LIMIT_CLEANUP_BATCH_SIZE
} from "../src/lib/rate-limit.ts";

let totalBuckets = 0;
let totalEvents = 0;

try {
  while (true) {
    const { deletedBuckets, deletedAuditEvents } =
      await cleanupExpiredRateLimitBuckets(RATE_LIMIT_CLEANUP_BATCH_SIZE);
    totalBuckets += deletedBuckets;
    totalEvents += deletedAuditEvents;
    if (
      deletedBuckets < RATE_LIMIT_CLEANUP_BATCH_SIZE &&
      deletedAuditEvents < RATE_LIMIT_CLEANUP_BATCH_SIZE
    ) break;
  }
  console.info(JSON.stringify({
    event: "rate_limit_cleanup_complete",
    deletedBuckets: totalBuckets,
    deletedAuditEvents: totalEvents,
    occurredAt: new Date().toISOString()
  }));
} finally {
  await prisma.$disconnect();
}
