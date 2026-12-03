import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Citoyen'),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('citizen'), // 'citizen' | 'pharmacist' | 'doctor' | 'insurer' | 'ministry' | 'admin'
  pharmacyId: integer('pharmacy_id'),
  insurerId: integer('insurer_id'),
  doctorId: integer('doctor_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pharmacies = pgTable('pharmacies', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  district: text('district').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  isVerified: boolean('is_verified').notNull().default(true),
  isOnDuty: boolean('is_on_duty').notNull().default(false),
  dutyHours: text('duty_hours').notNull().default('07h30 - 20h00'),
  ownerUid: text('owner_uid'),
  imageUrl: text('image_url').notNull().default('/src/assets/images/hero_pharmacy_congo_1796140409409.jpg'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medications = pgTable('medications', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  genericName: text('generic_name').notNull(),
  category: text('category').notNull(),
  dosage: text('dosage').notNull(),
  form: text('form').notNull().default('Comprimés'),
  manufacturer: text('manufacturer').notNull().default('Laboratoire agréé'),
  description: text('description').notNull().default(''),
  requiresPrescription: boolean('requires_prescription').notNull().default(false),
});

export const pharmacyInventory = pgTable('pharmacy_inventory', {
  id: serial('id').primaryKey(),
  pharmacyId: integer('pharmacy_id')
    .references(() => pharmacies.id, { onDelete: 'cascade' })
    .notNull(),
  medicationId: integer('medication_id')
    .references(() => medications.id, { onDelete: 'cascade' })
    .notNull(),
  quantity: integer('quantity').notNull().default(0),
  priceXaf: integer('price_xaf').notNull().default(0),
  status: text('status').notNull().default('available'), // 'available' | 'low' | 'out_of_stock'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dutyShifts = pgTable('duty_shifts', {
  id: serial('id').primaryKey(),
  pharmacyId: integer('pharmacy_id')
    .references(() => pharmacies.id, { onDelete: 'cascade' })
    .notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  shiftType: text('shift_type').notNull(),
  status: text('status').notNull().default('pending'),
  notes: text('notes').notNull().default(''),
  validatedBy: text('validated_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dutyCalendars = pgTable('duty_calendars', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  city: text('city').notNull(),
  periodLabel: text('period_label').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  summary: text('summary').notNull().default(''),
  publishedBy: text('published_by').notNull().default('Ministère / Ordre des Pharmaciens'),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customerRequests = pgTable('customer_requests', {
  id: serial('id').primaryKey(),
  pharmacyId: integer('pharmacy_id')
    .references(() => pharmacies.id, { onDelete: 'cascade' })
    .notNull(),
  medicationId: integer('medication_id'),
  citizenUid: text('citizen_uid'),
  citizenName: text('citizen_name').notNull(),
  citizenPhone: text('citizen_phone').notNull(),
  medicationName: text('medication_name').notNull(),
  quantityRequested: integer('quantity_requested').notNull().default(1),
  unitPriceXaf: integer('unit_price_xaf').notNull().default(0),
  totalXaf: integer('total_xaf').notNull().default(0),
  deliveryMode: text('delivery_mode').notNull().default('Retrait en pharmacie'),
  note: text('note').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'confirmed' | 'unavailable' | 'completed'
  pharmacyReply: text('pharmacy_reply').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const prescriptions = pgTable('prescriptions', {
  id: serial('id').primaryKey(),
  pharmacyId: integer('pharmacy_id')
    .references(() => pharmacies.id, { onDelete: 'cascade' })
    .notNull(),
  citizenUid: text('citizen_uid'),
  citizenName: text('citizen_name').notNull(),
  citizenPhone: text('citizen_phone').notNull(),
  deliveryMode: text('delivery_mode').notNull().default('Retrait au comptoir de garde'),
  deliveryAddress: text('delivery_address').notNull().default(''),
  medicationsList: text('medications_list').notNull(),
  urgency: text('urgency').notNull().default('Standard'),
  attachmentName: text('attachment_name').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'preparing' | 'ready' | 'completed' | 'rejected'
  pharmacyNotes: text('pharmacy_notes').notNull().default(''),
  estimatedTotalXaf: integer('estimated_total_xaf').notNull().default(0),
  rxCode: text('rx_code').notNull().default(''),
  pathologyCategory: text('pathology_category').notNull().default('Médecine générale'),
  insurerId: integer('insurer_id'),
  insuranceMemberNumber: text('insurance_member_number').notNull().default(''),
  insuranceStatus: text('insurance_status').notNull().default('none'), // 'none' | 'preview' | 'pre_approved' | 'validated' | 'rejected'
  coveredAmountXaf: integer('covered_amount_xaf').notNull().default(0),
  scannedAt: timestamp('scanned_at'),
  scannedByPharmacyId: integer('scanned_by_pharmacy_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  pharmacyId: integer('pharmacy_id')
    .references(() => pharmacies.id, { onDelete: 'cascade' })
    .notNull(),
  customerRequestId: integer('customer_request_id'),
  prescriptionId: integer('prescription_id'),
  citizenUid: text('citizen_uid'),
  payerName: text('payer_name').notNull(),
  payerPhoneMasked: text('payer_phone_masked').notNull(),
  provider: text('provider').notNull(), // 'MTN MoMo' | 'Airtel Money' | 'Espèces au comptoir'
  transactionRef: text('transaction_ref').notNull().unique(),
  amountXaf: integer('amount_xaf').notNull().default(0),
  paymentStatus: text('payment_status').notNull().default('authorized_escrow'), // 'authorized_escrow' | 'captured' | 'refunded' | 'pending_counter'
  pharmacyControlNote: text('pharmacy_control_note').notNull().default(''),
  controlledBy: text('controlled_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pharmacyCustomers = pgTable('pharmacy_customers', {
  id: serial('id').primaryKey(),
  pharmacyId: integer('pharmacy_id')
    .references(() => pharmacies.id, { onDelete: 'cascade' })
    .notNull(),
  citizenUid: text('citizen_uid'),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  district: text('district').notNull().default(''),
  clinicalNotes: text('clinical_notes').notNull().default(''),
  totalOrders: integer('total_orders').notNull().default(0),
  totalSpentXaf: integer('total_spent_xaf').notNull().default(0),
  lastVisitAt: timestamp('last_visit_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const procurementOrders = pgTable('procurement_orders', {
  id: serial('id').primaryKey(),
  pharmacyId: integer('pharmacy_id')
    .references(() => pharmacies.id, { onDelete: 'cascade' })
    .notNull(),
  medicationId: integer('medication_id'),
  medicationName: text('medication_name').notNull(),
  supplierName: text('supplier_name').notNull(), // CAMEPS Congo, Laborex Congo, Ubipharm, etc.
  quantityOrdered: integer('quantity_ordered').notNull().default(20),
  unitCostXaf: integer('unit_cost_xaf').notNull().default(0),
  totalCostXaf: integer('total_cost_xaf').notNull().default(0),
  expectedDate: text('expected_date').notNull(),
  priority: text('priority').notNull().default('Réapprovisionnement'), // 'Critique' | 'Réapprovisionnement' | 'Préventif'
  status: text('status').notNull().default('ordered'), // 'planned' | 'ordered' | 'received' | 'cancelled'
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientUid: text('recipient_uid'),
  targetRole: text('target_role').notNull().default('all'),
  pharmacyId: integer('pharmacy_id'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doctors = pgTable('doctors', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  category: text('category').notNull(), // 'Médecin de garde' | 'Généraliste' | 'Spécialiste'
  specialty: text('specialty').notNull(),
  city: text('city').notNull(),
  district: text('district').notNull(),
  hospitalOrClinic: text('hospital_or_clinic').notNull(),
  phone: text('phone').notNull(),
  experienceYears: integer('experience_years').notNull().default(8),
  consultationFeeXaf: integer('consultation_fee_xaf').notNull().default(10000),
  homeVisitAvailable: boolean('home_visit_available').notNull().default(false),
  homeVisitFeeXaf: integer('home_visit_fee_xaf').notNull().default(20000),
  isOnDuty: boolean('is_on_duty').notNull().default(false),
  isAvailableOnline: boolean('is_available_online').notNull().default(true),
  dutyHours: text('duty_hours').notNull().default('08h00 - 18h00'),
  languages: text('languages').notNull().default('Français · Lingala · Kituba'),
  bio: text('bio').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicalConsultations = pgTable('medical_consultations', {
  id: serial('id').primaryKey(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id, { onDelete: 'cascade' })
    .notNull(),
  citizenUid: text('citizen_uid'),
  patientName: text('patient_name').notNull(),
  patientPhone: text('patient_phone').notNull(),
  city: text('city').notNull(),
  district: text('district').notNull().default(''),
  consultationMode: text('consultation_mode').notNull().default('Vidéo HD sécurisée'), // 'Vidéo HD sécurisée' | 'Appel audio direct' | 'Messagerie médicale' | 'Médecin à domicile'
  urgencyLevel: text('urgency_level').notNull().default('Rapide (Aujourd’hui)'), // 'Urgence immédiate (Garde)' | 'Rapide (Aujourd’hui)' | 'Rendez-vous programmé'
  symptoms: text('symptoms').notNull(),
  preferredSlot: text('preferred_slot').notNull().default('Dès que possible'),
  paymentProvider: text('payment_provider').notNull().default('MTN MoMo'),
  feeXaf: integer('fee_xaf').notNull().default(10000),
  paymentRef: text('payment_ref').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled'
  doctorNotes: text('doctor_notes').notNull().default(''),
  prescriptionSummary: text('prescription_summary').notNull().default(''),
  rxCode: text('rx_code').notNull().default(''),
  pathologyCategory: text('pathology_category').notNull().default('Médecine générale'),
  insurerId: integer('insurer_id'),
  insuranceMemberNumber: text('insurance_member_number').notNull().default(''),
  insuranceStatus: text('insurance_status').notNull().default('none'),
  coveredAmountXaf: integer('covered_amount_xaf').notNull().default(0),
  scannedAt: timestamp('scanned_at'),
  scannedByPharmacyId: integer('scanned_by_pharmacy_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const healthGuides = pgTable('health_guides', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  summary: text('summary').notNull(),
  guidanceSteps: text('guidance_steps').notNull(),
  warningSigns: text('warning_signs').notNull(),
  recommendedSpecialty: text('recommended_specialty').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const healthFacilities = pgTable('health_facilities', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  facilityType: text('facility_type').notNull(), // 'CHU / Hôpital Général' | 'Clinique & Maternité' | 'Centre de Secours'
  city: text('city').notNull(),
  district: text('district').notNull(),
  address: text('address').notNull(),
  emergencyPhone: text('emergency_phone').notNull(),
  servicesSummary: text('services_summary').notNull(),
  isOpen24h: boolean('is_open_24h').notNull().default(true),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const healthInsurers = pgTable('health_insurers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  insurerType: text('insurer_type').notNull().default('Assureur santé privé'),
  city: text('city').notNull().default('Brazzaville'),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  coverageRatePercent: integer('coverage_rate_percent').notNull().default(80),
  annualCeilingXaf: integer('annual_ceiling_xaf').notNull().default(2500000),
  coveredServices: text('covered_services').notNull().default('Consultations · Pharmacie · Hospitalisation'),
  partnerPharmaciesCount: integer('partner_pharmacies_count').notNull().default(18),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const insuranceClaims = pgTable('insurance_claims', {
  id: serial('id').primaryKey(),
  insurerId: integer('insurer_id')
    .references(() => healthInsurers.id, { onDelete: 'cascade' })
    .notNull(),
  consultationId: integer('consultation_id'),
  prescriptionId: integer('prescription_id'),
  pharmacyId: integer('pharmacy_id'),
  doctorId: integer('doctor_id'),
  rxCode: text('rx_code').notNull(),
  sourceType: text('source_type').notNull().default('Ordonnance médecin'), // 'Ordonnance médecin' | 'Dépôt pharmacie'
  patientMaskedName: text('patient_masked_name').notNull(),
  memberNumberMasked: text('member_number_masked').notNull().default(''),
  city: text('city').notNull().default('Brazzaville'),
  pathologyCategory: text('pathology_category').notNull().default('Médecine générale'),
  medicationsSummary: text('medications_summary').notNull(),
  totalAmountXaf: integer('total_amount_xaf').notNull().default(0),
  coverageRatePercent: integer('coverage_rate_percent').notNull().default(80),
  coveredAmountXaf: integer('covered_amount_xaf').notNull().default(0),
  patientCopayXaf: integer('patient_copay_xaf').notNull().default(0),
  status: text('status').notNull().default('preview'), // 'preview' | 'pre_approved' | 'validated' | 'rejected'
  insurerNote: text('insurer_note').notNull().default(''),
  reviewedBy: text('reviewed_by'),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const diseaseMonthlyStats = pgTable('disease_monthly_stats', {
  id: serial('id').primaryKey(),
  monthKey: text('month_key').notNull(), // '2026-07' .. '2026-12'
  monthLabel: text('month_label').notNull(), // 'Juillet 2026' .. 'Décembre 2026'
  city: text('city').notNull(),
  diseaseName: text('disease_name').notNull(),
  category: text('category').notNull(),
  casesCount: integer('cases_count').notNull().default(0),
  consultationsCount: integer('consultations_count').notNull().default(0),
  prescriptionsCount: integer('prescriptions_count').notNull().default(0),
  avgTreatmentCostXaf: integer('avg_treatment_cost_xaf').notNull().default(8500),
  trendPercent: integer('trend_percent').notNull().default(0),
  alertLevel: text('alert_level').notNull().default('Modéré'), // 'Faible' | 'Modéré' | 'Élevé'
  preventionTip: text('prevention_tip').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const medicationControls = pgTable('medication_controls', {
  id: serial('id').primaryKey(),
  medicationName: text('medication_name').notNull(),
  dci: text('dci').notNull(),
  batchNumber: text('batch_number').notNull(),
  manufacturer: text('manufacturer').notNull(),
  distributor: text('distributor').notNull().default('CAMEPS Congo'),
  therapeuticClass: text('therapeutic_class').notNull().default('Antipaludique'),
  controlStatus: text('control_status').notNull().default('conforme'), // 'conforme' | 'sous_surveillance' | 'rappel_lot' | 'faux_suspect'
  reason: text('reason').notNull().default(''),
  citiesAffected: text('cities_affected').notNull().default('Toutes les villes'),
  pharmacyStockFrozen: boolean('pharmacy_stock_frozen').notNull().default(false),
  inspectedBy: text('inspected_by').notNull().default('LNCMQ / Direction de la Pharmacie'),
  inspectedAt: timestamp('inspected_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const epidemicAlerts = pgTable('epidemic_alerts', {
  id: serial('id').primaryKey(),
  diseaseName: text('disease_name').notNull(),
  category: text('category').notNull(),
  city: text('city').notNull(),
  department: text('department').notNull(),
  alertLevel: text('alert_level').notNull().default('Vigilance'), // 'Veille' | 'Vigilance' | 'Alerte Épidémique' | 'Riposte Active'
  reportedCases: integer('reported_cases').notNull().default(0),
  activeCases: integer('active_cases').notNull().default(0),
  hospitalizedCases: integer('hospitalized_cases').notNull().default(0),
  preventiveMeasures: text('preventive_measures').notNull().default(''),
  recommendedStockAlert: text('recommended_stock_alert').notNull().default(''),
  coordinatorName: text('coordinator_name').notNull().default('DGLM / Ministère de la Santé'),
  status: text('status').notNull().default('active'), // 'active' | 'contained' | 'resolved'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pharmacovigilanceReports = pgTable('pharmacovigilance_reports', {
  id: serial('id').primaryKey(),
  ticketCode: text('ticket_code').notNull().unique(),
  reporterType: text('reporter_type').notNull().default('Citoyen'), // 'Citoyen' | 'Médecin' | 'Pharmacien' | 'Infirmier / Sage-femme'
  reporterName: text('reporter_name').notNull(),
  reporterPhoneMasked: text('reporter_phone_masked').notNull().default(''),
  city: text('city').notNull().default('Brazzaville'),
  pharmacyOrSource: text('pharmacy_or_source').notNull().default(''),
  medicationName: text('medication_name').notNull(),
  batchNumber: text('batch_number').notNull().default(''),
  severity: text('severity').notNull().default('Modéré'), // 'Faible' | 'Modéré' | 'Grave / Lot suspect'
  description: text('description').notNull(),
  status: text('status').notNull().default('submitted'), // 'submitted' | 'under_review' | 'confirmed_recall' | 'dismissed'
  ministryActionNote: text('ministry_action_note').notNull().default(''),
  reviewedBy: text('reviewed_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const healthCorpsMembers = pgTable('health_corps_members', {
  id: serial('id').primaryKey(),
  branchName: text('branch_name').notNull(), // 'Médecins & Urgentistes' | 'Pharmaciens & Officines' | 'Infirmiers & Sages-Femmes' | 'Biologistes & Laboratoires' | 'Dentistes & Ophtalmologie' | 'Banques de Sang (CNTS) & Secours' | 'Kinésithérapie & Nutrition' | 'Inspecteurs & Santé Communautaire'
  category: text('category').notNull(),
  titleOrRole: text('title_or_role').notNull(),
  facilityName: text('facility_name').notNull(),
  city: text('city').notNull(),
  district: text('district').notNull(),
  phone: text('phone').notNull(),
  available24h: boolean('available_24h').notNull().default(false),
  servicesOffered: text('services_offered').notNull().default(''),
  isVerifiedByMinistry: boolean('is_verified_by_ministry').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pharmaciesRelations = relations(pharmacies, ({ many }) => ({
  inventory: many(pharmacyInventory),
  dutyShifts: many(dutyShifts),
  requests: many(customerRequests),
  prescriptions: many(prescriptions),
  payments: many(payments),
  customers: many(pharmacyCustomers),
  procurements: many(procurementOrders),
}));

export const medicationsRelations = relations(medications, ({ many }) => ({
  inventory: many(pharmacyInventory),
}));

export const pharmacyInventoryRelations = relations(pharmacyInventory, ({ one }) => ({
  pharmacy: one(pharmacies, {
    fields: [pharmacyInventory.pharmacyId],
    references: [pharmacies.id],
  }),
  medication: one(medications, {
    fields: [pharmacyInventory.medicationId],
    references: [medications.id],
  }),
}));

export const dutyShiftsRelations = relations(dutyShifts, ({ one }) => ({
  pharmacy: one(pharmacies, {
    fields: [dutyShifts.pharmacyId],
    references: [pharmacies.id],
  }),
}));

export const customerRequestsRelations = relations(customerRequests, ({ one }) => ({
  pharmacy: one(pharmacies, {
    fields: [customerRequests.pharmacyId],
    references: [pharmacies.id],
  }),
}));

export const prescriptionsRelations = relations(prescriptions, ({ one }) => ({
  pharmacy: one(pharmacies, {
    fields: [prescriptions.pharmacyId],
    references: [pharmacies.id],
  }),
}));

export const doctorsRelations = relations(doctors, ({ many }) => ({
  consultations: many(medicalConsultations),
}));

export const medicalConsultationsRelations = relations(medicalConsultations, ({ one }) => ({
  doctor: one(doctors, {
    fields: [medicalConsultations.doctorId],
    references: [doctors.id],
  }),
}));

export const healthInsurersRelations = relations(healthInsurers, ({ many }) => ({
  claims: many(insuranceClaims),
}));

export const insuranceClaimsRelations = relations(insuranceClaims, ({ one }) => ({
  insurer: one(healthInsurers, {
    fields: [insuranceClaims.insurerId],
    references: [healthInsurers.id],
  }),
}));
