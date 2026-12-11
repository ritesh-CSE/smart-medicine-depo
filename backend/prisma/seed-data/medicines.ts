import type { DosageForm } from '@prisma/client';

/**
 * DEMO medicine catalogue.
 * Generic names and strengths are real pharmaceutical compounds; BRAND NAMES AND
 * MANUFACTURERS ARE FICTIONAL so that no real company or product is misrepresented.
 * `popularity` (expected units/day at a typical pharmacy) and `basePrice` (INR)
 * only drive the synthetic demand simulation in seed.ts.
 */
export interface MedicineSeed {
  name: string;
  genericName: string;
  brandName: string;
  category: string;
  dosageForm: DosageForm;
  strength: string;
  manufacturer: string;
  requiresPrescription: boolean;
  isRare: boolean;
  description: string;
  popularity: number;
  basePrice: number;
  /** Months with elevated demand (1-12), e.g. monsoon fevers or winter respiratory illness */
  peakMonths?: number[];
}

export const categories: { name: string; description: string }[] = [
  { name: 'Analgesic & Antipyretic', description: 'Pain relief and fever reduction' },
  { name: 'Antibiotic', description: 'Antibacterial agents' },
  { name: 'Antidiabetic', description: 'Blood glucose management' },
  { name: 'Cardiovascular', description: 'Blood pressure and lipid management' },
  { name: 'Gastrointestinal', description: 'Acid suppression and digestive health' },
  { name: 'Respiratory & Allergy', description: 'Asthma, allergy and airway medicines' },
  { name: 'Endocrine', description: 'Hormone replacement and endocrine disorders' },
  { name: 'Rehydration', description: 'Oral rehydration and electrolyte replacement' },
  { name: 'Antifungal', description: 'Systemic antifungal agents' },
  { name: 'Immunology', description: 'Immunomodulators and biologics' },
  { name: 'Neurology & Neuromuscular', description: 'Neuromuscular and neurological disorders' },
  { name: 'Haematology & Oncology', description: 'Blood disorders and oncology support' },
  { name: 'Critical Care', description: 'Hospital and emergency use medicines' },
];

const monsoon = [7, 8, 9];
const winter = [11, 12, 1, 2];

export const medicines: MedicineSeed[] = [
  // ── Common medicines ──
  { name: 'Calpar 500 Tablet', genericName: 'Paracetamol', brandName: 'Calpar 500', category: 'Analgesic & Antipyretic', dosageForm: 'TABLET', strength: '500 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: false, isRare: false, description: 'Paracetamol tablet used for fever and mild to moderate pain.', popularity: 28, basePrice: 18, peakMonths: [...monsoon, ...winter] },
  { name: 'Feverex 650 Tablet', genericName: 'Paracetamol', brandName: 'Feverex 650', category: 'Analgesic & Antipyretic', dosageForm: 'TABLET', strength: '650 mg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: false, isRare: false, description: 'Higher-strength paracetamol tablet for fever and pain.', popularity: 24, basePrice: 32, peakMonths: [...monsoon, ...winter] },
  { name: 'Paramol Suspension', genericName: 'Paracetamol', brandName: 'Paramol Syrup', category: 'Analgesic & Antipyretic', dosageForm: 'SUSPENSION', strength: '250 mg/5 ml', manufacturer: 'Demo Healthcare Labs', requiresPrescription: false, isRare: false, description: 'Paediatric paracetamol oral suspension.', popularity: 9, basePrice: 45, peakMonths: [...monsoon, ...winter] },
  { name: 'Ibuflam 400 Tablet', genericName: 'Ibuprofen', brandName: 'Ibuflam 400', category: 'Analgesic & Antipyretic', dosageForm: 'TABLET', strength: '400 mg', manufacturer: 'Mock Therapeutics (Demo)', requiresPrescription: false, isRare: false, description: 'NSAID used for pain, inflammation and fever.', popularity: 12, basePrice: 22 },
  { name: 'Amoxicure 500 Capsule', genericName: 'Amoxicillin', brandName: 'Amoxicure 500', category: 'Antibiotic', dosageForm: 'CAPSULE', strength: '500 mg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: true, isRare: false, description: 'Penicillin-class antibiotic.', popularity: 10, basePrice: 85, peakMonths: winter },
  { name: 'Clavamox 625 Tablet', genericName: 'Amoxicillin + Clavulanic Acid', brandName: 'Clavamox 625', category: 'Antibiotic', dosageForm: 'TABLET', strength: '500 mg/125 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: true, isRare: false, description: 'Combination antibiotic with beta-lactamase inhibitor.', popularity: 8, basePrice: 190, peakMonths: winter },
  { name: 'Azitrex 500 Tablet', genericName: 'Azithromycin', brandName: 'Azitrex 500', category: 'Antibiotic', dosageForm: 'TABLET', strength: '500 mg', manufacturer: 'Mock Therapeutics (Demo)', requiresPrescription: true, isRare: false, description: 'Macrolide antibiotic.', popularity: 9, basePrice: 110, peakMonths: [...monsoon, ...winter] },
  { name: 'Glucomet 500 Tablet', genericName: 'Metformin', brandName: 'Glucomet 500', category: 'Antidiabetic', dosageForm: 'TABLET', strength: '500 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: true, isRare: false, description: 'Biguanide for type 2 diabetes.', popularity: 20, basePrice: 35 },
  { name: 'Metfor XR 1000 Tablet', genericName: 'Metformin', brandName: 'Metfor XR 1000', category: 'Antidiabetic', dosageForm: 'TABLET', strength: '1000 mg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: true, isRare: false, description: 'Extended-release metformin.', popularity: 11, basePrice: 78 },
  { name: 'Glarin Injection', genericName: 'Insulin Glargine', brandName: 'Glarin', category: 'Antidiabetic', dosageForm: 'INJECTION', strength: '100 IU/ml', manufacturer: 'Mock Biologics (Demo)', requiresPrescription: true, isRare: false, description: 'Long-acting basal insulin (cold-chain product).', popularity: 3, basePrice: 720 },
  { name: 'Atorvas 10 Tablet', genericName: 'Atorvastatin', brandName: 'Atorvas 10', category: 'Cardiovascular', dosageForm: 'TABLET', strength: '10 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: true, isRare: false, description: 'Statin for lipid management.', popularity: 14, basePrice: 95 },
  { name: 'Amlopress 5 Tablet', genericName: 'Amlodipine', brandName: 'Amlopress 5', category: 'Cardiovascular', dosageForm: 'TABLET', strength: '5 mg', manufacturer: 'Mock Therapeutics (Demo)', requiresPrescription: true, isRare: false, description: 'Calcium-channel blocker for hypertension.', popularity: 15, basePrice: 40 },
  { name: 'Losacard 50 Tablet', genericName: 'Losartan', brandName: 'Losacard 50', category: 'Cardiovascular', dosageForm: 'TABLET', strength: '50 mg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: true, isRare: false, description: 'Angiotensin II receptor blocker.', popularity: 10, basePrice: 65 },
  { name: 'Pantozole 40 Tablet', genericName: 'Pantoprazole', brandName: 'Pantozole 40', category: 'Gastrointestinal', dosageForm: 'TABLET', strength: '40 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: true, isRare: false, description: 'Proton-pump inhibitor.', popularity: 18, basePrice: 98 },
  { name: 'Omecap 20 Capsule', genericName: 'Omeprazole', brandName: 'Omecap 20', category: 'Gastrointestinal', dosageForm: 'CAPSULE', strength: '20 mg', manufacturer: 'Mock Therapeutics (Demo)', requiresPrescription: true, isRare: false, description: 'Proton-pump inhibitor.', popularity: 12, basePrice: 55 },
  { name: 'Cetrimax 10 Tablet', genericName: 'Cetirizine', brandName: 'Cetrimax 10', category: 'Respiratory & Allergy', dosageForm: 'TABLET', strength: '10 mg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: false, isRare: false, description: 'Second-generation antihistamine.', popularity: 13, basePrice: 20, peakMonths: [3, 4, ...winter] },
  { name: 'Monteluk 10 Tablet', genericName: 'Montelukast', brandName: 'Monteluk 10', category: 'Respiratory & Allergy', dosageForm: 'TABLET', strength: '10 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: true, isRare: false, description: 'Leukotriene receptor antagonist.', popularity: 7, basePrice: 150, peakMonths: winter },
  { name: 'Breathezy Inhaler', genericName: 'Salbutamol', brandName: 'Breathezy', category: 'Respiratory & Allergy', dosageForm: 'INHALER', strength: '100 mcg/dose', manufacturer: 'Mock Therapeutics (Demo)', requiresPrescription: true, isRare: false, description: 'Short-acting bronchodilator metered-dose inhaler.', popularity: 4, basePrice: 160, peakMonths: winter },
  { name: 'Thyrocal 50 Tablet', genericName: 'Levothyroxine', brandName: 'Thyrocal 50', category: 'Endocrine', dosageForm: 'TABLET', strength: '50 mcg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: true, isRare: false, description: 'Thyroid hormone replacement.', popularity: 11, basePrice: 120 },
  { name: 'Hydrasol ORS Powder', genericName: 'Oral Rehydration Salts', brandName: 'Hydrasol ORS', category: 'Rehydration', dosageForm: 'POWDER', strength: '20.5 g sachet', manufacturer: 'Demo Healthcare Labs', requiresPrescription: false, isRare: false, description: 'WHO-formula oral rehydration salts.', popularity: 14, basePrice: 22, peakMonths: [4, 5, 6, ...monsoon] },

  // ── Rare / difficult-to-find medicines ──
  { name: 'Amphoshield Liposomal 50 mg Injection', genericName: 'Amphotericin B (Liposomal)', brandName: 'Amphoshield', category: 'Antifungal', dosageForm: 'INJECTION', strength: '50 mg', manufacturer: 'Mock Biologics (Demo)', requiresPrescription: true, isRare: true, description: 'Liposomal antifungal for serious systemic fungal infections. Hospital use.', popularity: 0.6, basePrice: 6800 },
  { name: 'LipoAmB 50 mg Injection', genericName: 'Amphotericin B (Liposomal)', brandName: 'LipoAmB', category: 'Antifungal', dosageForm: 'INJECTION', strength: '50 mg', manufacturer: 'Sample Biotech (Demo)', requiresPrescription: true, isRare: true, description: 'Liposomal amphotericin B, alternative brand of the same generic.', popularity: 0.5, basePrice: 6300 },
  { name: 'Tocimab 400 mg Injection', genericName: 'Tocilizumab', brandName: 'Tocimab', category: 'Immunology', dosageForm: 'INJECTION', strength: '400 mg/20 ml', manufacturer: 'Mock Biologics (Demo)', requiresPrescription: true, isRare: true, description: 'IL-6 receptor monoclonal antibody. Specialist prescription only.', popularity: 0.3, basePrice: 38000 },
  { name: 'Myostig 60 Tablet', genericName: 'Pyridostigmine', brandName: 'Myostig 60', category: 'Neurology & Neuromuscular', dosageForm: 'TABLET', strength: '60 mg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: true, isRare: true, description: 'Cholinesterase inhibitor used in myasthenia gravis.', popularity: 1.2, basePrice: 260 },
  { name: 'Neostiga 60 Tablet', genericName: 'Pyridostigmine', brandName: 'Neostiga 60', category: 'Neurology & Neuromuscular', dosageForm: 'TABLET', strength: '60 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: true, isRare: true, description: 'Pyridostigmine, alternative brand of the same generic.', popularity: 0.9, basePrice: 240 },
  { name: 'Dantrol IV 20 mg Injection', genericName: 'Dantrolene Sodium', brandName: 'Dantrol IV', category: 'Critical Care', dosageForm: 'INJECTION', strength: '20 mg', manufacturer: 'Mock Biologics (Demo)', requiresPrescription: true, isRare: true, description: 'Used in management of malignant hyperthermia. Hospital use.', popularity: 0.2, basePrice: 4200 },
  { name: 'Penimine 250 Capsule', genericName: 'D-Penicillamine', brandName: 'Penimine 250', category: 'Neurology & Neuromuscular', dosageForm: 'CAPSULE', strength: '250 mg', manufacturer: 'Sample Pharma Pvt (Demo)', requiresPrescription: true, isRare: true, description: 'Chelating agent used in Wilson disease.', popularity: 0.5, basePrice: 540 },
  { name: 'Fludrocort 0.1 Tablet', genericName: 'Fludrocortisone', brandName: 'Fludrocort 0.1', category: 'Endocrine', dosageForm: 'TABLET', strength: '0.1 mg', manufacturer: 'Demo Healthcare Labs', requiresPrescription: true, isRare: true, description: 'Mineralocorticoid used in adrenal insufficiency.', popularity: 0.8, basePrice: 180 },
  { name: 'Hydroxa 500 Capsule', genericName: 'Hydroxyurea', brandName: 'Hydroxa 500', category: 'Haematology & Oncology', dosageForm: 'CAPSULE', strength: '500 mg', manufacturer: 'Mock Therapeutics (Demo)', requiresPrescription: true, isRare: true, description: 'Used in sickle cell disease and certain myeloproliferative disorders.', popularity: 1.0, basePrice: 320 },
  { name: 'Octrelin 100 mcg Injection', genericName: 'Octreotide', brandName: 'Octrelin', category: 'Endocrine', dosageForm: 'INJECTION', strength: '100 mcg/ml', manufacturer: 'Mock Biologics (Demo)', requiresPrescription: true, isRare: true, description: 'Somatostatin analogue. Specialist use.', popularity: 0.4, basePrice: 950 },
  { name: 'Desmospray Nasal Spray', genericName: 'Desmopressin', brandName: 'Desmospray', category: 'Endocrine', dosageForm: 'SPRAY', strength: '10 mcg/dose', manufacturer: 'Sample Biotech (Demo)', requiresPrescription: true, isRare: true, description: 'Synthetic vasopressin analogue nasal spray.', popularity: 0.4, basePrice: 1450 },
];
