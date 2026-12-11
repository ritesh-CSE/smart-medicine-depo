import type { BloodGroup, Role } from '../types/api';

export const roleLabels: Record<Role, string> = {
  USER: 'User',
  PHARMACY_OWNER: 'Pharmacy owner',
  HOSPITAL_OPERATOR: 'Hospital operator',
  BLOOD_BANK_OPERATOR: 'Blood bank operator',
  ADMIN: 'Administrator',
};

/** Landing route after login for each role. */
export const dashboardPath: Record<Role, string> = {
  USER: '/dashboard/user',
  PHARMACY_OWNER: '/dashboard/pharmacy',
  HOSPITAL_OPERATOR: '/dashboard/hospital',
  BLOOD_BANK_OPERATOR: '/dashboard/blood-bank',
  ADMIN: '/admin',
};

export const bloodGroupLabels: Record<BloodGroup, string> = {
  A_POS: 'A+',
  A_NEG: 'A-',
  B_POS: 'B+',
  B_NEG: 'B-',
  AB_POS: 'AB+',
  AB_NEG: 'AB-',
  O_POS: 'O+',
  O_NEG: 'O-',
};
