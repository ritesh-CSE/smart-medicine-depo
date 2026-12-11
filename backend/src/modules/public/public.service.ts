import { ApprovalStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';

export interface PlatformStats {
  medicines: number;
  approvedPharmacies: number;
  approvedHospitals: number;
  approvedBloodBanks: number;
  availableEmergencyBeds: number;
  generatedAt: string;
}

/** Aggregate, non-sensitive counts for the public landing page. */
export async function getPlatformStats(): Promise<PlatformStats> {
  const approved = { status: ApprovalStatus.APPROVED };
  const [medicines, approvedPharmacies, approvedHospitals, approvedBloodBanks, beds] = await Promise.all([
    prisma.medicine.count({ where: { isActive: true } }),
    prisma.pharmacy.count({ where: approved }),
    prisma.hospital.count({ where: approved }),
    prisma.bloodBank.count({ where: approved }),
    prisma.hospitalBed.aggregate({
      _sum: { availableBeds: true },
      where: { hospital: approved, category: { name: 'Emergency' } },
    }),
  ]);

  return {
    medicines,
    approvedPharmacies,
    approvedHospitals,
    approvedBloodBanks,
    availableEmergencyBeds: beds._sum.availableBeds ?? 0,
    generatedAt: new Date().toISOString(),
  };
}
