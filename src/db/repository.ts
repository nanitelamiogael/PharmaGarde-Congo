import crypto from 'node:crypto';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  customerRequests,
  diseaseMonthlyStats,
  doctors,
  dutyCalendars,
  dutyShifts,
  epidemicAlerts,
  healthCorpsMembers,
  healthFacilities,
  healthGuides,
  healthInsurers,
  insuranceClaims,
  medicalConsultations,
  medicationControls,
  medications,
  notifications,
  payments,
  pharmacies,
  pharmacyCustomers,
  pharmacyInventory,
  pharmacovigilanceReports,
  prescriptions,
  procurementOrders,
  users,
} from './schema.ts';

export function maskPhone(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.length <= 6) return '***';
  const start = cleaned.slice(0, 7);
  const end = cleaned.slice(-2);
  return `${start} *** ** ${end}`;
}

export function maskPatientName(raw: string): string {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Patient anonyme';
  if (parts.length === 1) return `${parts[0].slice(0, 3)}***`;
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

export function maskMemberNumber(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'Carte non fournie';
  if (cleaned.length <= 5) return `${cleaned.slice(0, 2)}***`;
  return `${cleaned.slice(0, 7)}***${cleaned.slice(-2)}`;
}

function generateRxCode(): string {
  return `RX-CG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function incrementDiseaseMonthlyStat(params: {
  city: string;
  pathologyCategory: string;
  source: 'consultation' | 'prescription';
}) {
  try {
    const category = params.pathologyCategory || 'Paludisme';
    const city = ['Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi', 'Ouesso'].includes(params.city)
      ? params.city
      : 'Brazzaville';

    const rows = await db
      .select()
      .from(diseaseMonthlyStats)
      .where(
        and(
          eq(diseaseMonthlyStats.monthKey, '2026-12'),
          eq(diseaseMonthlyStats.city, city),
          eq(diseaseMonthlyStats.category, category)
        )
      )
      .limit(1);

    if (rows.length > 0) {
      const row = rows[0];
      await db
        .update(diseaseMonthlyStats)
        .set({
          casesCount: row.casesCount + 1,
          consultationsCount:
            row.consultationsCount + (params.source === 'consultation' ? 1 : 0),
          prescriptionsCount:
            row.prescriptionsCount + (params.source === 'prescription' ? 1 : 0),
          updatedAt: new Date(),
        })
        .where(eq(diseaseMonthlyStats.id, row.id));
    }
  } catch (err) {
    console.warn('Non-blocking disease stats increment skipped:', err);
  }
}

async function estimateMedicationsCostForPharmacy(
  medicationsText: string,
  pharmacyId?: number | null
): Promise<number> {
  const lowered = medicationsText.toLowerCase();
  const invRows = pharmacyId
    ? await db
        .select({
          priceXaf: pharmacyInventory.priceXaf,
          medicationName: medications.name,
          genericName: medications.genericName,
        })
        .from(pharmacyInventory)
        .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id))
        .where(eq(pharmacyInventory.pharmacyId, pharmacyId))
    : await db
        .select({
          priceXaf: pharmacyInventory.priceXaf,
          medicationName: medications.name,
          genericName: medications.genericName,
        })
        .from(pharmacyInventory)
        .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id));

  let sum = 0;
  const seen = new Set<string>();
  for (const row of invRows) {
    const firstWord = row.medicationName.toLowerCase().split(' ')[0];
    const genericWord = row.genericName.toLowerCase().split(' ')[0];
    if (
      firstWord.length >= 4 &&
      !seen.has(firstWord) &&
      (lowered.includes(firstWord) || (genericWord.length >= 4 && lowered.includes(genericWord)))
    ) {
      seen.add(firstWord);
      sum += row.priceXaf;
    }
  }
  return sum > 0 ? sum : 9500;
}

async function upsertInsuranceClaimPreview(input: {
  insurerId: number;
  consultationId?: number | null;
  prescriptionId?: number | null;
  pharmacyId?: number | null;
  doctorId?: number | null;
  rxCode: string;
  sourceType: 'Ordonnance médecin' | 'Dépôt pharmacie';
  patientName: string;
  memberNumber: string;
  city: string;
  pathologyCategory: string;
  medicationsSummary: string;
  totalAmountXaf: number;
  note: string;
}) {
  const [insurer] = await db
    .select()
    .from(healthInsurers)
    .where(eq(healthInsurers.id, input.insurerId))
    .limit(1);
  if (!insurer) return null;

  const rate = insurer.coverageRatePercent;
  const total = Math.max(0, input.totalAmountXaf);
  const covered = Math.round((total * rate) / 100);
  const copay = Math.max(0, total - covered);

  const existing = await db
    .select()
    .from(insuranceClaims)
    .where(
      and(
        eq(insuranceClaims.insurerId, insurer.id),
        eq(insuranceClaims.rxCode, input.rxCode)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(insuranceClaims)
      .set({
        medicationsSummary: input.medicationsSummary,
        pathologyCategory: input.pathologyCategory,
        totalAmountXaf: total,
        coveredAmountXaf: covered,
        patientCopayXaf: copay,
        insurerNote: input.note,
      })
      .where(eq(insuranceClaims.id, existing[0].id))
      .returning();
    return { claim: updated, insurer };
  }

  const [created] = await db
    .insert(insuranceClaims)
    .values({
      insurerId: insurer.id,
      consultationId: input.consultationId ?? null,
      prescriptionId: input.prescriptionId ?? null,
      pharmacyId: input.pharmacyId ?? null,
      doctorId: input.doctorId ?? null,
      rxCode: input.rxCode,
      sourceType: input.sourceType,
      patientMaskedName: `${maskPatientName(input.patientName)} (${input.city || 'Congo'})`,
      memberNumberMasked: maskMemberNumber(input.memberNumber),
      city: input.city || 'Brazzaville',
      pathologyCategory: input.pathologyCategory || 'Médecine générale',
      medicationsSummary: input.medicationsSummary,
      totalAmountXaf: total,
      coverageRatePercent: rate,
      coveredAmountXaf: covered,
      patientCopayXaf: copay,
      status: 'preview',
      insurerNote: input.note,
    })
    .returning();

  await db.insert(notifications).values({
    targetRole: 'insurer',
    title: `Aperçu ordonnance ${input.rxCode} · ${insurer.shortName}`,
    message: `${input.sourceType} (${input.pathologyCategory}) : ${input.medicationsSummary.slice(
      0,
      90
    )}. Part assureur estimée : ${covered.toLocaleString('fr-FR')} FCFA.`,
    isRead: false,
  });

  return { claim: created, insurer };
}

export async function listPharmaciesWithInventory() {
  try {
    const allPharmacies = await db
      .select()
      .from(pharmacies)
      .orderBy(desc(pharmacies.isOnDuty), pharmacies.name);
    const allInventory = await db
      .select({
        id: pharmacyInventory.id,
        pharmacyId: pharmacyInventory.pharmacyId,
        medicationId: pharmacyInventory.medicationId,
        quantity: pharmacyInventory.quantity,
        priceXaf: pharmacyInventory.priceXaf,
        status: pharmacyInventory.status,
        updatedAt: pharmacyInventory.updatedAt,
        medicationName: medications.name,
        genericName: medications.genericName,
        category: medications.category,
        dosage: medications.dosage,
        form: medications.form,
        manufacturer: medications.manufacturer,
        description: medications.description,
        requiresPrescription: medications.requiresPrescription,
      })
      .from(pharmacyInventory)
      .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id))
      .orderBy(medications.name);

    const inventoryByPharmacy = new Map<number, typeof allInventory>();
    for (const item of allInventory) {
      const list = inventoryByPharmacy.get(item.pharmacyId) ?? [];
      list.push(item);
      inventoryByPharmacy.set(item.pharmacyId, list);
    }

    return allPharmacies.map((p) => ({
      ...p,
      inventory: inventoryByPharmacy.get(p.id) ?? [],
    }));
  } catch (error) {
    console.error('Database query failed in listPharmaciesWithInventory:', error);
    throw new Error('Impossible de charger la liste des pharmacies.', { cause: error });
  }
}

export async function searchMedicationsAcrossPharmacies(
  queryText: string,
  city?: string,
  category?: string
) {
  try {
    const term = `%${queryText.trim()}%`;
    const conditions = queryText.trim()
      ? or(
          ilike(medications.name, term),
          ilike(medications.genericName, term),
          ilike(medications.category, term),
          ilike(medications.description, term)
        )
      : undefined;

    const filterParts = [];
    if (conditions) filterParts.push(conditions);
    if (city && city !== 'Toutes') filterParts.push(eq(pharmacies.city, city));
    if (category && category !== 'Tous') filterParts.push(eq(medications.category, category));

    const rows = await db
      .select({
        inventoryId: pharmacyInventory.id,
        quantity: pharmacyInventory.quantity,
        priceXaf: pharmacyInventory.priceXaf,
        status: pharmacyInventory.status,
        updatedAt: pharmacyInventory.updatedAt,
        medicationId: medications.id,
        medicationName: medications.name,
        genericName: medications.genericName,
        category: medications.category,
        dosage: medications.dosage,
        form: medications.form,
        manufacturer: medications.manufacturer,
        description: medications.description,
        requiresPrescription: medications.requiresPrescription,
        pharmacyId: pharmacies.id,
        pharmacyName: pharmacies.name,
        city: pharmacies.city,
        district: pharmacies.district,
        address: pharmacies.address,
        phone: pharmacies.phone,
        latitude: pharmacies.latitude,
        longitude: pharmacies.longitude,
        isOnDuty: pharmacies.isOnDuty,
        dutyHours: pharmacies.dutyHours,
      })
      .from(pharmacyInventory)
      .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id))
      .innerJoin(pharmacies, eq(pharmacyInventory.pharmacyId, pharmacies.id))
      .where(filterParts.length > 0 ? and(...filterParts) : undefined)
      .orderBy(desc(pharmacies.isOnDuty), desc(pharmacyInventory.quantity));

    return rows;
  } catch (error) {
    console.error('Database query failed in searchMedicationsAcrossPharmacies:', error);
    throw new Error('Erreur lors de la recherche de médicaments.', { cause: error });
  }
}

export async function listCatalogProducts(city?: string, category?: string, queryText?: string) {
  try {
    const hits = await searchMedicationsAcrossPharmacies(queryText ?? '', city, category);
    const byMed = new Map<
      number,
      {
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
        offers: typeof hits;
      }
    >();

    for (const hit of hits) {
      let group = byMed.get(hit.medicationId);
      if (!group) {
        group = {
          medicationId: hit.medicationId,
          name: hit.medicationName,
          genericName: hit.genericName,
          category: hit.category,
          dosage: hit.dosage,
          form: hit.form,
          manufacturer: hit.manufacturer,
          description: hit.description,
          requiresPrescription: hit.requiresPrescription,
          minPriceXaf: hit.priceXaf,
          maxPriceXaf: hit.priceXaf,
          totalQuantity: 0,
          availablePharmaciesCount: 0,
          onDutyAvailableCount: 0,
          offers: [],
        };
        byMed.set(hit.medicationId, group);
      }

      group.minPriceXaf = Math.min(group.minPriceXaf, hit.priceXaf);
      group.maxPriceXaf = Math.max(group.maxPriceXaf, hit.priceXaf);
      group.totalQuantity += hit.quantity;
      if (hit.quantity > 0) {
        group.availablePharmaciesCount += 1;
        if (hit.isOnDuty) {
          group.onDutyAvailableCount += 1;
        }
      }
      group.offers.push(hit);
    }

    return Array.from(byMed.values());
  } catch (error) {
    console.error('Database query failed in listCatalogProducts:', error);
    throw new Error('Impossible de charger le catalogue des produits.', { cause: error });
  }
}

export async function getPublishedCalendarsAndShifts() {
  try {
    const calendars = await db
      .select()
      .from(dutyCalendars)
      .where(eq(dutyCalendars.isPublished, true))
      .orderBy(desc(dutyCalendars.createdAt));

    const approvedShifts = await db
      .select({
        id: dutyShifts.id,
        pharmacyId: dutyShifts.pharmacyId,
        startDate: dutyShifts.startDate,
        endDate: dutyShifts.endDate,
        shiftType: dutyShifts.shiftType,
        status: dutyShifts.status,
        notes: dutyShifts.notes,
        validatedBy: dutyShifts.validatedBy,
        pharmacyName: pharmacies.name,
        city: pharmacies.city,
        district: pharmacies.district,
        address: pharmacies.address,
        phone: pharmacies.phone,
        dutyHours: pharmacies.dutyHours,
        isOnDuty: pharmacies.isOnDuty,
      })
      .from(dutyShifts)
      .innerJoin(pharmacies, eq(dutyShifts.pharmacyId, pharmacies.id))
      .where(eq(dutyShifts.status, 'approved'))
      .orderBy(dutyShifts.startDate);

    return { calendars, approvedShifts };
  } catch (error) {
    console.error('Database query failed in getPublishedCalendarsAndShifts:', error);
    throw new Error('Impossible de charger les calendriers de garde.', { cause: error });
  }
}

async function upsertPharmacyCustomerStats(input: {
  pharmacyId: number;
  citizenUid: string | null;
  fullName: string;
  phone: string;
  orderCountDelta: number;
  spentDeltaXaf: number;
}) {
  const existing = await db
    .select()
    .from(pharmacyCustomers)
    .where(
      and(
        eq(pharmacyCustomers.pharmacyId, input.pharmacyId),
        eq(pharmacyCustomers.phone, input.phone)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    const cur = existing[0];
    await db
      .update(pharmacyCustomers)
      .set({
        fullName: input.fullName || cur.fullName,
        citizenUid: input.citizenUid || cur.citizenUid,
        totalOrders: cur.totalOrders + input.orderCountDelta,
        totalSpentXaf: cur.totalSpentXaf + input.spentDeltaXaf,
        lastVisitAt: new Date(),
      })
      .where(eq(pharmacyCustomers.id, cur.id));
  } else {
    await db.insert(pharmacyCustomers).values({
      pharmacyId: input.pharmacyId,
      citizenUid: input.citizenUid,
      fullName: input.fullName,
      phone: input.phone,
      totalOrders: Math.max(1, input.orderCountDelta),
      totalSpentXaf: Math.max(0, input.spentDeltaXaf),
    });
  }
}

export async function createCustomerRequest(input: {
  pharmacyId: number;
  medicationId?: number | null;
  citizenUid: string | null;
  citizenName: string;
  citizenPhone: string;
  medicationName: string;
  quantityRequested: number;
  unitPriceXaf?: number;
  deliveryMode?: string;
  note: string;
}) {
  try {
    let unitPrice = input.unitPriceXaf ?? 0;
    if (input.medicationId) {
      const [inv] = await db
        .select()
        .from(pharmacyInventory)
        .where(
          and(
            eq(pharmacyInventory.pharmacyId, input.pharmacyId),
            eq(pharmacyInventory.medicationId, input.medicationId)
          )
        )
        .limit(1);
      if (inv) {
        unitPrice = inv.priceXaf;
      }
    }

    const totalXaf = unitPrice * input.quantityRequested;

    const [created] = await db
      .insert(customerRequests)
      .values({
        pharmacyId: input.pharmacyId,
        medicationId: input.medicationId ?? null,
        citizenUid: input.citizenUid,
        citizenName: input.citizenName,
        citizenPhone: input.citizenPhone,
        medicationName: input.medicationName,
        quantityRequested: input.quantityRequested,
        unitPriceXaf: unitPrice,
        totalXaf,
        deliveryMode: input.deliveryMode || 'Retrait en pharmacie',
        note: input.note,
        status: 'pending',
      })
      .returning();

    await upsertPharmacyCustomerStats({
      pharmacyId: input.pharmacyId,
      citizenUid: input.citizenUid,
      fullName: input.citizenName,
      phone: input.citizenPhone,
      orderCountDelta: 1,
      spentDeltaXaf: 0,
    });

    await db.insert(notifications).values({
      targetRole: 'pharmacist',
      pharmacyId: input.pharmacyId,
      title: `Réservation : ${input.medicationName}`,
      message: `${input.citizenName} (${maskPhone(input.citizenPhone)}) demande ${input.quantityRequested} unité(s).`,
      isRead: false,
    });

    return created;
  } catch (error) {
    console.error('Database error in createCustomerRequest:', error);
    throw new Error('Impossible d’enregistrer votre demande.', { cause: error });
  }
}

export async function createSecureCheckoutOrder(input: {
  pharmacyId: number;
  citizenUid: string | null;
  citizenName: string;
  citizenPhone: string;
  paymentPhone: string;
  provider: 'MTN MoMo' | 'Airtel Money' | 'Espèces au comptoir';
  deliveryMode: string;
  note: string;
  items: Array<{
    medicationId: number;
    medicationName: string;
    quantityRequested: number;
  }>;
}) {
  try {
    let serverTotalXaf = 0;
    const verifiedItems: Array<{
      medicationId: number;
      medicationName: string;
      quantityRequested: number;
      unitPriceXaf: number;
    }> = [];

    // Authoritative server-side price & stock verification from PostgreSQL
    for (const item of input.items) {
      const [inv] = await db
        .select({
          priceXaf: pharmacyInventory.priceXaf,
          quantity: pharmacyInventory.quantity,
          medName: medications.name,
        })
        .from(pharmacyInventory)
        .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id))
        .where(
          and(
            eq(pharmacyInventory.pharmacyId, input.pharmacyId),
            eq(pharmacyInventory.medicationId, item.medicationId)
          )
        )
        .limit(1);

      if (!inv) {
        throw new Error(`Produit introuvable dans cette officine : ${item.medicationName}`);
      }
      if (inv.quantity < item.quantityRequested) {
        throw new Error(
          `Stock insuffisant pour ${inv.medName} (${inv.quantity} disponible(s) actuellement).`
        );
      }

      serverTotalXaf += inv.priceXaf * item.quantityRequested;
      verifiedItems.push({
        medicationId: item.medicationId,
        medicationName: inv.medName,
        quantityRequested: item.quantityRequested,
        unitPriceXaf: inv.priceXaf,
      });
    }

    const createdRequests = [];
    for (const v of verifiedItems) {
      const [reqRow] = await db
        .insert(customerRequests)
        .values({
          pharmacyId: input.pharmacyId,
          medicationId: v.medicationId,
          citizenUid: input.citizenUid,
          citizenName: input.citizenName,
          citizenPhone: input.citizenPhone,
          medicationName: v.medicationName,
          quantityRequested: v.quantityRequested,
          unitPriceXaf: v.unitPriceXaf,
          totalXaf: v.unitPriceXaf * v.quantityRequested,
          deliveryMode: input.deliveryMode,
          note: input.note,
          status: 'pending',
        })
        .returning();
      createdRequests.push(reqRow);
    }

    const prefix =
      input.provider === 'MTN MoMo' ? 'MTN' : input.provider === 'Airtel Money' ? 'AIR' : 'CPT';
    const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const transactionRef = `PG-${prefix}-${randomSuffix}`;
    const paymentStatus =
      input.provider === 'Espèces au comptoir' ? 'pending_counter' : 'authorized_escrow';

    const [payment] = await db
      .insert(payments)
      .values({
        pharmacyId: input.pharmacyId,
        customerRequestId: createdRequests[0]?.id ?? null,
        citizenUid: input.citizenUid,
        payerName: input.citizenName,
        payerPhoneMasked: maskPhone(input.paymentPhone || input.citizenPhone),
        provider: input.provider,
        transactionRef,
        amountXaf: serverTotalXaf,
        paymentStatus,
        pharmacyControlNote:
          input.provider === 'Espèces au comptoir'
            ? 'Paiement prévu au comptoir après contrôle du pharmacien'
            : 'Fonds pré-autorisés en attente de contrôle officinal',
      })
      .returning();

    await upsertPharmacyCustomerStats({
      pharmacyId: input.pharmacyId,
      citizenUid: input.citizenUid,
      fullName: input.citizenName,
      phone: input.citizenPhone,
      orderCountDelta: 1,
      spentDeltaXaf: 0,
    });

    await db.insert(notifications).values({
      targetRole: 'pharmacist',
      pharmacyId: input.pharmacyId,
      title: `Paiement ${input.provider} à contrôler (${transactionRef})`,
      message: `${input.citizenName} · ${serverTotalXaf.toLocaleString('fr-FR')} FCFA · ${
        verifiedItems.length
      } produit(s). Validez ou refusez l'achat depuis le contrôle des paiements.`,
      isRead: false,
    });

    return { payment, requests: createdRequests };
  } catch (error) {
    console.error('Database error in createSecureCheckoutOrder:', error);
    throw error instanceof Error
      ? error
      : new Error('Impossible de finaliser le paiement.', { cause: error });
  }
}

export async function controlPaymentDecision(input: {
  paymentId: number;
  pharmacyId: number;
  decision: 'capture' | 'refund';
  controlNote: string;
  controllerName: string;
}) {
  try {
    const [existing] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.id, input.paymentId), eq(payments.pharmacyId, input.pharmacyId)))
      .limit(1);

    if (!existing) return null;

    const nextStatus = input.decision === 'capture' ? 'captured' : 'refunded';
    const [updatedPayment] = await db
      .update(payments)
      .set({
        paymentStatus: nextStatus,
        pharmacyControlNote:
          input.controlNote ||
          (input.decision === 'capture'
            ? 'Achat contrôlé et encaissé par le pharmacien.'
            : 'Achat refusé — remboursement Mobile Money déclenché.'),
        controlledBy: input.controllerName,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, existing.id))
      .returning();

    if (existing.customerRequestId) {
      const [reqRow] = await db
        .select()
        .from(customerRequests)
        .where(eq(customerRequests.id, existing.customerRequestId))
        .limit(1);

      if (reqRow && reqRow.status === 'pending') {
        await updateCustomerRequestStatus({
          requestId: reqRow.id,
          pharmacyId: input.pharmacyId,
          status: input.decision === 'capture' ? 'confirmed' : 'unavailable',
          pharmacyReply:
            input.controlNote ||
            (input.decision === 'capture'
              ? `Paiement ${existing.transactionRef} validé. Commande prête.`
              : `Transaction ${existing.transactionRef} annulée et remboursée.`),
        });
      }
    }

    if (input.decision === 'capture') {
      const customerMatch = await db
        .select()
        .from(pharmacyCustomers)
        .where(
          and(
            eq(pharmacyCustomers.pharmacyId, input.pharmacyId),
            eq(pharmacyCustomers.fullName, existing.payerName)
          )
        )
        .limit(1);

      if (customerMatch.length > 0) {
        const cust = customerMatch[0];
        await db
          .update(pharmacyCustomers)
          .set({
            totalSpentXaf: cust.totalSpentXaf + existing.amountXaf,
            lastVisitAt: new Date(),
          })
          .where(eq(pharmacyCustomers.id, cust.id));
      }
    }

    if (existing.citizenUid) {
      await db.insert(notifications).values({
        recipientUid: existing.citizenUid,
        targetRole: 'citizen',
        pharmacyId: input.pharmacyId,
        title:
          input.decision === 'capture'
            ? `Achat validé (${existing.transactionRef})`
            : `Remboursement déclenché (${existing.transactionRef})`,
        message:
          input.controlNote ||
          (input.decision === 'capture'
            ? `Votre paiement de ${existing.amountXaf.toLocaleString('fr-FR')} FCFA a été approuvé par l'officine.`
            : `Votre paiement de ${existing.amountXaf.toLocaleString('fr-FR')} FCFA a été remboursé suite au contrôle officinal.`),
        isRead: false,
      });
    }

    return updatedPayment;
  } catch (error) {
    console.error('Database error in controlPaymentDecision:', error);
    throw new Error('Erreur lors du contrôle du paiement.', { cause: error });
  }
}

export async function createPrescription(input: {
  pharmacyId: number;
  citizenUid: string | null;
  citizenName: string;
  citizenPhone: string;
  deliveryMode: string;
  deliveryAddress: string;
  medicationsList: string;
  urgency: string;
  attachmentName: string;
  pathologyCategory?: string;
  insurerId?: number | null;
  insuranceMemberNumber?: string;
}) {
  try {
    const rxCode = generateRxCode();
    const pathologyCategory = input.pathologyCategory?.trim() || 'Médecine générale';
    const insurerId = input.insurerId || null;
    const estimatedTotalXaf = await estimateMedicationsCostForPharmacy(
      input.medicationsList,
      input.pharmacyId
    );

    let insuranceStatus = 'none';
    let coveredAmountXaf = 0;

    if (insurerId) {
      const [ins] = await db
        .select()
        .from(healthInsurers)
        .where(eq(healthInsurers.id, insurerId))
        .limit(1);
      if (ins) {
        insuranceStatus = 'preview';
        coveredAmountXaf = Math.round((estimatedTotalXaf * ins.coverageRatePercent) / 100);
      }
    }

    const [created] = await db
      .insert(prescriptions)
      .values({
        pharmacyId: input.pharmacyId,
        citizenUid: input.citizenUid,
        citizenName: input.citizenName,
        citizenPhone: input.citizenPhone,
        deliveryMode: input.deliveryMode,
        deliveryAddress: input.deliveryAddress,
        medicationsList: input.medicationsList,
        urgency: input.urgency,
        attachmentName: input.attachmentName,
        status: 'pending',
        rxCode,
        pathologyCategory,
        insurerId,
        insuranceMemberNumber: input.insuranceMemberNumber?.trim() || '',
        insuranceStatus,
        coveredAmountXaf,
        estimatedTotalXaf,
      })
      .returning();

    const [pharm] = await db
      .select()
      .from(pharmacies)
      .where(eq(pharmacies.id, input.pharmacyId))
      .limit(1);

    if (insurerId && created) {
      await upsertInsuranceClaimPreview({
        insurerId,
        prescriptionId: created.id,
        pharmacyId: input.pharmacyId,
        rxCode,
        sourceType: 'Dépôt pharmacie',
        patientName: input.citizenName,
        memberNumber: input.insuranceMemberNumber || '',
        city: pharm?.city || 'Brazzaville',
        pathologyCategory,
        medicationsSummary: input.medicationsList,
        totalAmountXaf: estimatedTotalXaf,
        note: `Ordonnance transmise à ${pharm?.name || 'l’officine'} en attente de contrôle assureur.`,
      });
    }

    await incrementDiseaseMonthlyStat({
      city: pharm?.city || 'Brazzaville',
      pathologyCategory,
      source: 'prescription',
    });

    await upsertPharmacyCustomerStats({
      pharmacyId: input.pharmacyId,
      citizenUid: input.citizenUid,
      fullName: input.citizenName,
      phone: input.citizenPhone,
      orderCountDelta: 1,
      spentDeltaXaf: 0,
    });

    await db.insert(notifications).values({
      targetRole: 'pharmacist',
      pharmacyId: input.pharmacyId,
      title: `Nouvelle ordonnance ${rxCode} (${input.urgency})`,
      message: `${input.citizenName} (${maskPhone(input.citizenPhone)}) a transmis une ordonnance.`,
      isRead: false,
    });

    return created;
  } catch (error) {
    console.error('Database error in createPrescription:', error);
    throw new Error('Impossible d’envoyer l’ordonnance.', { cause: error });
  }
}

export async function listCitizenPrescriptions(uid: string) {
  try {
    return await db
      .select({
        id: prescriptions.id,
        pharmacyId: prescriptions.pharmacyId,
        citizenName: prescriptions.citizenName,
        citizenPhone: prescriptions.citizenPhone,
        deliveryMode: prescriptions.deliveryMode,
        deliveryAddress: prescriptions.deliveryAddress,
        medicationsList: prescriptions.medicationsList,
        urgency: prescriptions.urgency,
        attachmentName: prescriptions.attachmentName,
        status: prescriptions.status,
        pharmacyNotes: prescriptions.pharmacyNotes,
        estimatedTotalXaf: prescriptions.estimatedTotalXaf,
        rxCode: prescriptions.rxCode,
        pathologyCategory: prescriptions.pathologyCategory,
        insurerId: prescriptions.insurerId,
        insuranceMemberNumber: prescriptions.insuranceMemberNumber,
        insuranceStatus: prescriptions.insuranceStatus,
        coveredAmountXaf: prescriptions.coveredAmountXaf,
        scannedAt: prescriptions.scannedAt,
        scannedByPharmacyId: prescriptions.scannedByPharmacyId,
        createdAt: prescriptions.createdAt,
        pharmacyName: pharmacies.name,
        city: pharmacies.city,
      })
      .from(prescriptions)
      .innerJoin(pharmacies, eq(prescriptions.pharmacyId, pharmacies.id))
      .where(eq(prescriptions.citizenUid, uid))
      .orderBy(desc(prescriptions.createdAt));
  } catch (error) {
    console.error('Database error in listCitizenPrescriptions:', error);
    throw new Error('Erreur lors du chargement de vos ordonnances.', { cause: error });
  }
}

export async function listCitizenPayments(uid: string) {
  try {
    return await db
      .select({
        id: payments.id,
        pharmacyId: payments.pharmacyId,
        customerRequestId: payments.customerRequestId,
        prescriptionId: payments.prescriptionId,
        citizenUid: payments.citizenUid,
        payerName: payments.payerName,
        payerPhoneMasked: payments.payerPhoneMasked,
        provider: payments.provider,
        transactionRef: payments.transactionRef,
        amountXaf: payments.amountXaf,
        paymentStatus: payments.paymentStatus,
        pharmacyControlNote: payments.pharmacyControlNote,
        controlledBy: payments.controlledBy,
        createdAt: payments.createdAt,
        pharmacyName: pharmacies.name,
      })
      .from(payments)
      .innerJoin(pharmacies, eq(payments.pharmacyId, pharmacies.id))
      .where(eq(payments.citizenUid, uid))
      .orderBy(desc(payments.createdAt));
  } catch (error) {
    console.error('Database error in listCitizenPayments:', error);
    throw new Error('Erreur lors du chargement des paiements.', { cause: error });
  }
}

export async function getPharmacistDashboardData(pharmacyId: number) {
  try {
    const [pharmacy] = await db
      .select()
      .from(pharmacies)
      .where(eq(pharmacies.id, pharmacyId))
      .limit(1);
    if (!pharmacy) {
      return null;
    }

    const allMeds = await db.select().from(medications).orderBy(medications.name);
    const invRows = await db
      .select({
        id: pharmacyInventory.id,
        medicationId: pharmacyInventory.medicationId,
        quantity: pharmacyInventory.quantity,
        priceXaf: pharmacyInventory.priceXaf,
        status: pharmacyInventory.status,
        updatedAt: pharmacyInventory.updatedAt,
        medicationName: medications.name,
        genericName: medications.genericName,
        category: medications.category,
        dosage: medications.dosage,
        form: medications.form,
        manufacturer: medications.manufacturer,
      })
      .from(pharmacyInventory)
      .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id))
      .where(eq(pharmacyInventory.pharmacyId, pharmacyId))
      .orderBy(medications.name);

    const shifts = await db
      .select()
      .from(dutyShifts)
      .where(eq(dutyShifts.pharmacyId, pharmacyId))
      .orderBy(desc(dutyShifts.createdAt));

    const requests = await db
      .select()
      .from(customerRequests)
      .where(eq(customerRequests.pharmacyId, pharmacyId))
      .orderBy(desc(customerRequests.createdAt));

    const rxList = await db
      .select()
      .from(prescriptions)
      .where(eq(prescriptions.pharmacyId, pharmacyId))
      .orderBy(desc(prescriptions.createdAt));

    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.pharmacyId, pharmacyId))
      .orderBy(desc(payments.createdAt));

    const customerRows = await db
      .select()
      .from(pharmacyCustomers)
      .where(eq(pharmacyCustomers.pharmacyId, pharmacyId))
      .orderBy(desc(pharmacyCustomers.lastVisitAt));

    const procurementRows = await db
      .select()
      .from(procurementOrders)
      .where(eq(procurementOrders.pharmacyId, pharmacyId))
      .orderBy(desc(procurementOrders.createdAt));

    const totalSkus = invRows.length;
    const availableSkus = invRows.filter((r) => r.status === 'available').length;
    const lowStockSkus = invRows.filter((r) => r.status === 'low').length;
    const outOfStockSkus = invRows.filter((r) => r.status === 'out_of_stock').length;
    const pendingRequests = requests.filter((r) => r.status === 'pending').length;
    const confirmedRequests = requests.filter(
      (r) => r.status === 'confirmed' || r.status === 'completed'
    ).length;
    const pendingPrescriptions = rxList.filter(
      (p) => p.status === 'pending' || p.status === 'preparing'
    ).length;
    const approvedShifts = shifts.filter((s) => s.status === 'approved').length;

    const pendingPaymentsCount = paymentRows.filter(
      (p) => p.paymentStatus === 'authorized_escrow' || p.paymentStatus === 'pending_counter'
    ).length;
    const capturedRevenueXaf = paymentRows
      .filter((p) => p.paymentStatus === 'captured')
      .reduce((s, p) => s + p.amountXaf, 0);
    const escrowRevenueXaf = paymentRows
      .filter((p) => p.paymentStatus === 'authorized_escrow' || p.paymentStatus === 'pending_counter')
      .reduce((s, p) => s + p.amountXaf, 0);

    const categoryMap = new Map<string, { category: string; units: number; valueXaf: number }>();
    for (const row of invRows) {
      const cur = categoryMap.get(row.category) ?? {
        category: row.category,
        units: 0,
        valueXaf: 0,
      };
      cur.units += row.quantity;
      cur.valueXaf += row.quantity * row.priceXaf;
      categoryMap.set(row.category, cur);
    }

    const providerMap = new Map<string, { provider: string; count: number; totalXaf: number }>();
    for (const p of paymentRows) {
      const cur = providerMap.get(p.provider) ?? {
        provider: p.provider,
        count: 0,
        totalXaf: 0,
      };
      cur.count += 1;
      cur.totalXaf += p.amountXaf;
      providerMap.set(p.provider, cur);
    }

    const cityStatsRows = await db
      .select()
      .from(diseaseMonthlyStats)
      .where(
        and(
          eq(diseaseMonthlyStats.monthKey, '2026-12'),
          eq(
            diseaseMonthlyStats.city,
            ['Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi', 'Ouesso'].includes(pharmacy.city)
              ? pharmacy.city
              : 'Brazzaville'
          )
        )
      )
      .orderBy(desc(diseaseMonthlyStats.casesCount));

    const recentScannableCodes = await db
      .select({
        rxCode: insuranceClaims.rxCode,
        pathologyCategory: insuranceClaims.pathologyCategory,
        status: insuranceClaims.status,
        insurerName: healthInsurers.shortName,
      })
      .from(insuranceClaims)
      .innerJoin(healthInsurers, eq(insuranceClaims.insurerId, healthInsurers.id))
      .orderBy(desc(insuranceClaims.createdAt))
      .limit(6);

    return {
      pharmacy,
      allMedications: allMeds,
      inventory: invRows,
      shifts,
      requests,
      prescriptions: rxList,
      payments: paymentRows,
      customers: customerRows,
      procurements: procurementRows,
      cityDiseaseStats: cityStatsRows,
      recentScannableCodes,
      stats: {
        totalSkus,
        availableSkus,
        lowStockSkus,
        outOfStockSkus,
        pendingRequests,
        confirmedRequests,
        pendingPrescriptions,
        approvedShifts,
        pendingPaymentsCount,
        capturedRevenueXaf,
        escrowRevenueXaf,
        totalCustomers: customerRows.length,
        activeProcurements: procurementRows.filter(
          (o) => o.status === 'planned' || o.status === 'ordered'
        ).length,
        availabilityRate:
          totalSkus > 0 ? Math.round(((availableSkus + lowStockSkus) / totalSkus) * 100) : 0,
      },
      analytics: {
        stockByCategory: Array.from(categoryMap.values()),
        paymentsByProvider: Array.from(providerMap.values()),
      },
    };
  } catch (error) {
    console.error('Database error in getPharmacistDashboardData:', error);
    throw new Error('Impossible de charger le tableau de bord pharmacien.', { cause: error });
  }
}

export async function createPharmacyCustomerRecord(input: {
  pharmacyId: number;
  fullName: string;
  phone: string;
  district: string;
  clinicalNotes: string;
}) {
  try {
    const [created] = await db
      .insert(pharmacyCustomers)
      .values({
        pharmacyId: input.pharmacyId,
        fullName: input.fullName,
        phone: input.phone,
        district: input.district,
        clinicalNotes: input.clinicalNotes,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database error in createPharmacyCustomerRecord:', error);
    throw new Error('Impossible d’enregistrer le client.', { cause: error });
  }
}

export async function updatePharmacyCustomerNotes(input: {
  customerId: number;
  pharmacyId: number;
  clinicalNotes: string;
  district?: string;
}) {
  try {
    const [updated] = await db
      .update(pharmacyCustomers)
      .set({
        clinicalNotes: input.clinicalNotes,
        ...(input.district !== undefined ? { district: input.district } : {}),
      })
      .where(
        and(
          eq(pharmacyCustomers.id, input.customerId),
          eq(pharmacyCustomers.pharmacyId, input.pharmacyId)
        )
      )
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in updatePharmacyCustomerNotes:', error);
    throw new Error('Impossible de mettre à jour la fiche client.', { cause: error });
  }
}

export async function createProcurementOrder(input: {
  pharmacyId: number;
  medicationId: number | null;
  medicationName: string;
  supplierName: string;
  quantityOrdered: number;
  unitCostXaf: number;
  expectedDate: string;
  priority: string;
  notes: string;
}) {
  try {
    const totalCostXaf = Math.max(0, input.quantityOrdered) * Math.max(0, input.unitCostXaf);
    const [created] = await db
      .insert(procurementOrders)
      .values({
        pharmacyId: input.pharmacyId,
        medicationId: input.medicationId,
        medicationName: input.medicationName,
        supplierName: input.supplierName,
        quantityOrdered: input.quantityOrdered,
        unitCostXaf: input.unitCostXaf,
        totalCostXaf,
        expectedDate: input.expectedDate,
        priority: input.priority,
        status: 'ordered',
        notes: input.notes,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database error in createProcurementOrder:', error);
    throw new Error('Impossible de créer la commande d’approvisionnement.', { cause: error });
  }
}

export async function receiveProcurementOrder(input: {
  orderId: number;
  pharmacyId: number;
}) {
  try {
    const [order] = await db
      .select()
      .from(procurementOrders)
      .where(
        and(
          eq(procurementOrders.id, input.orderId),
          eq(procurementOrders.pharmacyId, input.pharmacyId)
        )
      )
      .limit(1);

    if (!order) return null;
    if (order.status === 'received') return order;

    const [updated] = await db
      .update(procurementOrders)
      .set({ status: 'received' })
      .where(eq(procurementOrders.id, order.id))
      .returning();

    // Automatically restock pharmacy inventory upon supplier delivery receipt
    if (order.medicationId) {
      const [inv] = await db
        .select()
        .from(pharmacyInventory)
        .where(
          and(
            eq(pharmacyInventory.pharmacyId, input.pharmacyId),
            eq(pharmacyInventory.medicationId, order.medicationId)
          )
        )
        .limit(1);

      if (inv) {
        const nextQty = inv.quantity + order.quantityOrdered;
        const nextStatus = nextQty === 0 ? 'out_of_stock' : nextQty <= 6 ? 'low' : 'available';
        await db
          .update(pharmacyInventory)
          .set({
            quantity: nextQty,
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(pharmacyInventory.id, inv.id));
      }
    }

    return updated;
  } catch (error) {
    console.error('Database error in receiveProcurementOrder:', error);
    throw new Error('Erreur lors de la réception du lot.', { cause: error });
  }
}

export async function upsertPharmacyInventory(input: {
  pharmacyId: number;
  medicationId: number;
  quantity: number;
  priceXaf: number;
}) {
  try {
    const qty = Math.max(0, input.quantity);
    const status = qty <= 0 ? 'out_of_stock' : qty <= 6 ? 'low' : 'available';
    const existing = await db
      .select()
      .from(pharmacyInventory)
      .where(
        and(
          eq(pharmacyInventory.pharmacyId, input.pharmacyId),
          eq(pharmacyInventory.medicationId, input.medicationId)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(pharmacyInventory)
        .set({
          quantity: qty,
          priceXaf: Math.max(0, input.priceXaf),
          status,
          updatedAt: new Date(),
        })
        .where(eq(pharmacyInventory.id, existing[0].id))
        .returning();
      return updated;
    }

    const [inserted] = await db
      .insert(pharmacyInventory)
      .values({
        pharmacyId: input.pharmacyId,
        medicationId: input.medicationId,
        quantity: qty,
        priceXaf: Math.max(0, input.priceXaf),
        status,
      })
      .returning();
    return inserted;
  } catch (error) {
    console.error('Database error in upsertPharmacyInventory:', error);
    throw new Error('Erreur lors de la mise à jour du stock.', { cause: error });
  }
}

export async function deleteInventoryItem(pharmacyId: number, inventoryId: number) {
  try {
    const [deleted] = await db
      .delete(pharmacyInventory)
      .where(
        and(
          eq(pharmacyInventory.id, inventoryId),
          eq(pharmacyInventory.pharmacyId, pharmacyId)
        )
      )
      .returning();
    return deleted ?? null;
  } catch (error) {
    console.error('Database error in deleteInventoryItem:', error);
    throw new Error('Impossible de supprimer ce produit du stock.', { cause: error });
  }
}

export async function addMedicationWithInitialStock(input: {
  pharmacyId: number;
  name: string;
  genericName: string;
  category: string;
  dosage: string;
  form?: string;
  manufacturer?: string;
  description?: string;
  requiresPrescription: boolean;
  quantity: number;
  priceXaf: number;
}) {
  try {
    const [med] = await db
      .insert(medications)
      .values({
        name: input.name,
        genericName: input.genericName,
        category: input.category,
        dosage: input.dosage,
        form: input.form || 'Comprimés',
        manufacturer: input.manufacturer || 'Laboratoire agréé',
        description: input.description || '',
        requiresPrescription: input.requiresPrescription,
      })
      .returning();

    const inv = await upsertPharmacyInventory({
      pharmacyId: input.pharmacyId,
      medicationId: med.id,
      quantity: input.quantity,
      priceXaf: input.priceXaf,
    });

    return { medication: med, inventory: inv };
  } catch (error) {
    console.error('Database error in addMedicationWithInitialStock:', error);
    throw new Error('Erreur lors de l’ajout du médicament.', { cause: error });
  }
}

export async function declareDutyShift(input: {
  pharmacyId: number;
  startDate: string;
  endDate: string;
  shiftType: string;
  notes: string;
}) {
  try {
    const [shift] = await db
      .insert(dutyShifts)
      .values({
        pharmacyId: input.pharmacyId,
        startDate: input.startDate,
        endDate: input.endDate,
        shiftType: input.shiftType,
        notes: input.notes,
        status: 'pending',
      })
      .returning();

    const [pharm] = await db
      .select({ name: pharmacies.name })
      .from(pharmacies)
      .where(eq(pharmacies.id, input.pharmacyId))
      .limit(1);

    await db.insert(notifications).values({
      targetRole: 'admin',
      pharmacyId: input.pharmacyId,
      title: 'Nouvelle déclaration de garde',
      message: `${pharm?.name ?? 'Une pharmacie'} a déclaré une garde (${input.shiftType}) du ${input.startDate} au ${input.endDate}.`,
      isRead: false,
    });

    return shift;
  } catch (error) {
    console.error('Database error in declareDutyShift:', error);
    throw new Error('Impossible de déclarer le tour de garde.', { cause: error });
  }
}

export async function updateCustomerRequestStatus(input: {
  requestId: number;
  pharmacyId: number;
  status: string;
  pharmacyReply: string;
}) {
  try {
    const [existingReq] = await db
      .select()
      .from(customerRequests)
      .where(
        and(
          eq(customerRequests.id, input.requestId),
          eq(customerRequests.pharmacyId, input.pharmacyId)
        )
      )
      .limit(1);

    if (!existingReq) return null;

    if (
      existingReq.status === 'pending' &&
      input.status === 'confirmed' &&
      existingReq.medicationId
    ) {
      const [inv] = await db
        .select()
        .from(pharmacyInventory)
        .where(
          and(
            eq(pharmacyInventory.pharmacyId, input.pharmacyId),
            eq(pharmacyInventory.medicationId, existingReq.medicationId)
          )
        )
        .limit(1);

      if (inv && inv.quantity > 0) {
        const nextQty = Math.max(0, inv.quantity - existingReq.quantityRequested);
        const nextStatus = nextQty === 0 ? 'out_of_stock' : nextQty <= 6 ? 'low' : 'available';
        await db
          .update(pharmacyInventory)
          .set({
            quantity: nextQty,
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(pharmacyInventory.id, inv.id));
      }
    }

    const [updated] = await db
      .update(customerRequests)
      .set({
        status: input.status,
        pharmacyReply: input.pharmacyReply,
      })
      .where(eq(customerRequests.id, existingReq.id))
      .returning();

    if (updated && updated.citizenUid) {
      await db.insert(notifications).values({
        recipientUid: updated.citizenUid,
        targetRole: 'citizen',
        pharmacyId: input.pharmacyId,
        title: `Réponse pour ${updated.medicationName}`,
        message:
          input.pharmacyReply ||
          (input.status === 'confirmed'
            ? 'Votre médicament est disponible et réservé.'
            : 'Statut de votre demande mis à jour.'),
        isRead: false,
      });
    }

    return updated;
  } catch (error) {
    console.error('Database error in updateCustomerRequestStatus:', error);
    throw new Error('Erreur lors de la réponse au client.', { cause: error });
  }
}

export async function updatePrescriptionStatus(input: {
  prescriptionId: number;
  pharmacyId: number;
  status: string;
  pharmacyNotes: string;
  estimatedTotalXaf: number;
}) {
  try {
    const [updated] = await db
      .update(prescriptions)
      .set({
        status: input.status,
        pharmacyNotes: input.pharmacyNotes,
        estimatedTotalXaf: Math.max(0, input.estimatedTotalXaf),
      })
      .where(
        and(
          eq(prescriptions.id, input.prescriptionId),
          eq(prescriptions.pharmacyId, input.pharmacyId)
        )
      )
      .returning();

    if (updated && updated.citizenUid) {
      await db.insert(notifications).values({
        recipientUid: updated.citizenUid,
        targetRole: 'citizen',
        pharmacyId: input.pharmacyId,
        title: `Ordonnance #${updated.id} — ${
          input.status === 'ready'
            ? 'Prête au retrait'
            : input.status === 'preparing'
            ? 'En préparation'
            : input.status === 'completed'
            ? 'Délivrée'
            : 'Mise à jour'
        }`,
        message: input.pharmacyNotes || 'Votre pharmacien a mis à jour le suivi de votre ordonnance.',
        isRead: false,
      });
    }

    return updated ?? null;
  } catch (error) {
    console.error('Database error in updatePrescriptionStatus:', error);
    throw new Error('Erreur lors du suivi de l’ordonnance.', { cause: error });
  }
}

export async function getAdminOverviewData() {
  try {
    const allPharmacies = await db
      .select()
      .from(pharmacies)
      .orderBy(pharmacies.city, pharmacies.name);
    const allShifts = await db
      .select({
        id: dutyShifts.id,
        pharmacyId: dutyShifts.pharmacyId,
        startDate: dutyShifts.startDate,
        endDate: dutyShifts.endDate,
        shiftType: dutyShifts.shiftType,
        status: dutyShifts.status,
        notes: dutyShifts.notes,
        validatedBy: dutyShifts.validatedBy,
        createdAt: dutyShifts.createdAt,
        pharmacyName: pharmacies.name,
        city: pharmacies.city,
        district: pharmacies.district,
      })
      .from(dutyShifts)
      .innerJoin(pharmacies, eq(dutyShifts.pharmacyId, pharmacies.id))
      .orderBy(desc(dutyShifts.createdAt));

    const allCalendars = await db
      .select()
      .from(dutyCalendars)
      .orderBy(desc(dutyCalendars.createdAt));
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const recentRequests = await db
      .select({
        id: customerRequests.id,
        pharmacyId: customerRequests.pharmacyId,
        citizenName: customerRequests.citizenName,
        citizenPhone: customerRequests.citizenPhone,
        medicationName: customerRequests.medicationName,
        quantityRequested: customerRequests.quantityRequested,
        totalXaf: customerRequests.totalXaf,
        deliveryMode: customerRequests.deliveryMode,
        status: customerRequests.status,
        createdAt: customerRequests.createdAt,
        pharmacyName: pharmacies.name,
        city: pharmacies.city,
      })
      .from(customerRequests)
      .innerJoin(pharmacies, eq(customerRequests.pharmacyId, pharmacies.id))
      .orderBy(desc(customerRequests.createdAt))
      .limit(25);

    const allInventory = await db.select().from(pharmacyInventory);
    const allInsurers = await db.select().from(healthInsurers).orderBy(healthInsurers.name);
    const recentClaims = await db
      .select()
      .from(insuranceClaims)
      .orderBy(desc(insuranceClaims.createdAt))
      .limit(12);

    return {
      pharmacies: allPharmacies,
      shifts: allShifts,
      calendars: allCalendars,
      users: allUsers,
      recentRequests,
      insurers: allInsurers,
      recentClaims,
      metrics: {
        totalPharmacies: allPharmacies.length,
        verifiedPharmacies: allPharmacies.filter((p) => p.isVerified).length,
        onDutyPharmacies: allPharmacies.filter((p) => p.isOnDuty).length,
        pendingShifts: allShifts.filter((s) => s.status === 'pending').length,
        publishedCalendars: allCalendars.filter((c) => c.isPublished).length,
        totalStockEntries: allInventory.length,
        totalUsers: allUsers.length,
        totalInsurers: allInsurers.length,
        totalClaims: recentClaims.length,
      },
    };
  } catch (error) {
    console.error('Database error in getAdminOverviewData:', error);
    throw new Error('Impossible de charger les données de supervision.', { cause: error });
  }
}

export async function createPharmacyAdmin(input: {
  name: string;
  city: string;
  district: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  isOnDuty: boolean;
  dutyHours: string;
}) {
  try {
    const [created] = await db
      .insert(pharmacies)
      .values({
        ...input,
        isVerified: true,
        imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database error in createPharmacyAdmin:', error);
    throw new Error('Impossible d’ajouter la pharmacie.', { cause: error });
  }
}

export async function updatePharmacyAdmin(
  id: number,
  updates: Partial<{
    isVerified: boolean;
    isOnDuty: boolean;
    dutyHours: string;
    phone: string;
    address: string;
  }>
) {
  try {
    const [updated] = await db
      .update(pharmacies)
      .set(updates)
      .where(eq(pharmacies.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in updatePharmacyAdmin:', error);
    throw new Error('Erreur lors de la mise à jour de la pharmacie.', { cause: error });
  }
}

export async function validateDutyShiftAdmin(input: {
  shiftId: number;
  status: 'approved' | 'rejected';
  adminName: string;
}) {
  try {
    const [updatedShift] = await db
      .update(dutyShifts)
      .set({
        status: input.status,
        validatedBy: input.adminName,
      })
      .where(eq(dutyShifts.id, input.shiftId))
      .returning();

    if (!updatedShift) return null;

    if (input.status === 'approved') {
      await db
        .update(pharmacies)
        .set({
          isOnDuty: true,
          dutyHours: `${updatedShift.shiftType} (${updatedShift.startDate})`,
        })
        .where(eq(pharmacies.id, updatedShift.pharmacyId));
    }

    await db.insert(notifications).values({
      targetRole: 'pharmacist',
      pharmacyId: updatedShift.pharmacyId,
      title: input.status === 'approved' ? 'Tour de garde validé' : 'Tour de garde refusé',
      message: `Votre garde (${updatedShift.shiftType} du ${updatedShift.startDate}) a été ${
        input.status === 'approved' ? 'approuvée et activée' : 'refusée'
      } par ${input.adminName}.`,
      isRead: false,
    });

    return updatedShift;
  } catch (error) {
    console.error('Database error in validateDutyShiftAdmin:', error);
    throw new Error('Erreur lors de la validation du tour de garde.', { cause: error });
  }
}

export async function createDutyCalendarAdmin(input: {
  title: string;
  city: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  summary: string;
  publishedBy: string;
}) {
  try {
    const [calendar] = await db
      .insert(dutyCalendars)
      .values({
        ...input,
        isPublished: true,
      })
      .returning();

    await db.insert(notifications).values({
      targetRole: 'all',
      title: `Calendrier publié : ${input.city}`,
      message: `${input.title} (${input.periodLabel}) est désormais accessible aux citoyens.`,
      isRead: false,
    });

    return calendar;
  } catch (error) {
    console.error('Database error in createDutyCalendarAdmin:', error);
    throw new Error('Impossible de publier le calendrier.', { cause: error });
  }
}

export async function listUserNotifications(role: string, uid: string, pharmacyId: number | null) {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    return rows.filter((n) => {
      if (n.recipientUid && n.recipientUid === uid) return true;
      if (n.targetRole === 'all') return true;
      if (role === 'admin') return true;
      if (role === 'pharmacist' && n.targetRole === 'pharmacist') {
        return !n.pharmacyId || n.pharmacyId === pharmacyId;
      }
      return n.targetRole === role;
    });
  } catch (error) {
    console.error('Database error in listUserNotifications:', error);
    throw new Error('Impossible de récupérer les notifications.', { cause: error });
  }
}

export async function updatePharmacistOwnPharmacy(
  pharmacyId: number,
  updates: Partial<{
    isOnDuty: boolean;
    dutyHours: string;
    phone: string;
    address: string;
    latitude: number;
    longitude: number;
  }>
) {
  try {
    const [updated] = await db
      .update(pharmacies)
      .set(updates)
      .where(eq(pharmacies.id, pharmacyId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in updatePharmacistOwnPharmacy:', error);
    throw new Error('Impossible de mettre à jour les informations de l’officine.', {
      cause: error,
    });
  }
}

export async function getLatestOfficialNotice() {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.targetRole, 'all'))
      .orderBy(desc(notifications.createdAt))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database error in getLatestOfficialNotice:', error);
    return null;
  }
}

export async function createOfficialNotice(input: { title: string; message: string }) {
  try {
    const [created] = await db
      .insert(notifications)
      .values({
        targetRole: 'all',
        title: input.title,
        message: input.message,
        isRead: false,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database error in createOfficialNotice:', error);
    throw new Error('Impossible de diffuser l’alerte sanitaire.', { cause: error });
  }
}

export async function listDoctors() {
  try {
    return await db
      .select()
      .from(doctors)
      .orderBy(desc(doctors.isOnDuty), desc(doctors.isAvailableOnline), doctors.fullName);
  } catch (error) {
    console.error('Database error in listDoctors:', error);
    throw new Error('Impossible de charger l’annuaire des médecins.', { cause: error });
  }
}

export async function createMedicalConsultation(input: {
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
  pathologyCategory?: string;
  insurerId?: number | null;
  insuranceMemberNumber?: string;
}) {
  try {
    const [doc] = await db.select().from(doctors).where(eq(doctors.id, input.doctorId)).limit(1);
    if (!doc) {
      throw new Error('Médecin introuvable.');
    }
    const useHomeVisit =
      input.consultationMode === 'Médecin à domicile' && doc.homeVisitAvailable;
    const feeXaf = useHomeVisit ? doc.homeVisitFeeXaf : doc.consultationFeeXaf;
    const prefix =
      input.paymentProvider === 'Airtel Money'
        ? 'CON-AIR'
        : input.paymentProvider === 'MTN MoMo'
        ? 'CON-MTN'
        : 'CON-CAB';
    const paymentRef = `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const rxCode = generateRxCode();
    const pathologyCategory = input.pathologyCategory?.trim() || 'Paludisme';
    const insurerId = input.insurerId || null;

    let coveredAmountXaf = 0;
    if (insurerId) {
      const [ins] = await db
        .select()
        .from(healthInsurers)
        .where(eq(healthInsurers.id, insurerId))
        .limit(1);
      if (ins) {
        coveredAmountXaf = Math.round((feeXaf * ins.coverageRatePercent) / 100);
      }
    }

    const [created] = await db
      .insert(medicalConsultations)
      .values({
        doctorId: doc.id,
        citizenUid: input.citizenUid,
        patientName: input.patientName,
        patientPhone: input.patientPhone,
        city: input.city || doc.city,
        district: input.district,
        consultationMode: input.consultationMode,
        urgencyLevel: input.urgencyLevel,
        symptoms: input.symptoms,
        preferredSlot: input.preferredSlot || 'Dès que possible',
        paymentProvider: input.paymentProvider,
        feeXaf,
        paymentRef,
        status: 'pending',
        rxCode,
        pathologyCategory,
        insurerId,
        insuranceMemberNumber: input.insuranceMemberNumber?.trim() || '',
        insuranceStatus: insurerId ? 'preview' : 'none',
        coveredAmountXaf,
      })
      .returning();

    await incrementDiseaseMonthlyStat({
      city: input.city || doc.city,
      pathologyCategory,
      source: 'consultation',
    });

    if (insurerId && created) {
      await upsertInsuranceClaimPreview({
        insurerId,
        consultationId: created.id,
        doctorId: doc.id,
        rxCode,
        sourceType: 'Ordonnance médecin',
        patientName: input.patientName,
        memberNumber: input.insuranceMemberNumber || '',
        city: input.city || doc.city,
        pathologyCategory,
        medicationsSummary: `Consultation ${doc.specialty} (${doc.fullName}) · En attente d'ordonnance`,
        totalAmountXaf: feeXaf,
        note: `Demande de téléconsultation enregistrée auprès de ${doc.fullName}. Aperçu assureur ouvert.`,
      });
    }

    await db.insert(notifications).values({
      targetRole: 'admin',
      recipientUid: input.citizenUid,
      title: `Nouvelle téléconsultation · ${doc.fullName}`,
      message: `${input.patientName} (${input.consultationMode}) · Réf ${paymentRef} · Code ${rxCode}.`,
      isRead: false,
    });

    return {
      ...created,
      doctorName: doc.fullName,
      doctorCategory: doc.category,
      doctorSpecialty: doc.specialty,
      doctorPhone: doc.phone,
      hospitalOrClinic: doc.hospitalOrClinic,
    };
  } catch (error) {
    console.error('Database error in createMedicalConsultation:', error);
    throw error instanceof Error
      ? error
      : new Error('Impossible d’enregistrer la consultation médicale.');
  }
}

export async function listCitizenConsultations(citizenUid: string) {
  try {
    const rows = await db
      .select({
        id: medicalConsultations.id,
        doctorId: medicalConsultations.doctorId,
        citizenUid: medicalConsultations.citizenUid,
        patientName: medicalConsultations.patientName,
        patientPhone: medicalConsultations.patientPhone,
        city: medicalConsultations.city,
        district: medicalConsultations.district,
        consultationMode: medicalConsultations.consultationMode,
        urgencyLevel: medicalConsultations.urgencyLevel,
        symptoms: medicalConsultations.symptoms,
        preferredSlot: medicalConsultations.preferredSlot,
        paymentProvider: medicalConsultations.paymentProvider,
        feeXaf: medicalConsultations.feeXaf,
        paymentRef: medicalConsultations.paymentRef,
        status: medicalConsultations.status,
        doctorNotes: medicalConsultations.doctorNotes,
        prescriptionSummary: medicalConsultations.prescriptionSummary,
        rxCode: medicalConsultations.rxCode,
        pathologyCategory: medicalConsultations.pathologyCategory,
        insurerId: medicalConsultations.insurerId,
        insuranceMemberNumber: medicalConsultations.insuranceMemberNumber,
        insuranceStatus: medicalConsultations.insuranceStatus,
        coveredAmountXaf: medicalConsultations.coveredAmountXaf,
        scannedAt: medicalConsultations.scannedAt,
        createdAt: medicalConsultations.createdAt,
        doctorName: doctors.fullName,
        doctorCategory: doctors.category,
        doctorSpecialty: doctors.specialty,
        doctorPhone: doctors.phone,
        hospitalOrClinic: doctors.hospitalOrClinic,
      })
      .from(medicalConsultations)
      .innerJoin(doctors, eq(medicalConsultations.doctorId, doctors.id))
      .where(eq(medicalConsultations.citizenUid, citizenUid))
      .orderBy(desc(medicalConsultations.createdAt));
    return rows;
  } catch (error) {
    console.error('Database error in listCitizenConsultations:', error);
    return [];
  }
}

export async function listAllConsultationsAdmin() {
  try {
    return await db
      .select({
        id: medicalConsultations.id,
        doctorId: medicalConsultations.doctorId,
        citizenUid: medicalConsultations.citizenUid,
        patientName: medicalConsultations.patientName,
        patientPhone: medicalConsultations.patientPhone,
        city: medicalConsultations.city,
        district: medicalConsultations.district,
        consultationMode: medicalConsultations.consultationMode,
        urgencyLevel: medicalConsultations.urgencyLevel,
        symptoms: medicalConsultations.symptoms,
        preferredSlot: medicalConsultations.preferredSlot,
        paymentProvider: medicalConsultations.paymentProvider,
        feeXaf: medicalConsultations.feeXaf,
        paymentRef: medicalConsultations.paymentRef,
        status: medicalConsultations.status,
        doctorNotes: medicalConsultations.doctorNotes,
        prescriptionSummary: medicalConsultations.prescriptionSummary,
        rxCode: medicalConsultations.rxCode,
        pathologyCategory: medicalConsultations.pathologyCategory,
        insurerId: medicalConsultations.insurerId,
        insuranceMemberNumber: medicalConsultations.insuranceMemberNumber,
        insuranceStatus: medicalConsultations.insuranceStatus,
        coveredAmountXaf: medicalConsultations.coveredAmountXaf,
        scannedAt: medicalConsultations.scannedAt,
        createdAt: medicalConsultations.createdAt,
        doctorName: doctors.fullName,
        doctorCategory: doctors.category,
        doctorSpecialty: doctors.specialty,
        doctorPhone: doctors.phone,
        hospitalOrClinic: doctors.hospitalOrClinic,
      })
      .from(medicalConsultations)
      .innerJoin(doctors, eq(medicalConsultations.doctorId, doctors.id))
      .orderBy(desc(medicalConsultations.createdAt));
  } catch (error) {
    console.error('Database error in listAllConsultationsAdmin:', error);
    throw new Error('Impossible de charger les téléconsultations.', { cause: error });
  }
}

export async function updateMedicalConsultationStatus(input: {
  consultationId: number;
  status: string;
  doctorNotes: string;
  prescriptionSummary: string;
  pathologyCategory?: string;
}) {
  try {
    const [existing] = await db
      .select()
      .from(medicalConsultations)
      .where(eq(medicalConsultations.id, input.consultationId))
      .limit(1);
    if (!existing) return null;

    const rxCode = existing.rxCode || generateRxCode();
    const pathologyCategory =
      input.pathologyCategory?.trim() || existing.pathologyCategory || 'Médecine générale';

    const estimatedMedCost = input.prescriptionSummary
      ? await estimateMedicationsCostForPharmacy(input.prescriptionSummary)
      : existing.feeXaf;

    let insuranceStatus = existing.insuranceStatus;
    let coveredAmountXaf = existing.coveredAmountXaf;

    if (existing.insurerId && input.prescriptionSummary.trim()) {
      const claimRes = await upsertInsuranceClaimPreview({
        insurerId: existing.insurerId,
        consultationId: existing.id,
        doctorId: existing.doctorId,
        rxCode,
        sourceType: 'Ordonnance médecin',
        patientName: existing.patientName,
        memberNumber: existing.insuranceMemberNumber,
        city: existing.city,
        pathologyCategory,
        medicationsSummary: input.prescriptionSummary.trim(),
        totalAmountXaf: estimatedMedCost,
        note: 'Aperçu transmis automatiquement à la mutuelle / assureur dès prescription médicale.',
      });
      if (claimRes) {
        insuranceStatus = claimRes.claim.status;
        coveredAmountXaf = claimRes.claim.coveredAmountXaf;
      }
    }

    const [updated] = await db
      .update(medicalConsultations)
      .set({
        status: input.status,
        doctorNotes: input.doctorNotes,
        prescriptionSummary: input.prescriptionSummary,
        rxCode,
        pathologyCategory,
        insuranceStatus,
        coveredAmountXaf,
      })
      .where(eq(medicalConsultations.id, input.consultationId))
      .returning();

    if (!updated) return null;

    if (input.prescriptionSummary.trim()) {
      await incrementDiseaseMonthlyStat({
        city: updated.city,
        pathologyCategory,
        source: 'prescription',
      });
    }

    if (updated.citizenUid) {
      await db.insert(notifications).values({
        recipientUid: updated.citizenUid,
        targetRole: 'citizen',
        title: `Téléconsultation ${updated.paymentRef}`,
        message: `Statut actualisé (${updated.status}). ${
          input.prescriptionSummary
            ? `Ordonnance numérique ${rxCode} prête à scanner en pharmacie.`
            : input.doctorNotes || ''
        }`,
        isRead: false,
      });
    }
    return updated;
  } catch (error) {
    console.error('Database error in updateMedicalConsultationStatus:', error);
    throw new Error('Impossible de mettre à jour la consultation.', { cause: error });
  }
}

export async function updateDoctorStatusAdmin(
  doctorId: number,
  updates: Partial<{
    isOnDuty: boolean;
    isAvailableOnline: boolean;
    dutyHours: string;
    consultationFeeXaf: number;
  }>
) {
  try {
    const [updated] = await db
      .update(doctors)
      .set(updates)
      .where(eq(doctors.id, doctorId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in updateDoctorStatusAdmin:', error);
    throw new Error('Impossible de mettre à jour le médecin.', { cause: error });
  }
}

export async function createDoctorAdmin(input: {
  fullName: string;
  category: string;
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
  dutyHours: string;
  bio: string;
}) {
  try {
    const [created] = await db
      .insert(doctors)
      .values({
        ...input,
        isAvailableOnline: true,
        languages: 'Français · Lingala · Kituba',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database error in createDoctorAdmin:', error);
    throw new Error('Impossible d’ajouter le médecin.', { cause: error });
  }
}

export async function listHealthGuides() {
  try {
    return await db.select().from(healthGuides).orderBy(healthGuides.id);
  } catch (error) {
    console.error('Database error in listHealthGuides:', error);
    throw new Error('Impossible de charger les guides santé.', { cause: error });
  }
}

export async function listHealthFacilities() {
  try {
    return await db
      .select()
      .from(healthFacilities)
      .orderBy(desc(healthFacilities.isOpen24h), healthFacilities.city, healthFacilities.name);
  } catch (error) {
    console.error('Database error in listHealthFacilities:', error);
    throw new Error('Impossible de charger les établissements de santé.', { cause: error });
  }
}

export async function listHealthInsurers() {
  try {
    return await db
      .select()
      .from(healthInsurers)
      .where(eq(healthInsurers.isActive, true))
      .orderBy(healthInsurers.name);
  } catch (error) {
    console.error('Database error in listHealthInsurers:', error);
    throw new Error('Impossible de charger l’annuaire des assureurs santé.', { cause: error });
  }
}

export async function listDiseaseMonthlyStats(filters?: {
  monthKey?: string;
  city?: string;
  category?: string;
}) {
  try {
    const allRows = await db
      .select()
      .from(diseaseMonthlyStats)
      .orderBy(diseaseMonthlyStats.monthKey, desc(diseaseMonthlyStats.casesCount));

    const months = Array.from(
      new Map(allRows.map((r) => [r.monthKey, r.monthLabel])).entries()
    ).map(([key, label]) => ({ key, label }));
    const cities = Array.from(new Set(allRows.map((r) => r.city))).sort();
    const categories = Array.from(new Set(allRows.map((r) => r.category))).sort();

    const filtered = allRows.filter((r) => {
      if (filters?.monthKey && filters.monthKey !== 'ALL' && r.monthKey !== filters.monthKey) {
        return false;
      }
      if (filters?.city && filters.city !== 'Toutes' && r.city !== filters.city) {
        return false;
      }
      if (filters?.category && filters.category !== 'Toutes' && r.category !== filters.category) {
        return false;
      }
      return true;
    });

    const monthlyMap = new Map<
      string,
      {
        monthKey: string;
        monthLabel: string;
        totalCases: number;
        totalConsultations: number;
        totalPrescriptions: number;
      }
    >();
    for (const r of allRows) {
      if (filters?.city && filters.city !== 'Toutes' && r.city !== filters.city) continue;
      if (filters?.category && filters.category !== 'Toutes' && r.category !== filters.category) {
        continue;
      }
      const cur = monthlyMap.get(r.monthKey) ?? {
        monthKey: r.monthKey,
        monthLabel: r.monthLabel,
        totalCases: 0,
        totalConsultations: 0,
        totalPrescriptions: 0,
      };
      cur.totalCases += r.casesCount;
      cur.totalConsultations += r.consultationsCount;
      cur.totalPrescriptions += r.prescriptionsCount;
      monthlyMap.set(r.monthKey, cur);
    }

    const diseaseMap = new Map<
      string,
      {
        category: string;
        diseaseName: string;
        totalCases: number;
        totalPrescriptions: number;
        avgCostXaf: number;
        alertLevel: string;
        preventionTip: string;
      }
    >();
    for (const r of filtered) {
      const cur = diseaseMap.get(r.category) ?? {
        category: r.category,
        diseaseName: r.diseaseName,
        totalCases: 0,
        totalPrescriptions: 0,
        avgCostXaf: r.avgTreatmentCostXaf,
        alertLevel: r.alertLevel,
        preventionTip: r.preventionTip,
      };
      cur.totalCases += r.casesCount;
      cur.totalPrescriptions += r.prescriptionsCount;
      if (r.alertLevel === 'Élevé') cur.alertLevel = 'Élevé';
      diseaseMap.set(r.category, cur);
    }

    return {
      rows: filtered,
      months,
      cities,
      categories,
      totalsByMonth: Array.from(monthlyMap.values()).sort((a, b) =>
        a.monthKey.localeCompare(b.monthKey)
      ),
      totalsByDisease: Array.from(diseaseMap.values()).sort(
        (a, b) => b.totalCases - a.totalCases
      ),
    };
  } catch (error) {
    console.error('Database error in listDiseaseMonthlyStats:', error);
    throw new Error('Impossible de charger les statistiques épidémiologiques.', { cause: error });
  }
}

export async function lookupPrescriptionByCode(input: { code: string; pharmacyId: number }) {
  try {
    const cleanCode = input.code.trim().toUpperCase();
    if (!cleanCode) return null;

    const pharmacyInv = await db
      .select({
        medicationId: medications.id,
        medicationName: medications.name,
        genericName: medications.genericName,
        dosage: medications.dosage,
        quantity: pharmacyInventory.quantity,
        priceXaf: pharmacyInventory.priceXaf,
        status: pharmacyInventory.status,
      })
      .from(pharmacyInventory)
      .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id))
      .where(eq(pharmacyInventory.pharmacyId, input.pharmacyId));

    const matchInventoryItems = (medsText: string) => {
      const lowered = medsText.toLowerCase();
      return pharmacyInv.filter((item) => {
        const firstWord = item.medicationName.toLowerCase().split(' ')[0];
        const genericWord = item.genericName.toLowerCase().split(' ')[0];
        return (
          (firstWord.length >= 4 && lowered.includes(firstWord)) ||
          (genericWord.length >= 4 && lowered.includes(genericWord))
        );
      });
    };

    // 1. Check prescriptions table first
    const [rxRow] = await db
      .select()
      .from(prescriptions)
      .where(eq(prescriptions.rxCode, cleanCode))
      .limit(1);

    if (rxRow) {
      const insurer = rxRow.insurerId
        ? (
            await db
              .select()
              .from(healthInsurers)
              .where(eq(healthInsurers.id, rxRow.insurerId))
              .limit(1)
          )[0] ?? null
        : null;
      const [pharm] = await db
        .select()
        .from(pharmacies)
        .where(eq(pharmacies.id, rxRow.pharmacyId))
        .limit(1);

      const matched = matchInventoryItems(rxRow.medicationsList);
      const estimatedTotal =
        rxRow.estimatedTotalXaf > 0
          ? rxRow.estimatedTotalXaf
          : matched.reduce((s, m) => s + m.priceXaf, 0) || 9500;
      const rate = insurer?.coverageRatePercent ?? 0;
      const covered = rate > 0 ? Math.round((estimatedTotal * rate) / 100) : 0;

      return {
        found: true,
        rxCode: rxRow.rxCode,
        sourceKind: 'prescription' as const,
        sourceId: rxRow.id,
        doctorName: 'Prescription déposée en ligne',
        doctorSpecialty: rxRow.pathologyCategory,
        hospitalOrClinic: pharm?.name || 'Officine PharmaGarde',
        patientName: rxRow.citizenName,
        patientPhoneMasked: maskPhone(rxRow.citizenPhone),
        city: pharm?.city || 'Brazzaville',
        pathologyCategory: rxRow.pathologyCategory,
        medicationsSummary: rxRow.medicationsList,
        estimatedTotalXaf: estimatedTotal,
        insurer,
        insuranceMemberNumberMasked: maskMemberNumber(rxRow.insuranceMemberNumber),
        insuranceStatus: rxRow.insuranceStatus,
        coverageRatePercent: rate,
        coveredAmountXaf: covered,
        patientCopayXaf: Math.max(0, estimatedTotal - covered),
        alreadyScannedAt: rxRow.scannedAt ? rxRow.scannedAt.toISOString() : null,
        alreadyScannedByPharmacyId: rxRow.scannedByPharmacyId ?? null,
        matchedInventory: matched.map((m) => ({
          medicationId: m.medicationId,
          medicationName: m.medicationName,
          dosage: m.dosage,
          quantity: m.quantity,
          priceXaf: m.priceXaf,
          status: m.status,
        })),
      };
    }

    // 2. Check medicalConsultations by rxCode or paymentRef
    const [consultRow] = await db
      .select()
      .from(medicalConsultations)
      .where(
        or(
          eq(medicalConsultations.rxCode, cleanCode),
          eq(medicalConsultations.paymentRef, cleanCode)
        )
      )
      .limit(1);

    if (consultRow) {
      const [doc] = await db
        .select()
        .from(doctors)
        .where(eq(doctors.id, consultRow.doctorId))
        .limit(1);
      const insurer = consultRow.insurerId
        ? (
            await db
              .select()
              .from(healthInsurers)
              .where(eq(healthInsurers.id, consultRow.insurerId))
              .limit(1)
          )[0] ?? null
        : null;
      const medsText =
        consultRow.prescriptionSummary ||
        `Consultation ${doc?.specialty || ''} — En attente de précision médicamenteuse`;
      const matched = matchInventoryItems(medsText);
      const estimatedTotal =
        matched.reduce((s, m) => s + m.priceXaf, 0) ||
        (consultRow.prescriptionSummary ? 12500 : consultRow.feeXaf);
      const rate = insurer?.coverageRatePercent ?? 0;
      const covered = rate > 0 ? Math.round((estimatedTotal * rate) / 100) : 0;

      return {
        found: true,
        rxCode: consultRow.rxCode || consultRow.paymentRef,
        sourceKind: 'consultation' as const,
        sourceId: consultRow.id,
        doctorName: doc?.fullName || 'Médecin téléconsultation',
        doctorSpecialty: doc?.specialty || consultRow.pathologyCategory,
        hospitalOrClinic: doc?.hospitalOrClinic || 'Réseau Téléconsultation Congo',
        patientName: consultRow.patientName,
        patientPhoneMasked: maskPhone(consultRow.patientPhone),
        city: consultRow.city,
        pathologyCategory: consultRow.pathologyCategory,
        medicationsSummary: medsText,
        estimatedTotalXaf: estimatedTotal,
        insurer,
        insuranceMemberNumberMasked: maskMemberNumber(consultRow.insuranceMemberNumber),
        insuranceStatus: consultRow.insuranceStatus,
        coverageRatePercent: rate,
        coveredAmountXaf: covered,
        patientCopayXaf: Math.max(0, estimatedTotal - covered),
        alreadyScannedAt: consultRow.scannedAt ? consultRow.scannedAt.toISOString() : null,
        alreadyScannedByPharmacyId: consultRow.scannedByPharmacyId ?? null,
        matchedInventory: matched.map((m) => ({
          medicationId: m.medicationId,
          medicationName: m.medicationName,
          dosage: m.dosage,
          quantity: m.quantity,
          priceXaf: m.priceXaf,
          status: m.status,
        })),
      };
    }

    // 3. Fallback: check standalone seeded insuranceClaims by rxCode
    const [claimRow] = await db
      .select()
      .from(insuranceClaims)
      .where(eq(insuranceClaims.rxCode, cleanCode))
      .limit(1);

    if (claimRow) {
      const [insurer] = await db
        .select()
        .from(healthInsurers)
        .where(eq(healthInsurers.id, claimRow.insurerId))
        .limit(1);
      const doc = claimRow.doctorId
        ? (
            await db
              .select()
              .from(doctors)
              .where(eq(doctors.id, claimRow.doctorId))
              .limit(1)
          )[0] ?? null
        : null;
      const matched = matchInventoryItems(claimRow.medicationsSummary);

      return {
        found: true,
        rxCode: claimRow.rxCode,
        sourceKind: claimRow.prescriptionId ? ('prescription' as const) : ('consultation' as const),
        sourceId: claimRow.prescriptionId || claimRow.consultationId || claimRow.id,
        doctorName: doc?.fullName || 'Médecin prescripteur agréé',
        doctorSpecialty: doc?.specialty || claimRow.pathologyCategory,
        hospitalOrClinic: doc?.hospitalOrClinic || 'Réseau Sanitaire Congo',
        patientName: claimRow.patientMaskedName,
        patientPhoneMasked: '+242 06 *** ** 00',
        city: claimRow.city,
        pathologyCategory: claimRow.pathologyCategory,
        medicationsSummary: claimRow.medicationsSummary,
        estimatedTotalXaf: claimRow.totalAmountXaf,
        insurer: insurer ?? null,
        insuranceMemberNumberMasked: claimRow.memberNumberMasked,
        insuranceStatus: claimRow.status,
        coverageRatePercent: claimRow.coverageRatePercent,
        coveredAmountXaf: claimRow.coveredAmountXaf,
        patientCopayXaf: claimRow.patientCopayXaf,
        alreadyScannedAt: null,
        alreadyScannedByPharmacyId: null,
        matchedInventory: matched.map((m) => ({
          medicationId: m.medicationId,
          medicationName: m.medicationName,
          dosage: m.dosage,
          quantity: m.quantity,
          priceXaf: m.priceXaf,
          status: m.status,
        })),
      };
    }

    return null;
  } catch (error) {
    console.error('Database error in lookupPrescriptionByCode:', error);
    throw new Error('Erreur lors de la vérification du code ordonnance.', { cause: error });
  }
}

export async function scanAndImportPrescription(input: {
  code: string;
  pharmacyId: number;
  pharmacistName: string;
  importToQueue?: boolean;
}) {
  try {
    const lookup = await lookupPrescriptionByCode({
      code: input.code,
      pharmacyId: input.pharmacyId,
    });
    if (!lookup) return null;

    const now = new Date();
    const [pharm] = await db
      .select()
      .from(pharmacies)
      .where(eq(pharmacies.id, input.pharmacyId))
      .limit(1);

    // Stamp scanned timestamp on consultation or prescription
    if (lookup.sourceKind === 'consultation') {
      await db
        .update(medicalConsultations)
        .set({
          scannedAt: now,
          scannedByPharmacyId: input.pharmacyId,
        })
        .where(eq(medicalConsultations.rxCode, lookup.rxCode));
    } else {
      await db
        .update(prescriptions)
        .set({
          scannedAt: now,
          scannedByPharmacyId: input.pharmacyId,
        })
        .where(eq(prescriptions.rxCode, lookup.rxCode));
    }

    // Link pharmacyId on matching insurance claim if present
    await db
      .update(insuranceClaims)
      .set({ pharmacyId: input.pharmacyId })
      .where(eq(insuranceClaims.rxCode, lookup.rxCode));

    let importedPrescription = null;
    if (input.importToQueue) {
      const existingInPharmacy = await db
        .select()
        .from(prescriptions)
        .where(
          and(
            eq(prescriptions.pharmacyId, input.pharmacyId),
            eq(prescriptions.rxCode, lookup.rxCode)
          )
        )
        .limit(1);

      if (existingInPharmacy.length > 0) {
        const [updatedRx] = await db
          .update(prescriptions)
          .set({
            status:
              existingInPharmacy[0].status === 'pending'
                ? 'preparing'
                : existingInPharmacy[0].status,
            scannedAt: now,
            scannedByPharmacyId: input.pharmacyId,
            pharmacyNotes:
              existingInPharmacy[0].pharmacyNotes ||
              `Ordonnance scannée et prise en charge par ${input.pharmacistName}.`,
          })
          .where(eq(prescriptions.id, existingInPharmacy[0].id))
          .returning();
        importedPrescription = updatedRx;
      } else {
        const [insertedRx] = await db
          .insert(prescriptions)
          .values({
            pharmacyId: input.pharmacyId,
            citizenName: lookup.patientName,
            citizenPhone: lookup.patientPhoneMasked,
            deliveryMode: 'Retrait au comptoir (Ordonnance scannée)',
            deliveryAddress: '',
            medicationsList: lookup.medicationsSummary,
            urgency: 'Urgent (garde / scan officinal)',
            attachmentName: `SCAN-${lookup.rxCode}`,
            status: 'preparing',
            pharmacyNotes: `Scannée au comptoir par ${input.pharmacistName}. ${
              lookup.insurer
                ? `Prise en charge ${lookup.insurer.shortName} (${lookup.coverageRatePercent}%).`
                : ''
            }`,
            estimatedTotalXaf: lookup.estimatedTotalXaf,
            rxCode: lookup.rxCode,
            pathologyCategory: lookup.pathologyCategory,
            insurerId: lookup.insurer?.id ?? null,
            insuranceMemberNumber: lookup.insuranceMemberNumberMasked,
            insuranceStatus: lookup.insuranceStatus,
            coveredAmountXaf: lookup.coveredAmountXaf,
            scannedAt: now,
            scannedByPharmacyId: input.pharmacyId,
          })
          .returning();
        importedPrescription = insertedRx;
      }
    }

    if (lookup.insurer) {
      await db.insert(notifications).values({
        targetRole: 'insurer',
        pharmacyId: input.pharmacyId,
        title: `Ordonnance ${lookup.rxCode} scannée en pharmacie`,
        message: `${pharm?.name || 'Officine'} (${pharm?.city || 'Congo'}) a vérifié et préparé l’ordonnance pour ${lookup.patientName}.`,
        isRead: false,
      });
    }

    return {
      lookup: {
        ...lookup,
        alreadyScannedAt: now.toISOString(),
        alreadyScannedByPharmacyId: input.pharmacyId,
      },
      importedPrescription,
    };
  } catch (error) {
    console.error('Database error in scanAndImportPrescription:', error);
    throw new Error('Impossible d’enregistrer le scan de l’ordonnance.', { cause: error });
  }
}

export async function getInsurerDashboardData(insurerId: number) {
  try {
    const [insurer] = await db
      .select()
      .from(healthInsurers)
      .where(eq(healthInsurers.id, insurerId))
      .limit(1);

    if (!insurer) return null;

    const claimsRows = await db
      .select()
      .from(insuranceClaims)
      .where(eq(insuranceClaims.insurerId, insurer.id))
      .orderBy(desc(insuranceClaims.createdAt));

    const allPharmacies = await db.select().from(pharmacies);
    const allDoctors = await db.select().from(doctors);
    const pharmMap = new Map(allPharmacies.map((p) => [p.id, p]));
    const docMap = new Map(allDoctors.map((d) => [d.id, d]));

    const claims = claimsRows.map((c) => ({
      ...c,
      insurerName: insurer.name,
      pharmacyName: c.pharmacyId ? pharmMap.get(c.pharmacyId)?.name : undefined,
      doctorName: c.doctorId ? docMap.get(c.doctorId)?.fullName : undefined,
    }));

    const recentConsultationsWithRx = await db
      .select({
        id: medicalConsultations.id,
        rxCode: medicalConsultations.rxCode,
        doctorId: medicalConsultations.doctorId,
        city: medicalConsultations.city,
        pathologyCategory: medicalConsultations.pathologyCategory,
        prescriptionSummary: medicalConsultations.prescriptionSummary,
        patientName: medicalConsultations.patientName,
        insuranceStatus: medicalConsultations.insuranceStatus,
        coveredAmountXaf: medicalConsultations.coveredAmountXaf,
        scannedAt: medicalConsultations.scannedAt,
        createdAt: medicalConsultations.createdAt,
        doctorName: doctors.fullName,
        doctorSpecialty: doctors.specialty,
        hospitalOrClinic: doctors.hospitalOrClinic,
      })
      .from(medicalConsultations)
      .innerJoin(doctors, eq(medicalConsultations.doctorId, doctors.id))
      .where(eq(medicalConsultations.insurerId, insurer.id))
      .orderBy(desc(medicalConsultations.createdAt));

    const previewCount = claims.filter((c) => c.status === 'preview').length;
    const approvedCount = claims.filter(
      (c) => c.status === 'pre_approved' || c.status === 'validated'
    ).length;
    const totalCoveredXaf = claims
      .filter((c) => c.status !== 'rejected')
      .reduce((s, c) => s + c.coveredAmountXaf, 0);
    const totalCopayXaf = claims
      .filter((c) => c.status !== 'rejected')
      .reduce((s, c) => s + c.patientCopayXaf, 0);

    const diseaseStats = await listDiseaseMonthlyStats({});

    return {
      insurer,
      claims,
      doctorPreviews: recentConsultationsWithRx.map((c) => ({
        ...c,
        patientMaskedName: maskPatientName(c.patientName),
      })),
      diseaseStats,
      metrics: {
        totalClaims: claims.length,
        previewCount,
        approvedCount,
        totalCoveredXaf,
        totalCopayXaf,
        partnerPharmaciesCount: insurer.partnerPharmaciesCount,
        partnerDoctorsCount: allDoctors.length,
      },
    };
  } catch (error) {
    console.error('Database error in getInsurerDashboardData:', error);
    throw new Error('Impossible de charger le portail assureur.', { cause: error });
  }
}

export async function reviewInsuranceClaim(input: {
  claimId: number;
  insurerId: number;
  status: 'pre_approved' | 'validated' | 'rejected';
  insurerNote: string;
  reviewerName: string;
}) {
  try {
    const [existing] = await db
      .select()
      .from(insuranceClaims)
      .where(
        and(eq(insuranceClaims.id, input.claimId), eq(insuranceClaims.insurerId, input.insurerId))
      )
      .limit(1);

    if (!existing) return null;

    const [updated] = await db
      .update(insuranceClaims)
      .set({
        status: input.status,
        insurerNote: input.insurerNote,
        reviewedBy: input.reviewerName,
        reviewedAt: new Date(),
      })
      .where(eq(insuranceClaims.id, existing.id))
      .returning();

    if (existing.consultationId) {
      await db
        .update(medicalConsultations)
        .set({ insuranceStatus: input.status })
        .where(eq(medicalConsultations.id, existing.consultationId));
    }

    if (existing.prescriptionId) {
      await db
        .update(prescriptions)
        .set({ insuranceStatus: input.status })
        .where(eq(prescriptions.id, existing.prescriptionId));
    }

    if (existing.pharmacyId) {
      await db.insert(notifications).values({
        targetRole: 'pharmacist',
        pharmacyId: existing.pharmacyId,
        title: `Accord assureur ${existing.rxCode} (${input.status})`,
        message: `${input.reviewerName} a mis à jour le dossier ${existing.rxCode} : ${
          input.insurerNote || input.status
        }`,
        isRead: false,
      });
    }

    return updated;
  } catch (error) {
    console.error('Database error in reviewInsuranceClaim:', error);
    throw new Error('Impossible de mettre à jour la prise en charge assureur.', { cause: error });
  }
}

export const NATIONAL_CLINICAL_PROTOCOLS = [
  {
    id: 'prot-palu-simple',
    pathologyCategory: 'Paludisme',
    title: 'Paludisme simple à Plasmodium falciparum (Adulte & Enfant > 5 kg)',
    targetGroup: 'Médecins · Infirmiers CSI · Pharmaciens',
    firstLinePrescription:
      'Coartem 80/480 mg (Artéméther + Luméfantrine) · 2 prises/jour pendant 3 jours avec repas gras + Doliprane si fièvre > 38,5°C',
    dosageGuidance:
      'Adulte >= 35 kg : 4 cp à H0, H8, H24, H36, H48, H60. Confirmer par TDR ou goutte épaisse avant prescription.',
    contraindications:
      'Éviter au 1er trimestre de grossesse (privilégier quinine orale ou protocole obstétrical). Si signes de gravité, orienter immédiatement vers Artésunate IV.',
    ministryReference: 'PNLP Congo · Protocole National Antipaludique',
  },
  {
    id: 'prot-palu-grave',
    pathologyCategory: 'Paludisme',
    title: 'Paludisme grave (troubles de conscience, convulsions, détresse)',
    targetGroup: 'Médecins Urgentistes · Hôpitaux de Base & CHU',
    firstLinePrescription:
      'Artésunate Injectable 60 mg IV/IM à H0, H12, H24 puis 1x/jour + relais CTA complet dès tolérance orale',
    dosageGuidance:
      '2,4 mg/kg IV/IM (3 mg/kg chez enfant < 20 kg). Surveiller glycémie et hémoglobine.',
    contraindications:
      'Surveillance hospitalière obligatoire ; ne jamais retarder la 1ère dose injectable.',
    ministryReference: 'PNLP / OMS Congo · Urgences Hospitalières',
  },
  {
    id: 'prot-ped-fievre',
    pathologyCategory: 'Affections pédiatriques & Fièvres',
    title: 'Fièvre aiguë et déshydratation pédiatrique',
    targetGroup: 'Pédiatres · Généralistes · Sages-femmes',
    firstLinePrescription:
      'Efferalgan Pédiatrique (15 mg/kg/6h) + Sérum Réhydratation Orale (SRO) après chaque selle liquide + Zinc 20 mg/j (10 jours)',
    dosageGuidance:
      'Paracétamol max 60 mg/kg/24h en 4 prises. SRO : 50 à 100 ml après chaque selle chez < 2 ans.',
    contraindications:
      'Éviter l’ibuprofène/aspirine chez le nourrisson fébrile déshydraté ou en suspicion de dengue/paludisme.',
    ministryReference: 'Direction Santé Mère-Enfant · Congo',
  },
  {
    id: 'prot-resp-asthme',
    pathologyCategory: 'Infections respiratoires & Asthme',
    title: 'Crise d’asthme légère à modérée & Infection respiratoire basse',
    targetGroup: 'Pneumologues · Médecins de garde · Pharmaciens',
    firstLinePrescription:
      'Ventoline 100 µg (2 à 4 bouffées toutes les 20 min x 3 si crise) · Azithromycine 250 mg ou Augmentin 1 g si surinfection bactérienne documentée',
    dosageGuidance:
      'Réévaluer la saturation et la fréquence respiratoire après 1 heure. Antibiothérapie uniquement sur foyer infectieux confirmé.',
    contraindications:
      'Vérifier l’allergie aux pénicillines avant Augmentin. Bêta-bloquants contre-indiqués chez l’asthmatique.',
    ministryReference: 'Guide Thérapeutique National · Pneumologie',
  },
  {
    id: 'prot-hta',
    pathologyCategory: 'Hypertension & Cardiologie',
    title: 'Hypertension artérielle essentielle non compliquée',
    targetGroup: 'Cardiologues · Généralistes · Pharmaciens',
    firstLinePrescription:
      'Amlor 5 mg (Amlodipine) 1 gélule/jour le matin + mesures hygiéno-diététiques (réduction sel)',
    dosageGuidance:
      'Contrôle tensionnel à J15 et J30 ; ajustement à 10 mg ou bithérapie selon cible < 140/90 mmHg.',
    contraindications:
      'Surveiller œdèmes des membres inférieurs ; bilan créatinine/kaliémie annuel.',
    ministryReference: 'Programme National Maladies Non Transmissibles',
  },
  {
    id: 'prot-diabete',
    pathologyCategory: 'Diabète & Endocrinologie',
    title: 'Suivi glycémique & Traitement basal par Insuline',
    targetGroup: 'Endocrinologues · Généralistes · Pharmaciens',
    firstLinePrescription:
      'Insuline Lantus SoloStar (1 injection sous-cutanée à heure fixe) + bandelettes glycémiques',
    dosageGuidance:
      'Conserver les stylos non ouverts entre 2°C et 8°C (jamais au congélateur). Rotation des sites d’injection.',
    contraindications:
      'Risque d’hypoglycémie : éduquer le patient aux signes d’alerte (sueurs, tremblements) et resucrage immédiat.',
    ministryReference: 'Direction Lutte Contre le Diabète · MSP',
  },
];

export async function getPublicMinistryData() {
  try {
    const [controls, epidemics, corps, pvCountRows] = await Promise.all([
      db.select().from(medicationControls).orderBy(desc(medicationControls.inspectedAt)),
      db.select().from(epidemicAlerts).orderBy(desc(epidemicAlerts.updatedAt)),
      db.select().from(healthCorpsMembers).orderBy(healthCorpsMembers.branchName, healthCorpsMembers.city),
      db.select().from(pharmacovigilanceReports).orderBy(desc(pharmacovigilanceReports.createdAt)),
    ]);

    return {
      medicationControls: controls,
      epidemicAlerts: epidemics,
      healthCorps: corps,
      clinicalProtocols: NATIONAL_CLINICAL_PROTOCOLS,
      pharmacovigilanceSummary: pvCountRows.map((r) => ({
        id: r.id,
        ticketCode: r.ticketCode,
        reporterType: r.reporterType,
        city: r.city,
        medicationName: r.medicationName,
        batchNumber: r.batchNumber,
        severity: r.severity,
        status: r.status,
        ministryActionNote: r.ministryActionNote,
        createdAt: r.createdAt,
      })),
    };
  } catch (error) {
    console.error('Database error in getPublicMinistryData:', error);
    throw new Error('Impossible de charger les données de veille du Ministère.', { cause: error });
  }
}

export async function createPharmacovigilanceReport(input: {
  reporterType: string;
  reporterName: string;
  reporterPhone: string;
  city: string;
  pharmacyOrSource: string;
  medicationName: string;
  batchNumber: string;
  severity: string;
  description: string;
}) {
  try {
    const ticketCode = `PV-CG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [created] = await db
      .insert(pharmacovigilanceReports)
      .values({
        ticketCode,
        reporterType: input.reporterType,
        reporterName: maskPatientName(input.reporterName),
        reporterPhoneMasked: input.reporterPhone ? maskPhone(input.reporterPhone) : '',
        city: input.city,
        pharmacyOrSource: input.pharmacyOrSource,
        medicationName: input.medicationName,
        batchNumber: input.batchNumber,
        severity: input.severity,
        description: input.description,
        status: 'submitted',
        ministryActionNote: 'Signalement reçu — en attente d’évaluation par la Direction de la Pharmacie.',
      })
      .returning();

    await db.insert(notifications).values({
      targetRole: 'admin',
      title: `Pharmacovigilance ${ticketCode} · ${input.city}`,
      message: `${input.reporterType} signale « ${input.medicationName} » (${input.severity}). Lot : ${
        input.batchNumber || 'Non précisé'
      }.`,
      isRead: false,
    });

    return created;
  } catch (error) {
    console.error('Database error in createPharmacovigilanceReport:', error);
    throw new Error('Impossible d’enregistrer le signalement.', { cause: error });
  }
}

export async function getMinistryDashboardData() {
  try {
    const [controls, epidemics, pvReports, corps, allPharmacies, allInventory, diseaseStats] =
      await Promise.all([
        db.select().from(medicationControls).orderBy(desc(medicationControls.inspectedAt)),
        db.select().from(epidemicAlerts).orderBy(desc(epidemicAlerts.updatedAt)),
        db
          .select()
          .from(pharmacovigilanceReports)
          .orderBy(desc(pharmacovigilanceReports.createdAt)),
        db
          .select()
          .from(healthCorpsMembers)
          .orderBy(healthCorpsMembers.branchName, healthCorpsMembers.city),
        db.select().from(pharmacies).orderBy(pharmacies.city, pharmacies.name),
        db
          .select({
            pharmacyId: pharmacyInventory.pharmacyId,
            medicationName: medications.name,
            quantity: pharmacyInventory.quantity,
            status: pharmacyInventory.status,
          })
          .from(pharmacyInventory)
          .innerJoin(medications, eq(pharmacyInventory.medicationId, medications.id)),
        listDiseaseMonthlyStats({ monthKey: '2026-12' }),
      ]);

    const criticalInventory = allInventory.filter(
      (i) => i.status === 'out_of_stock' || i.status === 'low'
    );
    const pharmMap = new Map(allPharmacies.map((p) => [p.id, p]));

    const stockAlertsByCity = allPharmacies.map((p) => {
      const items = allInventory.filter((i) => i.pharmacyId === p.id);
      const outCount = items.filter((i) => i.quantity === 0).length;
      const lowCount = items.filter((i) => i.quantity > 0 && i.quantity <= 6).length;
      return {
        pharmacyId: p.id,
        pharmacyName: p.name,
        city: p.city,
        district: p.district,
        isOnDuty: p.isOnDuty,
        totalRefs: items.length,
        outOfStockCount: outCount,
        lowStockCount: lowCount,
      };
    });

    const criticalTopItems = criticalInventory.slice(0, 12).map((item) => ({
      pharmacyName: pharmMap.get(item.pharmacyId)?.name || 'Officine',
      city: pharmMap.get(item.pharmacyId)?.city || 'Congo',
      medicationName: item.medicationName,
      quantity: item.quantity,
      status: item.status,
    }));

    return {
      medicationControls: controls,
      epidemicAlerts: epidemics,
      pharmacovigilanceReports: pvReports,
      healthCorps: corps,
      stockAlertsByCity,
      criticalTopItems,
      diseaseStats,
      metrics: {
        totalControls: controls.length,
        recalledOrSuspectBatches: controls.filter(
          (c) => c.controlStatus === 'rappel_lot' || c.controlStatus === 'faux_suspect'
        ).length,
        activeEpidemicAlerts: epidemics.filter((e) => e.status === 'active').length,
        totalActiveEpidemicCases: epidemics
          .filter((e) => e.status === 'active')
          .reduce((s, e) => s + e.activeCases, 0),
        pendingPharmacovigilance: pvReports.filter(
          (r) => r.status === 'submitted' || r.status === 'under_review'
        ).length,
        verifiedHealthCorps: corps.filter((h) => h.isVerifiedByMinistry).length,
        totalOutOfStockLots: criticalInventory.filter((i) => i.quantity === 0).length,
      },
    };
  } catch (error) {
    console.error('Database error in getMinistryDashboardData:', error);
    throw new Error('Impossible de charger le tableau de bord du Ministère.', { cause: error });
  }
}

export async function createMedicationControl(input: {
  medicationName: string;
  dci: string;
  batchNumber: string;
  manufacturer: string;
  distributor: string;
  therapeuticClass: string;
  controlStatus: string;
  reason: string;
  citiesAffected: string;
  pharmacyStockFrozen: boolean;
  inspectedBy: string;
}) {
  try {
    const [created] = await db
      .insert(medicationControls)
      .values({
        medicationName: input.medicationName,
        dci: input.dci,
        batchNumber: input.batchNumber.toUpperCase(),
        manufacturer: input.manufacturer,
        distributor: input.distributor,
        therapeuticClass: input.therapeuticClass,
        controlStatus: input.controlStatus,
        reason: input.reason,
        citiesAffected: input.citiesAffected,
        pharmacyStockFrozen: input.pharmacyStockFrozen,
        inspectedBy: input.inspectedBy,
        inspectedAt: new Date(),
      })
      .returning();

    if (input.controlStatus === 'rappel_lot' || input.controlStatus === 'faux_suspect') {
      await db.insert(notifications).values({
        targetRole: 'all',
        title: `Alerte DPM · ${input.medicationName} (${input.batchNumber.toUpperCase()})`,
        message: `${
          input.controlStatus === 'faux_suspect'
            ? 'Médicament suspect/falsifié signalé'
            : 'Rappel immédiat de lot'
        } : ${input.reason}`,
        isRead: false,
      });
    }

    return created;
  } catch (error) {
    console.error('Database error in createMedicationControl:', error);
    throw new Error('Impossible d’enregistrer le contrôle médicament.', { cause: error });
  }
}

export async function updateMedicationControl(
  controlId: number,
  updates: Partial<{
    controlStatus: string;
    reason: string;
    pharmacyStockFrozen: boolean;
    inspectedBy: string;
  }>
) {
  try {
    const [updated] = await db
      .update(medicationControls)
      .set({ ...updates, inspectedAt: new Date() })
      .where(eq(medicationControls.id, controlId))
      .returning();

    if (
      updated &&
      (updates.controlStatus === 'rappel_lot' || updates.controlStatus === 'faux_suspect')
    ) {
      await db.insert(notifications).values({
        targetRole: 'all',
        title: `Rappel sanitaire lot ${updated.batchNumber}`,
        message: `${updated.medicationName} : ${updated.reason}`,
        isRead: false,
      });
    }

    return updated ?? null;
  } catch (error) {
    console.error('Database error in updateMedicationControl:', error);
    throw new Error('Impossible de mettre à jour le contrôle de lot.', { cause: error });
  }
}

export async function createEpidemicAlert(input: {
  diseaseName: string;
  category: string;
  city: string;
  department: string;
  alertLevel: string;
  reportedCases: number;
  activeCases: number;
  hospitalizedCases: number;
  preventiveMeasures: string;
  recommendedStockAlert: string;
  coordinatorName: string;
}) {
  try {
    const [created] = await db
      .insert(epidemicAlerts)
      .values({
        ...input,
        status: 'active',
        updatedAt: new Date(),
      })
      .returning();

    await db.insert(notifications).values({
      targetRole: 'all',
      title: `${input.alertLevel} · ${input.diseaseName} (${input.city})`,
      message: `${input.preventiveMeasures} Stocks prioritaires : ${input.recommendedStockAlert}`,
      isRead: false,
    });

    return created;
  } catch (error) {
    console.error('Database error in createEpidemicAlert:', error);
    throw new Error('Impossible de publier l’alerte épidémique.', { cause: error });
  }
}

export async function updateEpidemicAlert(
  alertId: number,
  updates: Partial<{
    alertLevel: string;
    reportedCases: number;
    activeCases: number;
    hospitalizedCases: number;
    preventiveMeasures: string;
    recommendedStockAlert: string;
    status: string;
  }>
) {
  try {
    const [updated] = await db
      .update(epidemicAlerts)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(epidemicAlerts.id, alertId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in updateEpidemicAlert:', error);
    throw new Error('Impossible de mettre à jour l’alerte épidémique.', { cause: error });
  }
}

export async function reviewPharmacovigilanceReport(input: {
  reportId: number;
  status: 'under_review' | 'confirmed_recall' | 'dismissed';
  ministryActionNote: string;
  reviewedBy: string;
}) {
  try {
    const [updated] = await db
      .update(pharmacovigilanceReports)
      .set({
        status: input.status,
        ministryActionNote: input.ministryActionNote,
        reviewedBy: input.reviewedBy,
      })
      .where(eq(pharmacovigilanceReports.id, input.reportId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in reviewPharmacovigilanceReport:', error);
    throw new Error('Impossible de traiter le signalement de pharmacovigilance.', { cause: error });
  }
}

export async function createHealthCorpsMember(input: {
  branchName: string;
  category: string;
  titleOrRole: string;
  facilityName: string;
  city: string;
  district: string;
  phone: string;
  available24h: boolean;
  servicesOffered: string;
}) {
  try {
    const [created] = await db
      .insert(healthCorpsMembers)
      .values({ ...input, isVerifiedByMinistry: true })
      .returning();
    return created;
  } catch (error) {
    console.error('Database error in createHealthCorpsMember:', error);
    throw new Error('Impossible d’ajouter ce membre des corps de santé.', { cause: error });
  }
}

export async function updateHealthCorpsMember(
  id: number,
  updates: Partial<{ available24h: boolean; isVerifiedByMinistry: boolean }>
) {
  try {
    const [updated] = await db
      .update(healthCorpsMembers)
      .set(updates)
      .where(eq(healthCorpsMembers.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in updateHealthCorpsMember:', error);
    throw new Error('Impossible de mettre à jour cette structure sanitaire.', { cause: error });
  }
}

export async function getDoctorDashboardData(doctorId: number) {
  try {
    const [doctor] = await db.select().from(doctors).where(eq(doctors.id, doctorId)).limit(1);
    if (!doctor) return null;

    const allConsultations = await listAllConsultationsAdmin();
    const myConsultations = allConsultations.filter((c) => c.doctorId === doctor.id);

    const cityStocks = await searchMedicationsAcrossPharmacies('', doctor.city);
    const localEpidemics = await db
      .select()
      .from(epidemicAlerts)
      .where(eq(epidemicAlerts.city, doctor.city))
      .orderBy(desc(epidemicAlerts.updatedAt));
    const localDiseaseStats = await listDiseaseMonthlyStats({
      monthKey: '2026-12',
      city: doctor.city,
    });

    return {
      doctor,
      consultations: myConsultations,
      cityInventorySnapshot: cityStocks.filter((s) => s.quantity > 0).slice(0, 24),
      localEpidemics,
      localDiseaseStats,
      clinicalProtocols: NATIONAL_CLINICAL_PROTOCOLS,
      metrics: {
        totalConsultations: myConsultations.length,
        pendingCount: myConsultations.filter(
          (c) => c.status === 'pending' || c.status === 'confirmed'
        ).length,
        completedCount: myConsultations.filter((c) => c.status === 'completed').length,
        prescriptionsIssuedCount: myConsultations.filter((c) => Boolean(c.prescriptionSummary)).length,
      },
    };
  } catch (error) {
    console.error('Database error in getDoctorDashboardData:', error);
    throw new Error('Impossible de charger le poste médical.', { cause: error });
  }
}

export async function updateConsultationByDoctor(input: {
  consultationId: number;
  doctorId: number;
  isAdminOverride: boolean;
  status: string;
  doctorNotes: string;
  prescriptionSummary: string;
  pathologyCategory?: string;
}) {
  try {
    const [existing] = await db
      .select()
      .from(medicalConsultations)
      .where(eq(medicalConsultations.id, input.consultationId))
      .limit(1);

    if (!existing) return { error: 'not_found' as const };
    if (!input.isAdminOverride && existing.doctorId !== input.doctorId) {
      return { error: 'forbidden' as const };
    }

    const updated = await updateMedicalConsultationStatus({
      consultationId: input.consultationId,
      status: input.status,
      doctorNotes: input.doctorNotes,
      prescriptionSummary: input.prescriptionSummary,
      pathologyCategory: input.pathologyCategory,
    });
    return { consultation: updated };
  } catch (error) {
    console.error('Database error in updateConsultationByDoctor:', error);
    throw new Error('Impossible de mettre à jour la consultation médicale.', { cause: error });
  }
}

