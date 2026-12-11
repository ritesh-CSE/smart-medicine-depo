import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { prisma } from './prisma';

export interface AuditEntry {
  actorId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: Prisma.InputJsonValue;
  req?: Request;
}

/**
 * Writes an audit log row. Pass `tx` to make the audit row part of the same
 * transaction as the change it describes.
 */
export async function recordAudit(entry: AuditEntry, tx: Prisma.TransactionClient = prisma): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId == null ? null : String(entry.entityId),
      details: entry.details,
      ipAddress: entry.req?.ip?.slice(0, 64) ?? null,
    },
  });
}
