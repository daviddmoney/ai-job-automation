import { z } from "zod";
import { JobPostingStatus, JobWorkMode } from "@prisma/client";
import { prisma } from "../prisma.ts";

const optionalUrl = z.string().url().max(2048).refine(value => ["http:", "https:"].includes(new URL(value).protocol)).nullable().optional();
export const incomingJobSchema = z.object({
  source: z.string().trim().min(2).max(80),
  sourceJobId: z.string().trim().min(1).max(256),
  title: z.string().trim().min(2).max(250),
  company: z.string().trim().min(1).max(250),
  salaryText: z.string().trim().max(150).nullable().optional(),
  employmentType: z.string().trim().max(100).nullable().optional(),
  jobCategory: z.string().trim().max(120).nullable().optional(),
  description: z.string().max(30000).nullable().optional(),
  sourceLanguage: z.string().trim().max(20).nullable().optional(),
  applicationUrl: optionalUrl,
  sourceUrl: optionalUrl,
  locationText: z.string().trim().min(2).max(500),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  country: z.string().trim().max(100).nullable().optional(),
  workMode: z.nativeEnum(JobWorkMode).default(JobWorkMode.ONSITE),
  eligibleLocations: z.array(z.string().trim().min(1).max(150)).max(100).default([]),
  publishedAt: z.string().datetime().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  status: z.nativeEnum(JobPostingStatus).default(JobPostingStatus.ACTIVE)
});

type ParsedJob = z.infer<typeof incomingJobSchema>;
type LeaseFence = { taskId: string; lockToken: string };

async function invalidatePublicJobsCache() {
  const { revalidateTag } = await import("next/cache");
  revalidateTag("public-global-jobs", "max");
}

function jobWriteData(job: ParsedJob, wasClosed: boolean) {
  return {
    title: job.title,
    company: job.company,
    salaryText: job.salaryText ?? null,
    employmentType: job.employmentType ?? null,
    jobCategory: job.jobCategory ?? null,
    description: job.description ?? null,
    sourceLanguage: job.sourceLanguage ?? null,
    applicationUrl: job.applicationUrl ?? null,
    sourceUrl: job.sourceUrl ?? null,
    locationText: job.locationText,
    city: job.city ?? null,
    state: job.state ?? null,
    country: job.country ?? null,
    workMode: job.workMode,
    eligibleLocations: job.eligibleLocations,
    publishedAt: job.publishedAt ? new Date(job.publishedAt) : null,
    expiresAt: job.expiresAt ? new Date(job.expiresAt) : null,
    status: job.status,
    ...(wasClosed && job.status === "ACTIVE" ? { discoveredAt: new Date() } : {})
  };
}

export async function ingestJob(input: unknown) {
  const parsed = incomingJobSchema.safeParse(input);
  if (!parsed.success) return { outcome: "invalid" as const };
  const job = parsed.data;
  const existing = await prisma.jobPosting.findUnique({
    where: { source_sourceJobId: { source: job.source, sourceJobId: job.sourceJobId } },
    select: { id: true, status: true }
  });
  const data = jobWriteData(job, existing?.status === "CLOSED");
  await prisma.jobPosting.upsert({
    where: { source_sourceJobId: { source: job.source, sourceJobId: job.sourceJobId } },
    create: { source: job.source, sourceJobId: job.sourceJobId, ...data },
    update: data
  });
  await invalidatePublicJobsCache();
  return { outcome: existing ? "updated" as const : "created" as const };
}

/**
 * Fence every queue-owned posting mutation with a row lock on its task.
 * Claim/reclaim operations must update this same JobSyncTask row, so they
 * cannot transfer ownership while this transaction is writing the posting.
 * If another worker already reclaimed the task, the token predicate fails.
 */
export async function ingestJobWithLease(input: unknown, lease: LeaseFence, options: { revalidate?: boolean } = {}) {
  const parsed = incomingJobSchema.safeParse(input);
  if (!parsed.success) return { outcome: "invalid" as const };
  const job = parsed.data;

  const outcome = await prisma.$transaction(async tx => {
    // Lock the task row first. Do not put the expiry predicate in this
    // locking query: PostgreSQL NOW() is fixed at transaction start, and a
    // worker may wait here until after its lease has expired.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "JobSyncTask"
      WHERE "id" = ${lease.taskId}
      FOR UPDATE
    `;
    if (locked.length !== 1) throw new Error("JobSyncLeaseLost");

    // Prisma stores DateTime columns as timezone-naive UTC timestamps. Convert
    // the wall clock to the same representation before checking lease expiry.
    const owned = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "JobSyncTask"
      WHERE "id" = ${lease.taskId}
        AND "status" = 'PROCESSING'
        AND "lockToken" = ${lease.lockToken}
        AND "lockExpiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
    `;
    if (owned.length !== 1) throw new Error("JobSyncLeaseLost");

    const existing = await tx.jobPosting.findUnique({
      where: { source_sourceJobId: { source: job.source, sourceJobId: job.sourceJobId } },
      select: { id: true, status: true }
    });
    const data = jobWriteData(job, existing?.status === "CLOSED");
    await tx.jobPosting.upsert({
      where: { source_sourceJobId: { source: job.source, sourceJobId: job.sourceJobId } },
      create: { source: job.source, sourceJobId: job.sourceJobId, ...data },
      update: data
    });
    return existing ? "updated" as const : "created" as const;
  });

  if (options.revalidate !== false) await invalidatePublicJobsCache();
  return { outcome };
}
