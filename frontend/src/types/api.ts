/** Envelope returned by every backend endpoint. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorBody {
  success: false;
  error: { code: string; message: string; details?: unknown };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paged<T, M = PaginationMeta> {
  items: T[];
  meta: M;
}

export interface PlatformStats {
  medicines: number;
  approvedPharmacies: number;
  approvedHospitals: number;
  approvedBloodBanks: number;
  availableEmergencyBeds: number;
  generatedAt: string;
}

export type ComponentStatus = 'up' | 'down';

export interface HealthStatus {
  status: 'ok' | 'degraded';
  uptimeSeconds: number;
  timestamp: string;
  components: { api: ComponentStatus; database: ComponentStatus; mlService: ComponentStatus };
}

// ── Auth & users ──

export type Role = 'USER' | 'PHARMACY_OWNER' | 'HOSPITAL_OPERATOR' | 'BLOOD_BANK_OPERATOR' | 'ADMIN';
export type SelfRegistrationRole = Exclude<Role, 'ADMIN'>;

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  token: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: User;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
  role: SelfRegistrationRole;
}

// ── Facilities ──

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface FacilityBase {
  id: number;
  name: string;
  address: string;
  city: string;
  state?: string;
  pincode?: string;
  phone: string;
  email?: string | null;
  latitude: number;
  longitude: number;
  status: ApprovalStatus;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  isDemo: boolean;
  locationVerified: boolean;
  createdAt?: string;
}

export interface InventorySummary {
  totalItems: number;
  IN_STOCK: number;
  LOW_STOCK: number;
  OUT_OF_STOCK: number;
  UNVERIFIED_STALE: number;
}

export interface OwnedPharmacy extends FacilityBase {
  licenseNumber: string;
  is24x7: boolean;
  openingHours: string | null;
  inventorySummary: InventorySummary;
}

export type BloodGroup = 'A_POS' | 'A_NEG' | 'B_POS' | 'B_NEG' | 'AB_POS' | 'AB_NEG' | 'O_POS' | 'O_NEG';

export interface BloodInventoryRow {
  id: number;
  bloodGroup: BloodGroup;
  units: number;
  lastVerifiedAt: string;
  isStale: boolean;
}

export interface OwnedBloodBank extends FacilityBase {
  licenseNumber: string;
  is24x7: boolean;
  inventory: BloodInventoryRow[];
  totalUnits: number;
  staleGroups: number;
}

export interface BedRow {
  id: number;
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  lastUpdatedAt: string;
  isStale: boolean;
  category: { id: number; name: string; sortOrder: number };
}

export interface OwnedHospital extends FacilityBase {
  registrationNumber: string;
  emergencyPhone: string | null;
  hasEmergencyDept: boolean;
  beds: BedRow[];
  totals: { totalBeds: number; occupiedBeds: number; availableBeds: number };
}

export interface MyHospitalsResponse {
  hospitals: OwnedHospital[];
  bloodBanks: OwnedBloodBank[];
}

// ── User features ──

export interface FavoritePharmacy {
  id: number;
  createdAt: string;
  pharmacy: Pick<FacilityBase, 'id' | 'name' | 'address' | 'city' | 'phone' | 'latitude' | 'longitude' | 'status' | 'isDemo' | 'locationVerified'> & {
    is24x7: boolean;
    openingHours: string | null;
  };
}

export interface SearchHistoryItem {
  id: number;
  query: string;
  searchType: 'STANDARD' | 'RARE';
  resultsCount: number;
  createdAt: string;
  medicine: { id: number; name: string; genericName: string } | null;
}

export type NotificationType =
  | 'STOCK_UPDATED'
  | 'AVAILABILITY_CHANGED'
  | 'SHORTAGE_RISK'
  | 'APPROVAL_STATUS'
  | 'RESTOCK_NEEDED'
  | 'SYSTEM';

export interface AppNotification {
  id: number;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationMeta extends PaginationMeta {
  unreadCount: number;
}

// ── Admin ──

export type StatusCounts = Record<ApprovalStatus, number>;

export interface AdminDashboard {
  users: { total: number; inactive: number; byRole: Record<Role, number> };
  facilities: { pharmacies: StatusCounts; hospitals: StatusCounts; bloodBanks: StatusCounts };
  pendingApprovals: number;
  catalogue: { medicines: number; inventoryRows: number };
  recentAudit: {
    id: number;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
    actor: { id: number; name: string; role: Role } | null;
  }[];
}

// ── Phase 3: medicines, pharmacies, inventory ──

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNVERIFIED_STALE';
export type Freshness = 'FRESH' | 'AGING' | 'STALE';
export type DosageForm = 'TABLET' | 'CAPSULE' | 'SYRUP' | 'SUSPENSION' | 'INJECTION' | 'INHALER' | 'CREAM' | 'DROPS' | 'POWDER' | 'SPRAY' | 'OTHER';

export interface FreshnessConfig {
  freshHours: number;
  staleHours: number;
}

export interface StockFlags {
  status: StockStatus;
  freshness: Freshness;
  expired: boolean;
  expiringSoon: boolean;
}

export interface MedicineCategory {
  id: number;
  name: string;
  description: string | null;
  medicineCount: number;
}

export interface MedicineSummary {
  id: number;
  name: string;
  genericName: string;
  brandName: string;
  dosageForm: DosageForm;
  strength: string;
  manufacturer: string;
  requiresPrescription: boolean;
  isRare: boolean;
  isActive: boolean;
  description?: string | null;
  category: { id: number; name: string };
}

export type MedicineSuggestion = Pick<MedicineSummary, 'id' | 'name' | 'genericName' | 'brandName' | 'strength' | 'dosageForm' | 'isRare'>;

export interface MedicineDetail extends MedicineSummary {
  availability: {
    pharmaciesListing: number;
    IN_STOCK: number;
    LOW_STOCK: number;
    OUT_OF_STOCK: number;
    UNVERIFIED_STALE: number;
    priceRange: { min: number; max: number } | null;
    lastVerifiedAt: string | null;
  };
  sameGeneric: MedicineSummary[];
  sameGenericNotice: string;
}

export interface PublicPharmacy {
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string;
  email: string | null;
  openingHours: string | null;
  is24x7: boolean;
  status: ApprovalStatus;
  isDemo: boolean;
  locationVerified: boolean;
  distanceKm?: number | null;
}

export interface SearchResult extends StockFlags {
  inventoryId: number;
  medicine: Pick<MedicineSummary, 'id' | 'name' | 'genericName' | 'brandName' | 'strength' | 'dosageForm' | 'isRare' | 'requiresPrescription' | 'category'>;
  pharmacy: PublicPharmacy;
  price: number;
  quantity: number | null;
  lastReportedQuantity: number;
  quantityConfirmed: boolean;
  lastVerifiedAt: string;
  expiryDate: string | null;
  distanceKm: number | null;
  matchedOn: 'name' | 'brand' | 'generic';
}

export interface SearchMeta extends PaginationMeta {
  matchedMedicines: number;
  facets: Record<StockStatus, number>;
  freshness: FreshnessConfig;
  generatedAt: string;
}

export type SearchSort = 'relevance' | 'price_asc' | 'price_desc' | 'distance' | 'freshness';

export interface SearchParams {
  q?: string;
  medicineId?: number;
  categoryId?: number;
  status?: string;
  inStockOnly?: boolean;
  rareOnly?: boolean;
  minPrice?: number;
  maxPrice?: number;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  sort?: SearchSort;
  page?: number;
  pageSize?: number;
}

export interface PharmacyInventoryItem extends StockFlags {
  id: number;
  quantity: number;
  price: number;
  isAvailable: boolean;
  lastVerifiedAt: string;
  expiryDate: string | null;
  quantityConfirmed: boolean;
  medicine: Pick<MedicineSummary, 'id' | 'name' | 'genericName' | 'strength' | 'dosageForm' | 'isRare' | 'requiresPrescription'>;
}

export interface PharmacyDetail extends PublicPharmacy {
  isFavorite: boolean;
  freshness: FreshnessConfig;
  inventory: PharmacyInventoryItem[];
}

export interface OwnerInventoryItem extends StockFlags {
  id: number;
  pharmacyId: number;
  quantity: number;
  price: number;
  batchNumber: string | null;
  expiryDate: string | null;
  isAvailable: boolean;
  lowStockThreshold: number;
  lastVerifiedAt: string;
  updatedAt: string;
  updatedBy: { id: number; name: string } | null;
  medicine: Pick<MedicineSummary, 'id' | 'name' | 'genericName' | 'brandName' | 'strength' | 'dosageForm' | 'isRare' | 'category'>;
}

export interface OwnerInventoryMeta {
  summary: InventorySummary;
  freshness: FreshnessConfig;
}

export interface InventoryPayload {
  quantity: number;
  price: number;
  batchNumber: string | null;
  expiryDate: string | null;
  isAvailable: boolean;
  lowStockThreshold: number;
  note?: string;
}

export type InventoryChangeType =
  | 'CREATED'
  | 'RESTOCK'
  | 'QUANTITY_ADJUSTMENT'
  | 'PRICE_CHANGE'
  | 'BATCH_UPDATE'
  | 'MARKED_UNAVAILABLE'
  | 'MARKED_AVAILABLE'
  | 'VERIFIED';

export interface InventoryHistoryItem {
  id: number;
  inventoryId: number | null;
  changeType: InventoryChangeType;
  previousQuantity: number | null;
  newQuantity: number;
  previousPrice: number | null;
  newPrice: number | null;
  note: string | null;
  createdAt: string;
  medicine: { id: number; name: string; strength: string };
  changedBy: { id: number; name: string } | null;
}

export interface PharmacyAnalytics {
  stockSummary: InventorySummary;
  expiringSoon: number;
  recentChanges: number;
  window: { days: number; from: string; to: string };
  demandIsSynthetic: boolean;
  dailyDemand: { date: string; unitsDemanded: number; unitsSold: number; restocked: number; stockouts: number }[];
  topMedicines: { medicineId: number; name: string; unitsSold: number; unitsDemanded: number }[];
  searchInterest: { medicineId: number; name: string; searches: number }[];
}

export interface PharmacyPayload {
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string;
  email?: string | null;
  openingHours?: string | null;
  is24x7: boolean;
  licenseNumber?: string;
}

export interface MedicinePayload {
  name: string;
  genericName: string;
  brandName: string;
  categoryId: number;
  dosageForm: DosageForm;
  strength: string;
  manufacturer: string;
  requiresPrescription: boolean;
  isRare: boolean;
  description?: string | null;
  isActive: boolean;
}

// ── Phase 4: locator ──

export type FacilityType = 'pharmacy' | 'hospital' | 'blood_bank';

export interface NearbyFacility {
  type: FacilityType;
  id: number;
  name: string;
  address: string;
  city: string;
  phone: string;
  latitude: number;
  longitude: number;
  isDemo: boolean;
  locationVerified: boolean;
  distanceKm: number;
  is24x7?: boolean;
  openingHours?: string | null;
  hasEmergencyDept?: boolean;
  emergencyPhone?: string | null;
}

export interface NearbyMeta {
  origin: { latitude: number; longitude: number };
  radiusKm: number;
  counts: Record<FacilityType, number>;
  total: number;
  truncated: boolean;
  distanceNote: string;
}

export interface RareMedicineListItem {
  id: number;
  name: string;
  genericName: string;
  strength: string;
  dosageForm: DosageForm;
  requiresPrescription: boolean;
  category: { id: number; name: string };
  pharmaciesListing: number;
  availableAt: number;
  unverifiedAt: number;
}

export interface RareResultRow extends StockFlags {
  inventoryId: number;
  pharmacy: PublicPharmacy;
  price: number;
  quantity: number | null;
  quantityConfirmed: boolean;
  lastVerifiedAt: string;
  distanceKm: number | null;
}

export interface RareLocatorResponse {
  medicine: Pick<MedicineSummary, 'id' | 'name' | 'genericName' | 'brandName' | 'strength' | 'dosageForm' | 'isRare' | 'requiresPrescription' | 'isActive' | 'manufacturer' | 'category'>;
  summary: {
    pharmaciesListing: number;
    available: number;
    unverified: number;
    outOfStock: number;
    nearestAvailable: { pharmacyId: number; name: string; distanceKm: number } | null;
    bands: { withinKm: number | null; available: number }[] | null;
  };
  results: RareResultRow[];
  freshness: FreshnessConfig;
  guidance: string[];
  substitutionPolicy: string;
}

// ── Phase 5: blood and beds ──

export type BloodStatus = 'AVAILABLE' | 'LOW' | 'NONE' | 'UNVERIFIED_STALE';
export type BedStatus = 'AVAILABLE' | 'FULL' | 'UNVERIFIED_STALE';

export interface PublicBloodBank {
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string;
  email: string | null;
  is24x7: boolean;
  status: ApprovalStatus;
  isDemo: boolean;
  locationVerified: boolean;
  hospital: { id: number; name: string } | null;
}

export interface BloodSearchResult {
  inventoryId: number;
  bloodGroup: BloodGroup;
  status: BloodStatus;
  units: number | null;
  unitsConfirmed: boolean;
  lastVerifiedAt: string;
  bloodBank: PublicBloodBank;
  distanceKm: number | null;
}

export interface BloodSearchMeta {
  total: number;
  counts: Record<BloodStatus, number>;
  config: { staleHours: number; lowUnits: number };
  generatedAt: string;
  disclaimer: string;
  groupNotice: string;
}

export type BloodGroupRow =
  | { bloodGroup: BloodGroup; reported: false; status: null; units: null; lastVerifiedAt: null }
  | { bloodGroup: BloodGroup; reported: true; id: number; status: BloodStatus; units: number | null; lastVerifiedAt: string; updatedBy?: { id: number; name: string } | null };

export interface BloodBankDetail extends PublicBloodBank {
  canManage: boolean;
  inventory: BloodGroupRow[];
  config: { staleHours: number; lowUnits: number };
  disclaimer: string;
}

export interface BloodHistoryItem {
  id: number;
  bloodGroup: BloodGroup;
  previousUnits: number;
  newUnits: number;
  note: string | null;
  createdAt: string;
  changedBy: { id: number; name: string } | null;
}

export interface BedCategory {
  id: number;
  name: string;
  description: string | null;
}

export interface PublicHospital {
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string;
  emergencyPhone: string | null;
  email: string | null;
  hasEmergencyDept: boolean;
  status: ApprovalStatus;
  isDemo: boolean;
  locationVerified: boolean;
}

export interface BedSearchResult {
  bedId: number;
  category: { id: number; name: string };
  status: BedStatus;
  availableBeds: number | null;
  totalBeds: number;
  countConfirmed: boolean;
  lastUpdatedAt: string;
  hospital: PublicHospital;
  distanceKm: number | null;
}

export interface BedSearchMeta {
  total: number;
  counts: Record<BedStatus, number>;
  config: { staleHours: number };
  generatedAt: string;
  disclaimer: string;
}

export interface HospitalBedDetail {
  id: number;
  totalBeds: number;
  occupiedBeds: number | null;
  availableBeds: number | null;
  lastUpdatedAt: string;
  status: BedStatus;
  category: { id: number; name: string; sortOrder: number };
  updatedBy?: { id: number; name: string } | null;
}

export interface HospitalDetail extends PublicHospital {
  canManage: boolean;
  beds: HospitalBedDetail[];
  bloodBanks: { id: number; name: string }[];
  config: { staleHours: number };
  disclaimer: string;
}

export interface BedHistoryItem {
  id: number;
  previousTotal: number;
  previousOccupied: number;
  previousAvailable: number;
  newTotal: number;
  newOccupied: number;
  newAvailable: number;
  note: string | null;
  createdAt: string;
  category: { id: number; name: string };
  changedBy: { id: number; name: string } | null;
}

export interface FacilityPayload {
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string;
  email?: string | null;
}

// ── Phase 6: shortage prediction ──

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type RestockUrgency = 'NONE' | 'ROUTINE' | 'SOON' | 'IMMEDIATE';

export interface PredictionFactor {
  feature: string;
  label: string;
  value: number;
  direction: 'increases' | 'decreases';
  weight: number;
  description: string;
}

export interface SimilarPattern {
  pharmacyId: number;
  medicineId: number;
  windowEnd: string;
  meanDailyDemand: number;
  stockoutFollowed: boolean;
  distance: number;
  medicineName?: string;
  pharmacyName?: string;
}

export interface ShortagePrediction {
  id: number;
  riskLevel: RiskLevel;
  probability: number;
  forecastWindowDays: number;
  restockUrgency: RestockUrgency;
  contributingFactors: PredictionFactor[];
  inputFeatures: {
    features: Record<string, number>;
    baseline: { name: string; score: number; predictsShortage: boolean };
    similar?: { neighbours: SimilarPattern[]; stockoutShare: number | null; windowDays: number; lookbackDays: number } | null;
  };
  modelName: string;
  modelVersion: string;
  createdAt: string;
  medicine: { id: number; name: string; genericName: string; strength: string; isRare: boolean };
  pharmacy: { id: number; name: string; city: string } | null;
}

export interface PredictionListMeta extends PaginationMeta {
  counts: Record<RiskLevel, number>;
  lastRunAt: string | null;
  disclaimer: string;
}

export interface ModelMetrics {
  rocAuc: number;
  prAuc: number;
  precision: number;
  recall: number;
  f1: number;
  brier: number;
  threshold: number;
  confusion: { tn: number; fp: number; fn: number; tp: number };
}

export interface ModelInfo {
  modelName: string;
  modelVersion: string;
  trainedAt: string;
  forecastWindowDays: number;
  dataset: { rows: number; series: number; trainRows: number; testRows: number; testFrom: string; positiveRateTrain: number; positiveRateTest: number; syntheticShare: number };
  randomForest: ModelMetrics;
  baseline: ModelMetrics & { name: string };
  featureImportances: { feature: string; importance: number }[];
  riskThresholds: { medium: number; high: number };
}

export type ModelStatus =
  | { available: true; health: { modelLoaded: boolean; modelVersion: string | null; forecastWindowDays: number }; info: ModelInfo; disclaimer: string }
  | { available: false; message: string; disclaimer: string };

export interface PharmacyRunResult {
  pharmacyId: number;
  created: number;
  counts: Record<RiskLevel, number>;
  skipped: { medicineId: number; reason: string }[];
  errors: { medicineId: number; reason: string }[];
}

export interface PredictionOverview {
  counts: Record<RiskLevel, number>;
  top: ShortagePrediction[];
  medicinesAtRisk: { medicineId: number; name: string; pharmacies: number }[];
  disclaimer: string;
}

// ── Phase 7: admin operations ──

export type FacilityKind = 'pharmacy' | 'hospital' | 'blood_bank';

export interface AdminFacility {
  type: FacilityKind;
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string | null;
  latitude: number;
  longitude: number;
  status: ApprovalStatus;
  rejectionReason: string | null;
  reviewedAt: string | null;
  isDemo: boolean;
  locationVerified: boolean;
  createdAt: string;
  updatedAt: string;
  identifier: { label: string; value: string };
  owner: { id: number; name: string; email: string; phone: string | null; isActive: boolean };
  reviewedBy: { id: number; name: string } | null;
  allowedTransitions?: ApprovalStatus[];
}

export interface AdminFacilityMeta extends PaginationMeta {
  pendingByType: Record<FacilityKind, number>;
}

export interface AuditLogEntry {
  id: number;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  ipAddress: string | null;
  createdAt: string;
  actor: { id: number; name: string; role: Role } | null;
}

export interface AuditFacets {
  actions: { value: string; count: number }[];
  entityTypes: { value: string; count: number }[];
}
