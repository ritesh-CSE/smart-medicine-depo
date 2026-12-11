import { ApprovalStatus, Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';

/** Shared rules for editing a facility profile (same as pharmacies). */
export function profileChangeEffects(
  user: Pick<AuthUser, 'role'>,
  existing: { status: ApprovalStatus; latitude: number; longitude: number },
  body: { latitude?: number; longitude?: number },
) {
  const coordinatesChanged =
    (body.latitude !== undefined && body.latitude !== existing.latitude) || (body.longitude !== undefined && body.longitude !== existing.longitude);
  const resubmit = existing.status === ApprovalStatus.REJECTED && user.role !== Role.ADMIN;
  return {
    resubmit,
    data: {
      ...(coordinatesChanged ? { locationVerified: false } : {}),
      ...(resubmit ? { status: ApprovalStatus.PENDING, rejectionReason: null } : {}),
    },
  };
}
