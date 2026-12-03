export interface InventoryItem {
  id: number;
  pharmacyId: number;
  medicationId: number;
  quantity: number;
  priceXaf: number;
  status: 'available' | 'low' | 'out_of_stock' | string;
  updatedAt: string;
  medicationName: string;
  genericName: string;
  category: string;
  dosage: string;
  form?: string;
  manufacturer?: string;
  description?: string;
  requiresPrescription: boolean;
}

export interface Pharmacy {
  id: number;
  name: string;
  city: string;
  district: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  isVerified: boolean;
  isOnDuty: boolean;
  dutyHours: string;
  ownerUid: string | null;
  imageUrl: string;
  createdAt: string;
  inventory: InventoryItem[];
}

export interface MedicationSearchHit {
  inventoryId: number;
  quantity: number;
  priceXaf: number;
  status: string;
  updatedAt: string;
  medicationId: number;
  medicationName: string;
  genericName: string;
  category: string;
  dosage: string;
  form?: string;
  manufacturer?: string;
  description?: string;
  requiresPrescription: boolean;
  pharmacyId: number;
  pharmacyName: string;
  city: string;
  district: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  isOnDuty: boolean;
  dutyHours: string;
}

export interface CatalogProduct {
  medicationId: number;
  name: string;
  genericName: string;
  category: string;
  dosage: string;
  form: string;
  manufacturer: string;
  description: string;
  requiresPrescription: boolean;
  minPriceXaf: number;
  maxPriceXaf: number;
  totalQuantity: number;
  availablePharmaciesCount: number;
  onDutyAvailableCount: number;
  offers: MedicationSearchHit[];
}

export interface BasketItem {
  pharmacyId: number;
  pharmacyName: string;
  medicationId: number;
  medicationName: string;
  dosage: string;
  unitPriceXaf: number;
  quantity: number;
  maxQuantity: number;
  requiresPrescription?: boolean;
}

export interface PaymentRecord {
  id: number;
  pharmacyId: number;
  customerRequestId: number | null;
  prescriptionId: number | null;
  citizenUid: string | null;
  payerName: string;
  payerPhoneMasked: string;
  provider: 'MTN MoMo' | 'Airtel Money' | 'Espèces au comptoir' | string;
  transactionRef: string;
  amountXaf: number;
  paymentStatus: 'authorized_escrow' | 'captured' | 'refunded' | 'pending_counter' | string;
  pharmacyControlNote: string;
  controlledBy: string | null;
  createdAt: string;
  pharmacyName?: string;
}

export interface PharmacyCustomer {
  id: number;
  pharmacyId: number;
  citizenUid: string | null;
  fullName: string;
  phone: string;
  district: string;
  clinicalNotes: string;
  totalOrders: number;
  totalSpentXaf: number;
  lastVisitAt: string;
}

export interface ProcurementOrder {
  id: number;
  pharmacyId: number;
  medicationId: number | null;
  medicationName: string;
  supplierName: string;
  quantityOrdered: number;
  unitCostXaf: number;
  totalCostXaf: number;
  expectedDate: string;
  priority: string;
  status: 'planned' | 'ordered' | 'received' | 'cancelled' | string;
  notes: string;
  createdAt: string;
}

export interface Prescription {
  id: number;
  pharmacyId: number;
  citizenUid?: string | null;
  citizenName: string;
  citizenPhone: string;
  deliveryMode: string;
  deliveryAddress: string;
  medicationsList: string;
  urgency: string;
  attachmentName: string;
  status: 'pending' | 'preparing' | 'ready' | 'completed' | 'rejected' | string;
  pharmacyNotes: string;
  estimatedTotalXaf: number;
  rxCode?: string;
  pathologyCategory?: string;
  insurerId?: number | null;
  insurerName?: string;
  insuranceMemberNumber?: string;
  insuranceStatus?: string;
  coveredAmountXaf?: number;
  scannedAt?: string | null;
  scannedByPharmacyId?: number | null;
  createdAt: string;
  pharmacyName?: string;
  city?: string;
}

export interface DutyCalendar {
  id: number;
  title: string;
  city: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  summary: string;
  publishedBy: string;
  isPublished: boolean;
  createdAt: string;
}

export interface DutyShift {
  id: number;
  pharmacyId: number;
  startDate: string;
  endDate: string;
  shiftType: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  notes: string;
  validatedBy: string | null;
  createdAt?: string;
  pharmacyName?: string;
  city?: string;
  district?: string;
  address?: string;
  phone?: string;
  dutyHours?: string;
  isOnDuty?: boolean;
}

export interface CustomerRequest {
  id: number;
  pharmacyId: number;
  medicationId?: number | null;
  citizenUid: string | null;
  citizenName: string;
  citizenPhone: string;
  medicationName: string;
  quantityRequested: number;
  unitPriceXaf?: number;
  totalXaf?: number;
  deliveryMode?: string;
  note: string;
  status: 'pending' | 'confirmed' | 'unavailable' | 'completed' | string;
  pharmacyReply: string;
  createdAt: string;
  pharmacyName?: string;
  city?: string;
}

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  role: 'citizen' | 'pharmacist' | 'doctor' | 'insurer' | 'ministry' | 'admin' | string;
  pharmacyId: number | null;
  insurerId?: number | null;
  doctorId?: number | null;
  createdAt: string;
}

export interface AppNotification {
  id: number;
  recipientUid: string | null;
  targetRole: string;
  pharmacyId: number | null;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface RouteInfo {
  coordinates: Array<[number, number]>;
  distanceMeters: number;
  durationSeconds: number;
  steps: string[];
  source: string;
}

export interface Doctor {
  id: number;
  fullName: string;
  category: 'Médecin de garde' | 'Généraliste' | 'Spécialiste' | string;
  specialty: string;
  city: string;
  district: string;
  hospitalOrClinic: string;
  phone: string;
  experienceYears: number;
  consultationFeeXaf: number;
  homeVisitAvailable: boolean;
  homeVisitFeeXaf: number;
  isOnDuty: boolean;
  isAvailableOnline: boolean;
  dutyHours: string;
  languages: string;
  bio: string;
  createdAt: string;
}

export interface MedicalConsultation {
  id: number;
  doctorId: number;
  citizenUid: string | null;
  patientName: string;
  patientPhone: string;
  city: string;
  district: string;
  consultationMode: string;
  urgencyLevel: string;
  symptoms: string;
  preferredSlot: string;
  paymentProvider: string;
  feeXaf: number;
  paymentRef: string;
  status: 'pending' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | string;
  doctorNotes: string;
  prescriptionSummary: string;
  rxCode?: string;
  pathologyCategory?: string;
  insurerId?: number | null;
  insurerName?: string;
  insuranceMemberNumber?: string;
  insuranceStatus?: string;
  coveredAmountXaf?: number;
  scannedAt?: string | null;
  scannedByPharmacyId?: number | null;
  createdAt: string;
  doctorName?: string;
  doctorCategory?: string;
  doctorSpecialty?: string;
  doctorPhone?: string;
  hospitalOrClinic?: string;
}

export interface HealthGuide {
  id: number;
  title: string;
  category: string;
  summary: string;
  guidanceSteps: string;
  warningSigns: string;
  recommendedSpecialty: string;
  createdAt: string;
}

export interface HealthFacility {
  id: number;
  name: string;
  facilityType: string;
  city: string;
  district: string;
  address: string;
  emergencyPhone: string;
  servicesSummary: string;
  isOpen24h: boolean;
  latitude: number;
  longitude: number;
  createdAt: string;
}

export interface HealthInsurer {
  id: number;
  name: string;
  shortName: string;
  insurerType: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  coverageRatePercent: number;
  annualCeilingXaf: number;
  coveredServices: string;
  partnerPharmaciesCount: number;
  isActive: boolean;
  createdAt: string;
}

export interface InsuranceClaim {
  id: number;
  insurerId: number;
  insurerName?: string;
  consultationId: number | null;
  prescriptionId: number | null;
  pharmacyId: number | null;
  pharmacyName?: string;
  doctorId: number | null;
  doctorName?: string;
  rxCode: string;
  sourceType: string;
  patientMaskedName: string;
  memberNumberMasked: string;
  city: string;
  pathologyCategory: string;
  medicationsSummary: string;
  totalAmountXaf: number;
  coverageRatePercent: number;
  coveredAmountXaf: number;
  patientCopayXaf: number;
  status: 'preview' | 'pre_approved' | 'validated' | 'rejected' | string;
  insurerNote: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface DiseaseMonthlyStat {
  id: number;
  monthKey: string;
  monthLabel: string;
  city: string;
  diseaseName: string;
  category: string;
  casesCount: number;
  consultationsCount: number;
  prescriptionsCount: number;
  avgTreatmentCostXaf: number;
  trendPercent: number;
  alertLevel: 'Faible' | 'Modéré' | 'Élevé' | string;
  preventionTip: string;
  updatedAt: string;
}

export interface PrescriptionScanLookupResult {
  found: boolean;
  rxCode: string;
  sourceKind: 'consultation' | 'prescription';
  sourceId: number;
  doctorName: string;
  doctorSpecialty: string;
  hospitalOrClinic: string;
  patientName: string;
  patientPhoneMasked: string;
  city: string;
  pathologyCategory: string;
  medicationsSummary: string;
  estimatedTotalXaf: number;
  insurer: HealthInsurer | null;
  insuranceMemberNumberMasked: string;
  insuranceStatus: string;
  coverageRatePercent: number;
  coveredAmountXaf: number;
  patientCopayXaf: number;
  alreadyScannedAt: string | null;
  alreadyScannedByPharmacyId: number | null;
  matchedInventory: Array<{
    medicationId: number;
    medicationName: string;
    dosage: string;
    quantity: number;
    priceXaf: number;
    status: string;
  }>;
}

export interface MedicationControl {
  id: number;
  medicationName: string;
  dci: string;
  batchNumber: string;
  manufacturer: string;
  distributor: string;
  therapeuticClass: string;
  controlStatus: 'conforme' | 'sous_surveillance' | 'rappel_lot' | 'faux_suspect' | string;
  reason: string;
  citiesAffected: string;
  pharmacyStockFrozen: boolean;
  inspectedBy: string;
  inspectedAt: string;
  createdAt: string;
}

export interface EpidemicAlert {
  id: number;
  diseaseName: string;
  category: string;
  city: string;
  department: string;
  alertLevel: 'Veille' | 'Vigilance' | 'Alerte Épidémique' | 'Riposte Active' | string;
  reportedCases: number;
  activeCases: number;
  hospitalizedCases: number;
  preventiveMeasures: string;
  recommendedStockAlert: string;
  coordinatorName: string;
  status: 'active' | 'contained' | 'resolved' | string;
  updatedAt: string;
  createdAt: string;
}

export interface PharmacovigilanceReport {
  id: number;
  ticketCode: string;
  reporterType: string;
  reporterName: string;
  reporterPhoneMasked: string;
  city: string;
  pharmacyOrSource: string;
  medicationName: string;
  batchNumber: string;
  severity: string;
  description: string;
  status: 'submitted' | 'under_review' | 'confirmed_recall' | 'dismissed' | string;
  ministryActionNote: string;
  reviewedBy: string | null;
  createdAt: string;
}

export interface HealthCorpsMember {
  id: number;
  branchName: string;
  category: string;
  titleOrRole: string;
  facilityName: string;
  city: string;
  district: string;
  phone: string;
  available24h: boolean;
  servicesOffered: string;
  isVerifiedByMinistry: boolean;
  createdAt: string;
}

export interface ClinicalProtocol {
  id: string;
  pathologyCategory: string;
  title: string;
  targetGroup: string;
  firstLinePrescription: string;
  dosageGuidance: string;
  contraindications: string;
  ministryReference: string;
}

export type ActivePortal =
  | 'citizen'
  | 'consultation'
  | 'catalog'
  | 'prescription'
  | 'calendar'
  | 'guides'
  | 'observatoire'
  | 'sante'
  | 'pro';
