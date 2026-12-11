import type { Prisma } from '@prisma/client';

/**
 * Text matching for medicine search. MySQL's default utf8mb4_0900_ai_ci
 * collation makes LIKE comparisons case- and accent-insensitive, so Prisma's
 * `contains` gives case-insensitive partial matching on name, generic and brand.
 */
export function medicineTextWhere(query: string): Prisma.MedicineWhereInput {
  const q = query.trim();
  return {
    OR: [{ name: { contains: q } }, { genericName: { contains: q } }, { brandName: { contains: q } }],
  };
}

export interface MatchFields {
  name: string;
  genericName: string;
  brandName: string;
}

/**
 * Lower is better:
 *  0 exact match of name, brand or generic
 *  1 one of them starts with the query
 *  2 a word inside one of them starts with the query
 *  3 contains the query elsewhere
 */
export function matchScore(medicine: MatchFields, query: string): number {
  const q = query.trim().toLowerCase();
  const fields = [medicine.name, medicine.brandName, medicine.genericName].map((f) => f.toLowerCase());
  if (fields.some((f) => f === q)) return 0;
  if (fields.some((f) => f.startsWith(q))) return 1;
  if (fields.some((f) => f.split(/[\s()+/-]+/).some((word) => word.startsWith(q)))) return 2;
  return 3;
}

/** Which field matched, so the UI can explain why a result appeared. */
export function matchedField(medicine: MatchFields, query: string): 'name' | 'brand' | 'generic' {
  const q = query.trim().toLowerCase();
  if (medicine.brandName.toLowerCase().includes(q)) return 'brand';
  if (medicine.genericName.toLowerCase().includes(q)) return 'generic';
  return 'name';
}
