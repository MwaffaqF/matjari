import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";

export type AuditEntry = {
  actorId: string | null;
  storeId?: string;
  action: string;
  targetType: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
};

/** Writes an AuditLog row. The raw IP is never stored, only sha256(ip + AUDIT_SALT). */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  const ipHash = entry.ip ? createHash("sha256").update(entry.ip + env.AUDIT_SALT).digest("hex") : null;
  await unscopedDb.auditLog.create({
    data: {
      actorId: entry.actorId,
      storeId: entry.storeId ?? null,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      before: entry.before === undefined ? undefined : (entry.before as Prisma.InputJsonValue),
      after: entry.after === undefined ? undefined : (entry.after as Prisma.InputJsonValue),
      ipHash,
    },
  });
}
