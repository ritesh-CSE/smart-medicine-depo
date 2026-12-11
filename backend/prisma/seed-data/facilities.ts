/**
 * DEMO facilities.
 * All names are fictional and prefixed with "Demo". Coordinates are approximate
 * neighbourhood-level points in Ahmedabad, Gujarat, chosen only so that the map
 * and distance features have realistic spacing. Every record is stored with
 * is_demo = true and location_verified = false: these are NOT real facilities
 * and no address has been verified. Phone numbers use an obviously fake pattern.
 */
export interface FacilitySeed {
  key: string;
  name: string;
  area: string;
  pincode: string;
  latitude: number;
  longitude: number;
  status: 'APPROVED' | 'PENDING';
  ownerKey: string;
}

const city = 'Ahmedabad';
const state = 'Gujarat';
export const DEMO_CITY = { city, state };

export const pharmacies: (FacilitySeed & { is24x7: boolean; openingHours: string })[] = [
  { key: 'ph1', name: 'Demo CarePlus Pharmacy - Navrangpura', area: 'Navrangpura', pincode: '380009', latitude: 23.0365, longitude: 72.5611, status: 'APPROVED', ownerKey: 'pharmacy', is24x7: true, openingHours: 'Open 24 hours' },
  { key: 'ph2', name: 'Demo CarePlus Pharmacy - Satellite', area: 'Satellite', pincode: '380015', latitude: 23.0300, longitude: 72.5170, status: 'APPROVED', ownerKey: 'pharmacy', is24x7: false, openingHours: '08:00 - 23:00' },
  { key: 'ph3', name: 'Demo GreenCross Chemists - Vastrapur', area: 'Vastrapur', pincode: '380015', latitude: 23.0395, longitude: 72.5290, status: 'APPROVED', ownerKey: 'owner2', is24x7: false, openingHours: '09:00 - 22:00' },
  { key: 'ph4', name: 'Demo LifeLine Medicals - Maninagar', area: 'Maninagar', pincode: '380008', latitude: 22.9962, longitude: 72.6030, status: 'APPROVED', ownerKey: 'owner3', is24x7: true, openingHours: 'Open 24 hours' },
  { key: 'ph5', name: 'Demo WellCare Pharmacy - Bopal', area: 'Bopal', pincode: '380058', latitude: 23.0330, longitude: 72.4640, status: 'APPROVED', ownerKey: 'owner4', is24x7: false, openingHours: '08:30 - 22:30' },
  { key: 'ph6', name: 'Demo City Medico - Paldi', area: 'Paldi', pincode: '380007', latitude: 23.0120, longitude: 72.5610, status: 'APPROVED', ownerKey: 'owner2', is24x7: false, openingHours: '09:00 - 21:30' },
  { key: 'ph7', name: 'Demo HealthHub Pharmacy - Chandkheda', area: 'Chandkheda', pincode: '382424', latitude: 23.1090, longitude: 72.5850, status: 'APPROVED', ownerKey: 'owner5', is24x7: false, openingHours: '08:00 - 22:00' },
  { key: 'ph8', name: 'Demo MedPoint Chemists - Thaltej', area: 'Thaltej', pincode: '380059', latitude: 23.0500, longitude: 72.5090, status: 'APPROVED', ownerKey: 'owner3', is24x7: false, openingHours: '09:00 - 23:00' },
  { key: 'ph9', name: 'Demo Apex Pharmacy - Prahlad Nagar', area: 'Prahlad Nagar', pincode: '380015', latitude: 23.0120, longitude: 72.5070, status: 'APPROVED', ownerKey: 'owner4', is24x7: true, openingHours: 'Open 24 hours' },
  { key: 'ph10', name: 'Demo Sanjeevani Medicals - Naranpura', area: 'Naranpura', pincode: '380013', latitude: 23.0550, longitude: 72.5560, status: 'APPROVED', ownerKey: 'owner5', is24x7: false, openingHours: '08:00 - 21:00' },
  { key: 'ph11', name: 'Demo Specialty Rx - Ellisbridge', area: 'Ellisbridge', pincode: '380006', latitude: 23.0225, longitude: 72.5630, status: 'APPROVED', ownerKey: 'owner2', is24x7: false, openingHours: '10:00 - 20:00' },
  { key: 'ph12', name: 'Demo NewLeaf Pharmacy - Gota', area: 'Gota', pincode: '382481', latitude: 23.1010, longitude: 72.5410, status: 'PENDING', ownerKey: 'pharmacy', is24x7: false, openingHours: '09:00 - 21:00' },
];

export const hospitals: (FacilitySeed & { hasEmergencyDept: boolean })[] = [
  { key: 'h1', name: 'Demo City General Hospital', area: 'Ellisbridge', pincode: '380006', latitude: 23.0240, longitude: 72.5660, status: 'APPROVED', ownerKey: 'hospital', hasEmergencyDept: true },
  { key: 'h2', name: 'Demo Sunrise Multispeciality Hospital', area: 'Bodakdev', pincode: '380054', latitude: 23.0430, longitude: 72.5140, status: 'APPROVED', ownerKey: 'hosp2', hasEmergencyDept: true },
  { key: 'h3', name: 'Demo Riverside Medical Centre', area: 'Maninagar', pincode: '380008', latitude: 22.9990, longitude: 72.6000, status: 'APPROVED', ownerKey: 'hosp3', hasEmergencyDept: true },
  { key: 'h4', name: 'Demo Northside Hospital', area: 'Chandkheda', pincode: '382424', latitude: 23.1060, longitude: 72.5900, status: 'APPROVED', ownerKey: 'hosp2', hasEmergencyDept: true },
  { key: 'h5', name: 'Demo Westend Children & Maternity Hospital', area: 'Satellite', pincode: '380015', latitude: 23.0280, longitude: 72.5230, status: 'APPROVED', ownerKey: 'hospital', hasEmergencyDept: false },
  { key: 'h6', name: 'Demo Lakeview Hospital', area: 'Ghatlodia', pincode: '380061', latitude: 23.0640, longitude: 72.5420, status: 'PENDING', ownerKey: 'hosp3', hasEmergencyDept: true },
];

export const bloodBanks: (FacilitySeed & { is24x7: boolean; hospitalKey?: string })[] = [
  { key: 'b1', name: 'Demo Red Drop Blood Centre', area: 'Paldi', pincode: '380007', latitude: 23.0140, longitude: 72.5580, status: 'APPROVED', ownerKey: 'bloodbank', is24x7: true },
  { key: 'b2', name: 'Demo City General Hospital Blood Bank', area: 'Ellisbridge', pincode: '380006', latitude: 23.0245, longitude: 72.5668, status: 'APPROVED', ownerKey: 'hospital', is24x7: true, hospitalKey: 'h1' },
  { key: 'b3', name: 'Demo LifeStream Blood Bank', area: 'Naranpura', pincode: '380013', latitude: 23.0560, longitude: 72.5520, status: 'APPROVED', ownerKey: 'bb2', is24x7: false },
  { key: 'b4', name: 'Demo Sunrise Hospital Blood Bank', area: 'Bodakdev', pincode: '380054', latitude: 23.0435, longitude: 72.5148, status: 'APPROVED', ownerKey: 'hosp2', is24x7: true, hospitalKey: 'h2' },
  { key: 'b5', name: 'Demo East Zone Blood Centre', area: 'Maninagar', pincode: '380008', latitude: 22.9940, longitude: 72.6070, status: 'APPROVED', ownerKey: 'bloodbank', is24x7: false },
  { key: 'b6', name: 'Demo Hope Blood Bank', area: 'Bopal', pincode: '380058', latitude: 23.0350, longitude: 72.4680, status: 'PENDING', ownerKey: 'bb2', is24x7: false },
];

export const bedCategories = [
  { name: 'General', description: 'General ward beds', sortOrder: 1 },
  { name: 'Emergency', description: 'Emergency / casualty department beds', sortOrder: 2 },
  { name: 'ICU', description: 'Intensive care unit beds', sortOrder: 3 },
  { name: 'Pediatric', description: 'Paediatric ward beds', sortOrder: 4 },
  { name: 'Maternity', description: 'Maternity ward beds', sortOrder: 5 },
  { name: 'Isolation', description: 'Isolation / infectious disease beds', sortOrder: 6 },
];

export { city, state };
