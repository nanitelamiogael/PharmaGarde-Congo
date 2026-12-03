import express from 'express';
import * as dotenv from 'dotenv';
import path from 'path';
import { eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { ensureSeeded } from './src/db/seed.ts';
import { db } from './src/db/index.ts';
import { customerRequests, dutyCalendars, notifications, users } from './src/db/schema.ts';
import {
  addMedicationWithInitialStock,
  controlPaymentDecision,
  createCustomerRequest,
  createDoctorAdmin,
  createDutyCalendarAdmin,
  createEpidemicAlert,
  createHealthCorpsMember,
  createMedicalConsultation,
  createMedicationControl,
  createOfficialNotice,
  createPharmacyAdmin,
  createPharmacyCustomerRecord,
  createPharmacovigilanceReport,
  createPrescription,
  createProcurementOrder,
  createSecureCheckoutOrder,
  declareDutyShift,
  deleteInventoryItem,
  getAdminOverviewData,
  getDoctorDashboardData,
  getInsurerDashboardData,
  getLatestOfficialNotice,
  getMinistryDashboardData,
  getPharmacistDashboardData,
  getPublicMinistryData,
  getPublishedCalendarsAndShifts,
  listAllConsultationsAdmin,
  listCatalogProducts,
  listCitizenConsultations,
  listCitizenPayments,
  listCitizenPrescriptions,
  listDiseaseMonthlyStats,
  listDoctors,
  listHealthFacilities,
  listHealthGuides,
  listHealthInsurers,
  listPharmaciesWithInventory,
  listUserNotifications,
  lookupPrescriptionByCode,
  receiveProcurementOrder,
  reviewInsuranceClaim,
  reviewPharmacovigilanceReport,
  scanAndImportPrescription,
  searchMedicationsAcrossPharmacies,
  updateConsultationByDoctor,
  updateCustomerRequestStatus,
  updateDoctorStatusAdmin,
  updateEpidemicAlert,
  updateHealthCorpsMember,
  updateMedicalConsultationStatus,
  updateMedicationControl,
  updatePharmacistOwnPharmacy,
  updatePharmacyAdmin,
  updatePharmacyCustomerNotes,
  updatePrescriptionStatus,
  upsertPharmacyInventory,
  validateDutyShiftAdmin,
} from './src/db/repository.ts';
import { AuthRequest, optionalAuth, requireAuth } from './src/middleware/auth.ts';
import { buildStandaloneHtmlExport } from './src/lib/htmlExport.ts';

dotenv.config();

const app = express();
const PORT = 3000;
app.set('etag', 'strong');

// Fast in-memory public read cache invalidated immediately on any database write
const PUBLIC_CACHE_TTL_MS = 30_000;
const publicCache = new Map<string, { expiresAt: number; payload: unknown }>();

function getCached<T>(key: string): T | null {
  const entry = publicCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    publicCache.delete(key);
    return null;
  }
  return entry.payload as T;
}

function setCached(key: string, payload: unknown, ttlMs = PUBLIC_CACHE_TTL_MS): void {
  publicCache.set(key, { expiresAt: Date.now() + ttlMs, payload });
}

function invalidatePublicCache(): void {
  publicCache.clear();
}

function normStr(val: string): string {
  return val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Security headers protecting PII and API payloads without blocking AI Studio iframe preview
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self)');
  next();
});

app.use(express.json({ limit: '1mb' }));

async function withSeed(_req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    await ensureSeeded();
    next();
  } catch (error) {
    console.error('Database initialization error:', error);
    res.status(503).json({ error: 'Service de base de données temporairement indisponible.' });
  }
}

// Public Citizen APIs (zero PII exposed)
app.get('/api/pharmacies', withSeed, async (req, res) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const onDutyOnly = req.query.onDuty === 'true';
    const q = typeof req.query.q === 'string' ? normStr(req.query.q.trim()) : '';

    let list = getCached<Awaited<ReturnType<typeof listPharmaciesWithInventory>>>('pharmacies:all');
    if (!list) {
      list = await listPharmaciesWithInventory();
      setCached('pharmacies:all', list);
    }

    let filtered = list;
    if (city && city !== 'Toutes') {
      filtered = filtered.filter((p) => p.city === city);
    }
    if (onDutyOnly) {
      filtered = filtered.filter((p) => p.isOnDuty);
    }
    if (q) {
      filtered = filtered.filter(
        (p) =>
          normStr(p.name).includes(q) ||
          normStr(p.district).includes(q) ||
          normStr(p.address).includes(q) ||
          normStr(p.city).includes(q) ||
          p.inventory.some(
            (item) =>
              normStr(item.medicationName).includes(q) ||
              normStr(item.genericName).includes(q)
          )
      );
    }
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(filtered);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.get('/api/catalog', withSeed, async (req, res) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const cacheKey = `catalog:${city || 'all'}:${category || 'all'}:${q}`;
    let products = getCached<Awaited<ReturnType<typeof listCatalogProducts>>>(cacheKey);
    if (!products) {
      products = await listCatalogProducts(city, category, q);
      setCached(cacheKey, products);
    }
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(products);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.get('/api/medications/search', withSeed, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const cacheKey = `medsearch:${city || 'all'}:${category || 'all'}:${q}`;
    let results = getCached<Awaited<ReturnType<typeof searchMedicationsAcrossPharmacies>>>(cacheKey);
    if (!results) {
      results = await searchMedicationsAcrossPharmacies(q, city, category);
      setCached(cacheKey, results);
    }
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(results);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.get('/api/calendars', withSeed, async (_req, res) => {
  try {
    let data = getCached<Awaited<ReturnType<typeof getPublishedCalendarsAndShifts>>>('calendars:all');
    if (!data) {
      data = await getPublishedCalendarsAndShifts();
      setCached('calendars:all', data);
    }
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.get('/api/notices/latest', withSeed, async (_req, res) => {
  try {
    let notice = getCached<Awaited<ReturnType<typeof getLatestOfficialNotice>>>('notices:latest');
    if (notice === null) {
      notice = await getLatestOfficialNotice();
      setCached('notices:latest', notice);
    }
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(notice);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.get('/api/doctors', withSeed, async (req, res) => {
  try {
    let list = getCached<Awaited<ReturnType<typeof listDoctors>>>('doctors:all');
    if (!list) {
      list = await listDoctors();
      setCached('doctors:all', list);
    }

    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const city = typeof req.query.city === 'string' ? req.query.city : '';
    const specialty = typeof req.query.specialty === 'string' ? req.query.specialty : '';
    const onDutyOnly = req.query.onDuty === 'true';
    const homeVisitOnly = req.query.homeVisit === 'true';
    const q = typeof req.query.q === 'string' ? normStr(req.query.q.trim()) : '';

    let filtered = list;
    if (category && category !== 'Tous') {
      filtered = filtered.filter((d) => d.category === category);
    }
    if (city && city !== 'Toutes') {
      filtered = filtered.filter((d) => d.city === city);
    }
    if (specialty && specialty !== 'Toutes') {
      filtered = filtered.filter((d) => d.specialty === specialty);
    }
    if (onDutyOnly) {
      filtered = filtered.filter((d) => d.isOnDuty);
    }
    if (homeVisitOnly) {
      filtered = filtered.filter((d) => d.homeVisitAvailable);
    }
    if (q) {
      filtered = filtered.filter((d) =>
        normStr(
          `${d.fullName} ${d.category} ${d.specialty} ${d.city} ${d.district} ${d.hospitalOrClinic} ${d.bio}`
        ).includes(q)
      );
    }

    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(filtered);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.get('/api/guides', withSeed, async (_req, res) => {
  try {
    let list = getCached<Awaited<ReturnType<typeof listHealthGuides>>>('guides:all');
    if (!list) {
      list = await listHealthGuides();
      setCached('guides:all', list);
    }
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.get('/api/facilities', withSeed, async (_req, res) => {
  try {
    let list = getCached<Awaited<ReturnType<typeof listHealthFacilities>>>('facilities:all');
    if (!list) {
      list = await listHealthFacilities();
      setCached('facilities:all', list);
    }
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Public Congolese Health Insurers Directory (zero PII)
app.get('/api/insurers', withSeed, async (_req, res) => {
  try {
    let list = getCached<Awaited<ReturnType<typeof listHealthInsurers>>>('insurers:all');
    if (!list) {
      list = await listHealthInsurers();
      setCached('insurers:all', list);
    }
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Public Monthly Epidemiological Statistics (aggregated zero-PII health data)
app.get('/api/stats/diseases', withSeed, async (req, res) => {
  try {
    const monthKey = typeof req.query.month === 'string' ? req.query.month : 'ALL';
    const city = typeof req.query.city === 'string' ? req.query.city : 'Toutes';
    const category = typeof req.query.category === 'string' ? req.query.category : 'Toutes';
    const cacheKey = `diseaseStats:${monthKey}:${city}:${category}`;
    let data = getCached<Awaited<ReturnType<typeof listDiseaseMonthlyStats>>>(cacheKey);
    if (!data) {
      data = await listDiseaseMonthlyStats({ monthKey, city, category });
      setCached(cacheKey, data);
    }
    res.setHeader('Cache-Control', 'public, max-age=20, stale-while-revalidate=60');
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Public Ministry Medication Control, Epidemic Alerts, Health Corps Directory & National Protocols (zero PII)
app.get('/api/ministry/public', withSeed, async (_req, res) => {
  try {
    let data = getCached<Awaited<ReturnType<typeof getPublicMinistryData>>>('ministry:public');
    if (!data) {
      data = await getPublicMinistryData();
      setCached('ministry:public', data);
    }
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Citizen / Healthcare Professional Pharmacovigilance & Suspect Medication Reporting
app.post('/api/pharmacovigilance', withSeed, optionalAuth, async (req: AuthRequest, res) => {
  try {
    const reporterType = String(req.body.reporterType ?? 'Citoyen').trim().slice(0, 60);
    const reporterName = String(req.body.reporterName ?? req.appUser?.displayName ?? '').trim().slice(0, 120);
    const reporterPhone = String(req.body.reporterPhone ?? req.appUser?.phone ?? '').trim().slice(0, 40);
    const city = String(req.body.city ?? 'Brazzaville').trim().slice(0, 60);
    const pharmacyOrSource = String(req.body.pharmacyOrSource ?? '').trim().slice(0, 160);
    const medicationName = String(req.body.medicationName ?? '').trim().slice(0, 140);
    const batchNumber = String(req.body.batchNumber ?? '').trim().slice(0, 80);
    const severity = String(req.body.severity ?? 'Modéré').trim().slice(0, 60);
    const description = String(req.body.description ?? '').trim().slice(0, 800);

    if (!reporterName || !medicationName || !description) {
      res.status(400).json({
        error: 'Veuillez renseigner votre nom, le médicament concerné et la description du signalement.',
      });
      return;
    }

    const created = await createPharmacovigilanceReport({
      reporterType,
      reporterName,
      reporterPhone,
      city,
      pharmacyOrSource,
      medicationName,
      batchNumber,
      severity,
      description,
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur lors du signalement';
    res.status(500).json({ error: message });
  }
});

app.post('/api/consultations', withSeed, optionalAuth, async (req: AuthRequest, res) => {
  try {
    const doctorId = Number(req.body.doctorId);
    const patientName = String(req.body.patientName ?? '').trim().slice(0, 120);
    const patientPhone = String(req.body.patientPhone ?? '').trim().slice(0, 40);
    const city = String(req.body.city ?? 'Brazzaville').trim().slice(0, 60);
    const district = String(req.body.district ?? '').trim().slice(0, 100);
    const consultationMode = String(req.body.consultationMode ?? 'Vidéo HD sécurisée')
      .trim()
      .slice(0, 60);
    const urgencyLevel = String(req.body.urgencyLevel ?? 'Rapide (Aujourd’hui)')
      .trim()
      .slice(0, 60);
    const symptoms = String(req.body.symptoms ?? '').trim().slice(0, 1000);
    const preferredSlot = String(req.body.preferredSlot ?? 'Dès que possible')
      .trim()
      .slice(0, 80);
    const paymentProvider = String(req.body.paymentProvider ?? 'MTN MoMo')
      .trim()
      .slice(0, 50);
    const pathologyCategory = String(req.body.pathologyCategory ?? 'Paludisme')
      .trim()
      .slice(0, 80);
    const insurerId = req.body.insurerId ? Number(req.body.insurerId) : null;
    const insuranceMemberNumber = String(req.body.insuranceMemberNumber ?? '')
      .trim()
      .slice(0, 60);

    if (!doctorId || !patientName || !patientPhone || !symptoms) {
      res.status(400).json({
        error: 'Veuillez sélectionner un médecin et préciser votre nom, téléphone et motif.',
      });
      return;
    }

    const created = await createMedicalConsultation({
      doctorId,
      citizenUid: req.appUser?.uid ?? null,
      patientName,
      patientPhone,
      city,
      district,
      consultationMode,
      urgencyLevel,
      symptoms,
      preferredSlot,
      paymentProvider,
      pathologyCategory,
      insurerId,
      insuranceMemberNumber,
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erreur lors de la réservation de consultation';
    res.status(500).json({ error: message });
  }
});

app.get('/api/export/html', withSeed, async (req, res) => {
  try {
    const [pharmacies, catalog, calendarsData, officialNotice] = await Promise.all([
      listPharmaciesWithInventory(),
      listCatalogProducts(),
      getPublishedCalendarsAndShifts(),
      getLatestOfficialNotice(),
    ]);

    const html = buildStandaloneHtmlExport({
      pharmacies,
      catalog,
      calendarsData,
      generatedAtIso: new Date().toISOString(),
      officialNotice,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.query.preview !== '1') {
      res.setHeader('Content-Disposition', 'attachment; filename="pharmagarde-congo.html"');
    }
    res.send(html);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur lors de l’export HTML';
    res.status(500).json({ error: message });
  }
});

app.get('/api/route', async (req, res) => {
  const fromLat = Number(req.query.fromLat);
  const fromLng = Number(req.query.fromLng);
  const toLat = Number(req.query.toLat);
  const toLng = Number(req.query.toLng);

  if (
    Number.isNaN(fromLat) ||
    Number.isNaN(fromLng) ||
    Number.isNaN(toLat) ||
    Number.isNaN(toLng)
  ) {
    res.status(400).json({ error: 'Coordonnées GPS invalides.' });
    return;
  }

  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;
    const response = await fetch(osrmUrl, { signal: AbortSignal.timeout(6000) });
    if (response.ok) {
      const data = await response.json();
      const route = data?.routes?.[0];
      if (route) {
        const coordinates: Array<[number, number]> = (route.geometry?.coordinates ?? []).map(
          (c: [number, number]) => [c[1], c[0]]
        );
        const steps: string[] = [];
        for (const leg of route.legs ?? []) {
          for (const step of leg.steps ?? []) {
            if (step.name) {
              steps.push(
                `${step.maneuver?.type === 'arrive' ? 'Arrivée' : 'Continuer'} sur ${step.name} (${Math.round(
                  step.distance
                )} m)`
              );
            }
          }
        }
        res.json({
          coordinates,
          distanceMeters: Math.round(route.distance),
          durationSeconds: Math.round(route.duration),
          steps: steps.slice(0, 8),
          source: 'osrm',
        });
        return;
      }
    }
  } catch {
    // Graceful Haversine fallback when OSRM is unreachable
  }

  const R = 6371000;
  const dLat = ((toLat - fromLat) * Math.PI) / 180;
  const dLng = ((toLng - fromLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((fromLat * Math.PI) / 180) *
      Math.cos((toLat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const distanceMeters = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  res.json({
    coordinates: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    distanceMeters,
    durationSeconds: Math.round(distanceMeters / 8.5),
    steps: ['Trajet direct calculé par GPS vers la pharmacie sélectionnée.'],
    source: 'gps-direct',
  });
});

// Citizen submits single medication reservation
app.post('/api/requests', withSeed, optionalAuth, async (req: AuthRequest, res) => {
  try {
    const pharmacyId = Number(req.body.pharmacyId);
    const medicationId = req.body.medicationId ? Number(req.body.medicationId) : null;
    const citizenName = String(req.body.citizenName ?? '').trim().slice(0, 120);
    const citizenPhone = String(req.body.citizenPhone ?? '').trim().slice(0, 40);
    const medicationName = String(req.body.medicationName ?? '').trim().slice(0, 160);
    const quantityRequested = Math.max(1, Math.min(50, Number(req.body.quantityRequested ?? 1)));
    const unitPriceXaf = Math.max(0, Number(req.body.unitPriceXaf ?? 0));
    const deliveryMode = String(req.body.deliveryMode ?? 'Retrait en pharmacie').trim().slice(0, 80);
    const note = String(req.body.note ?? '').trim().slice(0, 500);

    if (!pharmacyId || !citizenName || !citizenPhone || !medicationName) {
      res.status(400).json({ error: 'Veuillez renseigner votre nom, téléphone et le médicament demandé.' });
      return;
    }

    const created = await createCustomerRequest({
      pharmacyId,
      medicationId,
      citizenUid: req.appUser?.uid ?? null,
      citizenName,
      citizenPhone,
      medicationName,
      quantityRequested,
      unitPriceXaf,
      deliveryMode,
      note,
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur lors de la création de la demande';
    res.status(500).json({ error: message });
  }
});

// Secure Mobile Money Checkout (MTN MoMo, Airtel Money, or Counter)
app.post('/api/orders/checkout', withSeed, optionalAuth, async (req: AuthRequest, res) => {
  try {
    const pharmacyId = Number(req.body.pharmacyId);
    const citizenName = String(req.body.citizenName ?? '').trim().slice(0, 120);
    const citizenPhone = String(req.body.citizenPhone ?? '').trim().slice(0, 40);
    const paymentPhone = String(req.body.paymentPhone ?? citizenPhone).trim().slice(0, 40);
    const provider = String(req.body.provider ?? 'MTN MoMo') as
      | 'MTN MoMo'
      | 'Airtel Money'
      | 'Espèces au comptoir';
    const deliveryMode = String(req.body.deliveryMode ?? 'Retrait en pharmacie').trim().slice(0, 80);
    const note = String(req.body.note ?? '').trim().slice(0, 500);
    const items = Array.isArray(req.body.items) ? req.body.items : [];

    if (!['MTN MoMo', 'Airtel Money', 'Espèces au comptoir'].includes(provider)) {
      res.status(400).json({ error: 'Mode de paiement non reconnu.' });
      return;
    }

    if (!pharmacyId || !citizenName || !citizenPhone || items.length === 0) {
      res.status(400).json({ error: 'Informations de commande incomplètes.' });
      return;
    }

    const digitsOnly = paymentPhone.replace(/\D/g, '');
    if (provider !== 'Espèces au comptoir' && digitsOnly.length < 9) {
      res.status(400).json({
        error: `Veuillez saisir un numéro ${provider} congolais valide (ex : +242 06 ... ou 05 ...).`,
      });
      return;
    }

    const sanitizedItems = items.map((it: Record<string, unknown>) => ({
      medicationId: Number(it.medicationId),
      medicationName: String(it.medicationName ?? '').trim().slice(0, 160),
      quantityRequested: Math.max(1, Math.min(50, Number(it.quantityRequested ?? 1))),
    }));

    const result = await createSecureCheckoutOrder({
      pharmacyId,
      citizenUid: req.appUser?.uid ?? null,
      citizenName,
      citizenPhone,
      paymentPhone,
      provider,
      deliveryMode,
      note,
      items: sanitizedItems,
    });
    invalidatePublicCache();
    res.status(201).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur lors du paiement';
    res.status(400).json({ error: message });
  }
});

// Citizen submits online prescription ("Ordonnance en ligne")
app.post('/api/prescriptions', withSeed, optionalAuth, async (req: AuthRequest, res) => {
  try {
    const pharmacyId = Number(req.body.pharmacyId);
    const citizenName = String(req.body.citizenName ?? '').trim().slice(0, 120);
    const citizenPhone = String(req.body.citizenPhone ?? '').trim().slice(0, 40);
    const deliveryMode = String(req.body.deliveryMode ?? 'Retrait au comptoir de garde')
      .trim()
      .slice(0, 80);
    const deliveryAddress = String(req.body.deliveryAddress ?? '').trim().slice(0, 240);
    const medicationsList = String(req.body.medicationsList ?? '').trim().slice(0, 1000);
    const urgency = String(req.body.urgency ?? 'Standard').trim().slice(0, 80);
    const attachmentName = String(req.body.attachmentName ?? '').trim().slice(0, 180);
    const pathologyCategory = String(req.body.pathologyCategory ?? 'Paludisme')
      .trim()
      .slice(0, 80);
    const insurerId = req.body.insurerId ? Number(req.body.insurerId) : null;
    const insuranceMemberNumber = String(req.body.insuranceMemberNumber ?? '')
      .trim()
      .slice(0, 60);

    if (!pharmacyId || !citizenName || !citizenPhone || !medicationsList) {
      res
        .status(400)
        .json({ error: 'Veuillez indiquer la pharmacie, vos coordonnées et les produits prescrits.' });
      return;
    }

    const created = await createPrescription({
      pharmacyId,
      citizenUid: req.appUser?.uid ?? null,
      citizenName,
      citizenPhone,
      deliveryMode,
      deliveryAddress,
      medicationsList,
      urgency,
      attachmentName,
      pathologyCategory,
      insurerId,
      insuranceMemberNumber,
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur lors de l’envoi de l’ordonnance';
    res.status(500).json({ error: message });
  }
});

// Authenticated Citizen / Profile APIs
app.get('/api/auth/me', withSeed, requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.appUser!;
    const [myRequests, myPrescriptions, myPayments, myConsultations] = await Promise.all([
      db.select().from(customerRequests).where(eq(customerRequests.citizenUid, user.uid)),
      listCitizenPrescriptions(user.uid),
      listCitizenPayments(user.uid),
      listCitizenConsultations(user.uid),
    ]);
    res.json({ user, myRequests, myPrescriptions, myPayments, myConsultations });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/auth/profile', withSeed, requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.appUser!;
    const displayName =
      typeof req.body.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 120)
        : user.displayName;
    const phone =
      typeof req.body.phone === 'string' ? req.body.phone.trim().slice(0, 40) : user.phone;

    let nextRole = user.role;
    let nextPharmacyId = user.pharmacyId;
    let nextInsurerId = user.insurerId ?? null;
    let nextDoctorId = user.doctorId ?? null;

    if (typeof req.body.role === 'string') {
      const requestedRole = req.body.role;
      if (
        user.role === 'admin' &&
        ['citizen', 'pharmacist', 'doctor', 'insurer', 'ministry', 'admin'].includes(requestedRole)
      ) {
        nextRole = requestedRole;
      } else if (['citizen', 'pharmacist', 'doctor', 'insurer'].includes(requestedRole)) {
        nextRole = requestedRole;
      }
    }

    if (req.body.pharmacyId !== undefined) {
      nextPharmacyId = req.body.pharmacyId === null ? null : Number(req.body.pharmacyId);
    }

    if (req.body.insurerId !== undefined) {
      nextInsurerId = req.body.insurerId === null ? null : Number(req.body.insurerId);
    }

    if (req.body.doctorId !== undefined) {
      nextDoctorId = req.body.doctorId === null ? null : Number(req.body.doctorId);
    }

    const [updated] = await db
      .update(users)
      .set({
        displayName,
        phone,
        role: nextRole,
        pharmacyId: nextPharmacyId,
        insurerId: nextInsurerId,
        doctorId: nextDoctorId,
      })
      .where(eq(users.uid, user.uid))
      .returning();

    res.json({ user: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur de mise à jour du profil';
    res.status(500).json({ error: message });
  }
});

app.get('/api/notifications', withSeed, requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.appUser!;
    const list = await listUserNotifications(user.role, user.uid, user.pharmacyId);
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/notifications/:id/read', withSeed, requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id))
      .returning();
    res.json(updated ?? { id, isRead: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Strict Pharmacist Ownership Guard
function authorizePharmacistTarget(req: AuthRequest, requestedPharmacyId?: number | null): number | null {
  const user = req.appUser!;
  if (user.role === 'admin') {
    return requestedPharmacyId || user.pharmacyId || 1;
  }
  if (user.role === 'pharmacist') {
    if (!user.pharmacyId) return null;
    if (requestedPharmacyId && requestedPharmacyId !== user.pharmacyId) {
      return -1; // Cross-pharmacy access denied
    }
    return user.pharmacyId;
  }
  return null;
}

app.get('/api/pharmacist/dashboard', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens vérifiés.' });
    return;
  }

  const requested = req.query.pharmacyId ? Number(req.query.pharmacyId) : null;
  const pharmacyId = authorizePharmacistTarget(req, requested);
  if (pharmacyId === -1) {
    res.status(403).json({ error: 'Accès refusé à cette officine.' });
    return;
  }
  if (!pharmacyId) {
    res.status(400).json({ error: 'Aucune pharmacie associée à votre compte.' });
    return;
  }

  try {
    const data = await getPharmacistDashboardData(pharmacyId);
    if (!data) {
      res.status(404).json({ error: 'Pharmacie introuvable.' });
      return;
    }
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/pharmacist/payments/:id/control', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const paymentId = Number(req.params.id);
  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé à cette officine.' });
    return;
  }

  const decision = req.body.decision === 'refund' ? 'refund' : 'capture';
  const controlNote = String(req.body.controlNote ?? '').trim().slice(0, 400);

  try {
    const updated = await controlPaymentDecision({
      paymentId,
      pharmacyId,
      decision,
      controlNote,
      controllerName: user.displayName || user.email,
    });
    if (!updated) {
      res.status(404).json({ error: 'Transaction introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/pharmacist/pharmacy', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé à cette officine.' });
    return;
  }

  const updates: Partial<{
    isOnDuty: boolean;
    dutyHours: string;
    phone: string;
    address: string;
    latitude: number;
    longitude: number;
  }> = {};

  if (typeof req.body.isOnDuty === 'boolean') updates.isOnDuty = req.body.isOnDuty;
  if (typeof req.body.dutyHours === 'string' && req.body.dutyHours.trim()) {
    updates.dutyHours = req.body.dutyHours.trim().slice(0, 120);
  }
  if (typeof req.body.phone === 'string' && req.body.phone.trim()) {
    updates.phone = req.body.phone.trim().slice(0, 40);
  }
  if (typeof req.body.address === 'string' && req.body.address.trim()) {
    updates.address = req.body.address.trim().slice(0, 220);
  }
  if (typeof req.body.latitude === 'number' && Number.isFinite(req.body.latitude)) {
    updates.latitude = req.body.latitude;
  }
  if (typeof req.body.longitude === 'number' && Number.isFinite(req.body.longitude)) {
    updates.longitude = req.body.longitude;
  }

  try {
    const updated = await updatePharmacistOwnPharmacy(pharmacyId, updates);
    if (!updated) {
      res.status(404).json({ error: 'Pharmacie introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/pharmacist/customers', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }
  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const fullName = String(req.body.fullName ?? '').trim().slice(0, 120);
  const phone = String(req.body.phone ?? '').trim().slice(0, 40);
  const district = String(req.body.district ?? '').trim().slice(0, 80);
  const clinicalNotes = String(req.body.clinicalNotes ?? '').trim().slice(0, 500);

  if (!fullName || !phone) {
    res.status(400).json({ error: 'Nom et téléphone du client requis.' });
    return;
  }

  try {
    const created = await createPharmacyCustomerRecord({
      pharmacyId,
      fullName,
      phone,
      district,
      clinicalNotes,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/pharmacist/customers/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }
  const customerId = Number(req.params.id);
  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId || !customerId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const clinicalNotes = String(req.body.clinicalNotes ?? '').trim().slice(0, 500);
  const district = typeof req.body.district === 'string' ? req.body.district.trim().slice(0, 80) : undefined;

  try {
    const updated = await updatePharmacyCustomerNotes({
      customerId,
      pharmacyId,
      clinicalNotes,
      district,
    });
    if (!updated) {
      res.status(404).json({ error: 'Client introuvable.' });
      return;
    }
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/pharmacist/procurements', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }
  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const medicationId = req.body.medicationId ? Number(req.body.medicationId) : null;
  const medicationName = String(req.body.medicationName ?? '').trim().slice(0, 160);
  const supplierName = String(req.body.supplierName ?? 'CAMEPS Congo').trim().slice(0, 120);
  const quantityOrdered = Math.max(1, Math.min(2000, Number(req.body.quantityOrdered ?? 20)));
  const unitCostXaf = Math.max(0, Number(req.body.unitCostXaf ?? 0));
  const expectedDate = String(req.body.expectedDate ?? '').trim().slice(0, 30);
  const priority = String(req.body.priority ?? 'Réapprovisionnement').trim().slice(0, 60);
  const notes = String(req.body.notes ?? '').trim().slice(0, 400);

  if (!medicationName || !supplierName || !expectedDate) {
    res.status(400).json({ error: 'Produit, fournisseur et date prévue requis.' });
    return;
  }

  try {
    const created = await createProcurementOrder({
      pharmacyId,
      medicationId,
      medicationName,
      supplierName,
      quantityOrdered,
      unitCostXaf,
      expectedDate,
      priority,
      notes,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch(
  '/api/pharmacist/procurements/:id/receive',
  withSeed,
  requireAuth,
  async (req: AuthRequest, res) => {
    const user = req.appUser!;
    if (user.role !== 'pharmacist' && user.role !== 'admin') {
      res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
      return;
    }
    const orderId = Number(req.params.id);
    const pharmacyId = authorizePharmacistTarget(
      req,
      req.body.pharmacyId ? Number(req.body.pharmacyId) : null
    );
    if (pharmacyId === -1 || !pharmacyId || !orderId) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    try {
      const updated = await receiveProcurementOrder({ orderId, pharmacyId });
      if (!updated) {
        res.status(404).json({ error: 'Commande fournisseur introuvable.' });
        return;
      }
      invalidatePublicCache();
      res.json(updated);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur';
      res.status(500).json({ error: message });
    }
  }
);

app.put('/api/pharmacist/inventory', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const medicationId = Number(req.body.medicationId);
  const quantity = Number(req.body.quantity);
  const priceXaf = Number(req.body.priceXaf);

  if (!medicationId || Number.isNaN(quantity) || Number.isNaN(priceXaf)) {
    res.status(400).json({ error: 'Paramètres de stock invalides.' });
    return;
  }

  try {
    const updated = await upsertPharmacyInventory({
      pharmacyId,
      medicationId,
      quantity,
      priceXaf,
    });
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/pharmacist/inventory/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const inventoryId = Number(req.params.id);
  const pharmacyId = authorizePharmacistTarget(
    req,
    req.query.pharmacyId ? Number(req.query.pharmacyId) : null
  );

  if (pharmacyId === -1 || !pharmacyId || !inventoryId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  try {
    const deleted = await deleteInventoryItem(pharmacyId, inventoryId);
    if (!deleted) {
      res.status(404).json({ error: 'Ligne de stock introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json({ deletedId: deleted.id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/pharmacist/medications', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const name = String(req.body.name ?? '').trim();
  const genericName = String(req.body.genericName ?? '').trim();
  const category = String(req.body.category ?? 'Antalgique').trim();
  const dosage = String(req.body.dosage ?? 'Boîte').trim();
  const form = String(req.body.form ?? 'Comprimés').trim();
  const manufacturer = String(req.body.manufacturer ?? 'Laboratoire agréé').trim();
  const description = String(req.body.description ?? '').trim();
  const requiresPrescription = Boolean(req.body.requiresPrescription);
  const quantity = Number(req.body.quantity ?? 10);
  const priceXaf = Number(req.body.priceXaf ?? 2500);

  if (!name || !genericName) {
    res.status(400).json({ error: 'Nom commercial et DCI requis.' });
    return;
  }

  try {
    const result = await addMedicationWithInitialStock({
      pharmacyId,
      name,
      genericName,
      category,
      dosage,
      form,
      manufacturer,
      description,
      requiresPrescription,
      quantity,
      priceXaf,
    });
    invalidatePublicCache();
    res.status(201).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/pharmacist/shifts', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const startDate = String(req.body.startDate ?? '').trim();
  const endDate = String(req.body.endDate ?? '').trim();
  const shiftType = String(req.body.shiftType ?? 'Garde de Nuit (20h - 07h)').trim();
  const notes = String(req.body.notes ?? '').trim().slice(0, 400);

  if (!startDate || !endDate) {
    res.status(400).json({ error: 'Dates de début et de fin requises.' });
    return;
  }

  try {
    const shift = await declareDutyShift({
      pharmacyId,
      startDate,
      endDate,
      shiftType,
      notes,
    });
    invalidatePublicCache();
    res.status(201).json(shift);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/pharmacist/requests/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const requestId = Number(req.params.id);
  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const status = String(req.body.status ?? '');
  const pharmacyReply = String(req.body.pharmacyReply ?? '').trim().slice(0, 400);

  if (!requestId || !['confirmed', 'unavailable', 'completed'].includes(status)) {
    res.status(400).json({ error: 'Paramètres de mise à jour invalides.' });
    return;
  }

  try {
    const updated = await updateCustomerRequestStatus({
      requestId,
      pharmacyId,
      status,
      pharmacyReply,
    });
    if (!updated) {
      res.status(404).json({ error: 'Demande introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/pharmacist/prescriptions/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'pharmacist' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux pharmaciens.' });
    return;
  }

  const prescriptionId = Number(req.params.id);
  const pharmacyId = authorizePharmacistTarget(
    req,
    req.body.pharmacyId ? Number(req.body.pharmacyId) : null
  );
  if (pharmacyId === -1 || !pharmacyId) {
    res.status(403).json({ error: 'Accès refusé.' });
    return;
  }

  const status = String(req.body.status ?? '');
  const pharmacyNotes = String(req.body.pharmacyNotes ?? '').trim().slice(0, 500);
  const estimatedTotalXaf = Number(req.body.estimatedTotalXaf ?? 0);

  if (
    !prescriptionId ||
    !['preparing', 'ready', 'completed', 'rejected'].includes(status)
  ) {
    res.status(400).json({ error: 'Statut d’ordonnance invalide.' });
    return;
  }

  try {
    const updated = await updatePrescriptionStatus({
      prescriptionId,
      pharmacyId,
      status,
      pharmacyNotes,
      estimatedTotalXaf,
    });
    if (!updated) {
      res.status(404).json({ error: 'Ordonnance introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Pharmacist Online Prescription Scanner Routes
app.get(
  '/api/pharmacist/prescriptions/lookup',
  withSeed,
  requireAuth,
  async (req: AuthRequest, res) => {
    const user = req.appUser!;
    if (user.role !== 'pharmacist' && user.role !== 'admin') {
      res.status(403).json({ error: 'Accès réservé aux pharmaciens vérifiés.' });
      return;
    }

    const requested = req.query.pharmacyId ? Number(req.query.pharmacyId) : null;
    const pharmacyId = authorizePharmacistTarget(req, requested);
    if (pharmacyId === -1 || !pharmacyId) {
      res.status(403).json({ error: 'Accès refusé à cette officine.' });
      return;
    }

    const code = String(req.query.code ?? '').trim();
    if (!code) {
      res.status(400).json({ error: 'Veuillez saisir ou scanner un code ordonnance (ex : RX-CG-...).' });
      return;
    }

    try {
      const result = await lookupPrescriptionByCode({ code, pharmacyId });
      if (!result) {
        res.status(404).json({
          error: `Aucune ordonnance numérique trouvée pour le code « ${code.toUpperCase()} ».`,
        });
        return;
      }
      res.json(result);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur';
      res.status(500).json({ error: message });
    }
  }
);

app.post(
  '/api/pharmacist/prescriptions/scan',
  withSeed,
  requireAuth,
  async (req: AuthRequest, res) => {
    const user = req.appUser!;
    if (user.role !== 'pharmacist' && user.role !== 'admin') {
      res.status(403).json({ error: 'Accès réservé aux pharmaciens vérifiés.' });
      return;
    }

    const requested = req.body.pharmacyId ? Number(req.body.pharmacyId) : null;
    const pharmacyId = authorizePharmacistTarget(req, requested);
    if (pharmacyId === -1 || !pharmacyId) {
      res.status(403).json({ error: 'Accès refusé à cette officine.' });
      return;
    }

    const code = String(req.body.code ?? '').trim();
    const importToQueue = req.body.importToQueue !== false;
    if (!code) {
      res.status(400).json({ error: 'Code ordonnance requis pour valider le scan.' });
      return;
    }

    try {
      const result = await scanAndImportPrescription({
        code,
        pharmacyId,
        pharmacistName: user.displayName || user.email,
        importToQueue,
      });
      if (!result) {
        res.status(404).json({ error: `Ordonnance « ${code.toUpperCase()} » introuvable.` });
        return;
      }
      invalidatePublicCache();
      res.json(result);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur';
      res.status(500).json({ error: message });
    }
  }
);

// Strict Insurer Ownership Guard
function authorizeInsurerTarget(req: AuthRequest, requestedInsurerId?: number | null): number | null {
  const user = req.appUser!;
  if (user.role === 'admin') {
    return requestedInsurerId || user.insurerId || 1;
  }
  if (user.role === 'insurer') {
    if (!user.insurerId) return null;
    if (requestedInsurerId && requestedInsurerId !== user.insurerId) {
      return -1; // Cross-insurer access denied
    }
    return user.insurerId;
  }
  return null;
}

app.get('/api/insurer/dashboard', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'insurer' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux assureurs santé et administrateurs.' });
    return;
  }

  const requested = req.query.insurerId ? Number(req.query.insurerId) : null;
  const insurerId = authorizeInsurerTarget(req, requested);
  if (insurerId === -1) {
    res.status(403).json({ error: 'Accès refusé aux dossiers d’un autre assureur.' });
    return;
  }
  if (!insurerId) {
    res.status(400).json({ error: 'Aucune assurance santé rattachée à votre compte.' });
    return;
  }

  try {
    const data = await getInsurerDashboardData(insurerId);
    if (!data) {
      res.status(404).json({ error: 'Assureur santé introuvable.' });
      return;
    }
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/insurer/claims/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'insurer' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux assureurs santé.' });
    return;
  }

  const claimId = Number(req.params.id);
  const requested = req.body.insurerId ? Number(req.body.insurerId) : null;
  const insurerId = authorizeInsurerTarget(req, requested);
  if (insurerId === -1 || !insurerId || !claimId) {
    res.status(403).json({ error: 'Accès refusé à ce dossier de prise en charge.' });
    return;
  }

  const status = String(req.body.status ?? '');
  const insurerNote = String(req.body.insurerNote ?? '').trim().slice(0, 500);
  if (!['pre_approved', 'validated', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'Décision assureur invalide.' });
    return;
  }

  try {
    const updated = await reviewInsuranceClaim({
      claimId,
      insurerId,
      status: status as 'pre_approved' | 'validated' | 'rejected',
      insurerNote,
      reviewerName: user.displayName || user.email,
    });
    if (!updated) {
      res.status(404).json({ error: 'Dossier de prise en charge introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Strict Doctor Ownership Guard & Practitioner Workspace APIs
function authorizeDoctorTarget(req: AuthRequest, requestedDoctorId?: number | null): number | null {
  const user = req.appUser!;
  if (user.role === 'admin') {
    return requestedDoctorId || user.doctorId || 1;
  }
  if (user.role === 'doctor') {
    if (!user.doctorId) return null;
    if (requestedDoctorId && requestedDoctorId !== user.doctorId) {
      return -1;
    }
    return user.doctorId;
  }
  return null;
}

app.get('/api/doctor/dashboard', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'doctor' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux médecins et administrateurs médicaux.' });
    return;
  }

  const requested = req.query.doctorId ? Number(req.query.doctorId) : null;
  const doctorId = authorizeDoctorTarget(req, requested);
  if (doctorId === -1) {
    res.status(403).json({ error: 'Accès refusé aux consultations d’un autre praticien.' });
    return;
  }
  if (!doctorId) {
    res.status(400).json({ error: 'Aucun profil médecin rattaché à votre compte.' });
    return;
  }

  try {
    const data = await getDoctorDashboardData(doctorId);
    if (!data) {
      res.status(404).json({ error: 'Profil médecin introuvable.' });
      return;
    }
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/doctor/consultations/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  const user = req.appUser!;
  if (user.role !== 'doctor' && user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux médecins autorisés.' });
    return;
  }

  const consultationId = Number(req.params.id);
  const requested = req.body.doctorId ? Number(req.body.doctorId) : null;
  const doctorId = authorizeDoctorTarget(req, requested);
  if (doctorId === -1 || !doctorId || !consultationId) {
    res.status(403).json({ error: 'Accès refusé à cette consultation.' });
    return;
  }

  const status = String(req.body.status ?? '');
  const doctorNotes = String(req.body.doctorNotes ?? '').trim().slice(0, 600);
  const prescriptionSummary = String(req.body.prescriptionSummary ?? '').trim().slice(0, 600);
  const pathologyCategory =
    typeof req.body.pathologyCategory === 'string'
      ? req.body.pathologyCategory.trim().slice(0, 80)
      : undefined;

  if (!['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'].includes(status)) {
    res.status(400).json({ error: 'Statut de consultation invalide.' });
    return;
  }

  try {
    const result = await updateConsultationByDoctor({
      consultationId,
      doctorId,
      isAdminOverride: user.role === 'admin',
      status,
      doctorNotes,
      prescriptionSummary,
      pathologyCategory,
    });
    if ('error' in result) {
      res.status(result.error === 'forbidden' ? 403 : 404).json({
        error:
          result.error === 'forbidden'
            ? 'Cette consultation appartient à un autre praticien.'
            : 'Consultation introuvable.',
      });
      return;
    }
    invalidatePublicCache();
    res.json(result.consultation);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Ministry of Health & National Regulation Portal APIs ('ministry' | 'admin')
function isMinistryAuthorized(user: AuthRequest['appUser']): boolean {
  return Boolean(user && (user.role === 'ministry' || user.role === 'admin'));
}

app.get('/api/ministry/dashboard', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (!isMinistryAuthorized(req.appUser)) {
    res.status(403).json({
      error: 'Accès réservé au Ministère de la Santé (DPM / DGLM) et aux administrateurs.',
    });
    return;
  }
  try {
    const data = await getMinistryDashboardData();
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post(
  '/api/ministry/medication-controls',
  withSeed,
  requireAuth,
  async (req: AuthRequest, res) => {
    if (!isMinistryAuthorized(req.appUser)) {
      res.status(403).json({ error: 'Accès réservé au Ministère de la Santé.' });
      return;
    }

    const medicationName = String(req.body.medicationName ?? '').trim().slice(0, 140);
    const dci = String(req.body.dci ?? '').trim().slice(0, 140);
    const batchNumber = String(req.body.batchNumber ?? '').trim().slice(0, 80);
    const manufacturer = String(req.body.manufacturer ?? '').trim().slice(0, 120);
    const distributor = String(req.body.distributor ?? 'CAMEPS Congo').trim().slice(0, 100);
    const therapeuticClass = String(req.body.therapeuticClass ?? 'Antipaludique').trim().slice(0, 80);
    const controlStatus = String(req.body.controlStatus ?? 'conforme').trim();
    const reason = String(req.body.reason ?? '').trim().slice(0, 400);
    const citiesAffected = String(req.body.citiesAffected ?? 'Toutes les villes').trim().slice(0, 160);
    const pharmacyStockFrozen = Boolean(req.body.pharmacyStockFrozen);

    if (
      !medicationName ||
      !dci ||
      !batchNumber ||
      !['conforme', 'sous_surveillance', 'rappel_lot', 'faux_suspect'].includes(controlStatus)
    ) {
      res.status(400).json({ error: 'Médicament, DCI, numéro de lot et statut valides requis.' });
      return;
    }

    try {
      const created = await createMedicationControl({
        medicationName,
        dci,
        batchNumber,
        manufacturer: manufacturer || 'Non précisé',
        distributor,
        therapeuticClass,
        controlStatus,
        reason,
        citiesAffected,
        pharmacyStockFrozen,
        inspectedBy: req.appUser!.displayName || 'LNCMQ / Ministère de la Santé',
      });
      invalidatePublicCache();
      res.status(201).json(created);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur';
      res.status(500).json({ error: message });
    }
  }
);

app.patch(
  '/api/ministry/medication-controls/:id',
  withSeed,
  requireAuth,
  async (req: AuthRequest, res) => {
    if (!isMinistryAuthorized(req.appUser)) {
      res.status(403).json({ error: 'Accès réservé au Ministère de la Santé.' });
      return;
    }

    const controlId = Number(req.params.id);
    const controlStatus = String(req.body.controlStatus ?? '').trim();
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 400) : undefined;
    const pharmacyStockFrozen =
      typeof req.body.pharmacyStockFrozen === 'boolean' ? req.body.pharmacyStockFrozen : undefined;

    if (
      !controlId ||
      !['conforme', 'sous_surveillance', 'rappel_lot', 'faux_suspect'].includes(controlStatus)
    ) {
      res.status(400).json({ error: 'Statut de contrôle de lot invalide.' });
      return;
    }

    try {
      const updated = await updateMedicationControl(controlId, {
        controlStatus,
        reason,
        pharmacyStockFrozen,
        inspectedBy: req.appUser!.displayName || 'LNCMQ / Ministère de la Santé',
      });
      if (!updated) {
        res.status(404).json({ error: 'Lot de médicament introuvable.' });
        return;
      }
      invalidatePublicCache();
      res.json(updated);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur';
      res.status(500).json({ error: message });
    }
  }
);

app.post('/api/ministry/epidemics', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (!isMinistryAuthorized(req.appUser)) {
    res.status(403).json({ error: 'Accès réservé au Ministère de la Santé.' });
    return;
  }

  const diseaseName = String(req.body.diseaseName ?? '').trim().slice(0, 140);
  const category = String(req.body.category ?? 'Paludisme').trim().slice(0, 80);
  const city = String(req.body.city ?? 'Brazzaville').trim().slice(0, 60);
  const department = String(req.body.department ?? city).trim().slice(0, 80);
  const alertLevel = String(req.body.alertLevel ?? 'Vigilance').trim();
  const reportedCases = Math.max(0, Number(req.body.reportedCases ?? 0));
  const activeCases = Math.max(0, Number(req.body.activeCases ?? 0));
  const hospitalizedCases = Math.max(0, Number(req.body.hospitalizedCases ?? 0));
  const preventiveMeasures = String(req.body.preventiveMeasures ?? '').trim().slice(0, 500);
  const recommendedStockAlert = String(req.body.recommendedStockAlert ?? '').trim().slice(0, 300);

  if (
    !diseaseName ||
    !preventiveMeasures ||
    !['Veille', 'Vigilance', 'Alerte Épidémique', 'Riposte Active'].includes(alertLevel)
  ) {
    res.status(400).json({ error: 'Pathologie, niveau de vigilance et mesures préventives requis.' });
    return;
  }

  try {
    const created = await createEpidemicAlert({
      diseaseName,
      category,
      city,
      department,
      alertLevel,
      reportedCases,
      activeCases,
      hospitalizedCases,
      preventiveMeasures,
      recommendedStockAlert: recommendedStockAlert || 'Solutés, TDR, antipyrétiques',
      coordinatorName: req.appUser!.displayName || 'DGLM / Ministère de la Santé',
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/ministry/epidemics/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (!isMinistryAuthorized(req.appUser)) {
    res.status(403).json({ error: 'Accès réservé au Ministère de la Santé.' });
    return;
  }

  const alertId = Number(req.params.id);
  const updates: Partial<{
    alertLevel: string;
    reportedCases: number;
    activeCases: number;
    hospitalizedCases: number;
    preventiveMeasures: string;
    recommendedStockAlert: string;
    status: string;
  }> = {};

  if (
    typeof req.body.alertLevel === 'string' &&
    ['Veille', 'Vigilance', 'Alerte Épidémique', 'Riposte Active'].includes(req.body.alertLevel)
  ) {
    updates.alertLevel = req.body.alertLevel;
  }
  if (
    typeof req.body.status === 'string' &&
    ['active', 'contained', 'resolved'].includes(req.body.status)
  ) {
    updates.status = req.body.status;
  }
  if (typeof req.body.activeCases === 'number') {
    updates.activeCases = Math.max(0, req.body.activeCases);
  }
  if (typeof req.body.reportedCases === 'number') {
    updates.reportedCases = Math.max(0, req.body.reportedCases);
  }
  if (typeof req.body.hospitalizedCases === 'number') {
    updates.hospitalizedCases = Math.max(0, req.body.hospitalizedCases);
  }
  if (typeof req.body.preventiveMeasures === 'string' && req.body.preventiveMeasures.trim()) {
    updates.preventiveMeasures = req.body.preventiveMeasures.trim().slice(0, 500);
  }

  try {
    const updated = await updateEpidemicAlert(alertId, updates);
    if (!updated) {
      res.status(404).json({ error: 'Alerte épidémique introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch(
  '/api/ministry/pharmacovigilance/:id',
  withSeed,
  requireAuth,
  async (req: AuthRequest, res) => {
    if (!isMinistryAuthorized(req.appUser)) {
      res.status(403).json({ error: 'Accès réservé au Ministère de la Santé.' });
      return;
    }

    const reportId = Number(req.params.id);
    const status = String(req.body.status ?? '');
    const ministryActionNote = String(req.body.ministryActionNote ?? '').trim().slice(0, 500);
    if (!reportId || !['under_review', 'confirmed_recall', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Décision de pharmacovigilance invalide.' });
      return;
    }

    try {
      const updated = await reviewPharmacovigilanceReport({
        reportId,
        status: status as 'under_review' | 'confirmed_recall' | 'dismissed',
        ministryActionNote,
        reviewedBy: req.appUser!.displayName || 'DPM / Ministère de la Santé',
      });
      if (!updated) {
        res.status(404).json({ error: 'Signalement introuvable.' });
        return;
      }
      invalidatePublicCache();
      res.json(updated);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur';
      res.status(500).json({ error: message });
    }
  }
);

app.post('/api/ministry/health-corps', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (!isMinistryAuthorized(req.appUser)) {
    res.status(403).json({ error: 'Accès réservé au Ministère de la Santé.' });
    return;
  }

  const branchName = String(req.body.branchName ?? '').trim().slice(0, 100);
  const category = String(req.body.category ?? '').trim().slice(0, 100);
  const titleOrRole = String(req.body.titleOrRole ?? '').trim().slice(0, 140);
  const facilityName = String(req.body.facilityName ?? '').trim().slice(0, 140);
  const city = String(req.body.city ?? 'Brazzaville').trim().slice(0, 60);
  const district = String(req.body.district ?? 'Centre-Ville').trim().slice(0, 80);
  const phone = String(req.body.phone ?? '').trim().slice(0, 40);
  const available24h = Boolean(req.body.available24h);
  const servicesOffered = String(req.body.servicesOffered ?? '').trim().slice(0, 300);

  if (!branchName || !titleOrRole || !facilityName || !phone) {
    res.status(400).json({ error: 'Branche, intitulé, établissement et téléphone requis.' });
    return;
  }

  try {
    const created = await createHealthCorpsMember({
      branchName,
      category: category || branchName,
      titleOrRole,
      facilityName,
      city,
      district,
      phone,
      available24h,
      servicesOffered,
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/ministry/health-corps/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (!isMinistryAuthorized(req.appUser)) {
    res.status(403).json({ error: 'Accès réservé au Ministère de la Santé.' });
    return;
  }

  const id = Number(req.params.id);
  const updates: Partial<{ available24h: boolean; isVerifiedByMinistry: boolean }> = {};
  if (typeof req.body.available24h === 'boolean') updates.available24h = req.body.available24h;
  if (typeof req.body.isVerifiedByMinistry === 'boolean') {
    updates.isVerifiedByMinistry = req.body.isVerifiedByMinistry;
  }

  try {
    const updated = await updateHealthCorpsMember(id, updates);
    if (!updated) {
      res.status(404).json({ error: 'Structure de santé introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

// Admin Portal APIs
app.get('/api/admin/overview', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs de la plateforme.' });
    return;
  }
  try {
    const data = await getAdminOverviewData();
    res.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/pharmacies', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const name = String(req.body.name ?? '').trim();
  const city = String(req.body.city ?? 'Brazzaville').trim();
  const district = String(req.body.district ?? '').trim();
  const address = String(req.body.address ?? '').trim();
  const phone = String(req.body.phone ?? '').trim();
  const latitude = Number(req.body.latitude ?? -4.2634);
  const longitude = Number(req.body.longitude ?? 15.2832);
  const isOnDuty = Boolean(req.body.isOnDuty);
  const dutyHours = String(req.body.dutyHours ?? '07h30 - 20h00').trim();

  if (!name || !district || !address || !phone) {
    res.status(400).json({ error: 'Nom, quartier, adresse et téléphone requis.' });
    return;
  }

  try {
    const created = await createPharmacyAdmin({
      name,
      city,
      district,
      address,
      phone,
      latitude,
      longitude,
      isOnDuty,
      dutyHours,
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/admin/pharmacies/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const id = Number(req.params.id);
  const updates: Partial<{
    isVerified: boolean;
    isOnDuty: boolean;
    dutyHours: string;
    phone: string;
    address: string;
  }> = {};

  if (typeof req.body.isVerified === 'boolean') updates.isVerified = req.body.isVerified;
  if (typeof req.body.isOnDuty === 'boolean') updates.isOnDuty = req.body.isOnDuty;
  if (typeof req.body.dutyHours === 'string') updates.dutyHours = req.body.dutyHours.trim();
  if (typeof req.body.phone === 'string') updates.phone = req.body.phone.trim();
  if (typeof req.body.address === 'string') updates.address = req.body.address.trim();

  try {
    const updated = await updatePharmacyAdmin(id, updates);
    if (!updated) {
      res.status(404).json({ error: 'Pharmacie introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/admin/shifts/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const shiftId = Number(req.params.id);
  const status = req.body.status;
  if (!shiftId || (status !== 'approved' && status !== 'rejected')) {
    res.status(400).json({ error: 'Décision invalide.' });
    return;
  }

  try {
    const updated = await validateDutyShiftAdmin({
      shiftId,
      status,
      adminName: req.appUser.displayName || req.appUser.email,
    });
    if (!updated) {
      res.status(404).json({ error: 'Déclaration de garde introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/calendars', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const title = String(req.body.title ?? '').trim();
  const city = String(req.body.city ?? 'Brazzaville').trim();
  const periodLabel = String(req.body.periodLabel ?? '').trim();
  const startDate = String(req.body.startDate ?? '').trim();
  const endDate = String(req.body.endDate ?? '').trim();
  const summary = String(req.body.summary ?? '').trim();

  if (!title || !periodLabel || !startDate || !endDate) {
    res.status(400).json({ error: 'Tous les champs du calendrier sont requis.' });
    return;
  }

  try {
    const calendar = await createDutyCalendarAdmin({
      title,
      city,
      periodLabel,
      startDate,
      endDate,
      summary,
      publishedBy: req.appUser.displayName || 'Administration PharmaGarde Congo',
    });
    invalidatePublicCache();
    res.status(201).json(calendar);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/admin/calendars/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const id = Number(req.params.id);
  const isPublished = Boolean(req.body.isPublished);
  try {
    const [updated] = await db
      .update(dutyCalendars)
      .set({ isPublished })
      .where(eq(dutyCalendars.id, id))
      .returning();
    invalidatePublicCache();
    res.json(updated ?? null);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/notices', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const title = String(req.body.title ?? '').trim().slice(0, 160);
  const message = String(req.body.message ?? '').trim().slice(0, 500);
  if (!title || !message) {
    res.status(400).json({ error: 'Titre et message de l’alerte sanitaire requis.' });
    return;
  }

  try {
    const created = await createOfficialNotice({ title, message });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/admin/consultations', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs et médecins coordinateurs.' });
    return;
  }
  try {
    const [consultationsList, doctorsList] = await Promise.all([
      listAllConsultationsAdmin(),
      listDoctors(),
    ]);
    res.json({ consultations: consultationsList, doctors: doctorsList });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch(
  '/api/admin/consultations/:id',
  withSeed,
  requireAuth,
  async (req: AuthRequest, res) => {
    if (req.appUser?.role !== 'admin') {
      res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
      return;
    }
    const consultationId = Number(req.params.id);
    const status = String(req.body.status ?? '');
    const doctorNotes = String(req.body.doctorNotes ?? '').trim().slice(0, 600);
    const prescriptionSummary = String(req.body.prescriptionSummary ?? '').trim().slice(0, 600);
    const pathologyCategory =
      typeof req.body.pathologyCategory === 'string'
        ? req.body.pathologyCategory.trim().slice(0, 80)
        : undefined;

    if (
      !consultationId ||
      !['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'].includes(status)
    ) {
      res.status(400).json({ error: 'Statut de téléconsultation invalide.' });
      return;
    }

    try {
      const updated = await updateMedicalConsultationStatus({
        consultationId,
        status,
        doctorNotes,
        prescriptionSummary,
        pathologyCategory,
      });
      if (!updated) {
        res.status(404).json({ error: 'Téléconsultation introuvable.' });
        return;
      }
      invalidatePublicCache();
      res.json(updated);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur';
      res.status(500).json({ error: message });
    }
  }
);

app.post('/api/admin/doctors', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const fullName = String(req.body.fullName ?? '').trim().slice(0, 120);
  const category = String(req.body.category ?? 'Généraliste').trim().slice(0, 60);
  const specialty = String(req.body.specialty ?? 'Médecine générale').trim().slice(0, 100);
  const city = String(req.body.city ?? 'Brazzaville').trim().slice(0, 60);
  const district = String(req.body.district ?? 'Centre-Ville').trim().slice(0, 80);
  const hospitalOrClinic = String(req.body.hospitalOrClinic ?? '').trim().slice(0, 140);
  const phone = String(req.body.phone ?? '').trim().slice(0, 40);
  const experienceYears = Math.max(1, Math.min(60, Number(req.body.experienceYears ?? 5)));
  const consultationFeeXaf = Math.max(1000, Number(req.body.consultationFeeXaf ?? 10000));
  const homeVisitAvailable = Boolean(req.body.homeVisitAvailable);
  const homeVisitFeeXaf = homeVisitAvailable
    ? Math.max(1000, Number(req.body.homeVisitFeeXaf ?? 20000))
    : 0;
  const isOnDuty = Boolean(req.body.isOnDuty);
  const dutyHours = String(req.body.dutyHours ?? '08h00 - 18h00').trim().slice(0, 120);
  const bio = String(req.body.bio ?? '').trim().slice(0, 400);

  if (!fullName || !hospitalOrClinic || !phone) {
    res.status(400).json({ error: 'Nom du médecin, établissement et téléphone requis.' });
    return;
  }

  try {
    const created = await createDoctorAdmin({
      fullName,
      category,
      specialty,
      city,
      district,
      hospitalOrClinic,
      phone,
      experienceYears,
      consultationFeeXaf,
      homeVisitAvailable,
      homeVisitFeeXaf,
      isOnDuty,
      dutyHours,
      bio,
    });
    invalidatePublicCache();
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/admin/doctors/:id', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }
  const doctorId = Number(req.params.id);
  const updates: Partial<{
    isOnDuty: boolean;
    isAvailableOnline: boolean;
    dutyHours: string;
    consultationFeeXaf: number;
  }> = {};
  if (typeof req.body.isOnDuty === 'boolean') updates.isOnDuty = req.body.isOnDuty;
  if (typeof req.body.isAvailableOnline === 'boolean') {
    updates.isAvailableOnline = req.body.isAvailableOnline;
  }
  if (typeof req.body.dutyHours === 'string' && req.body.dutyHours.trim()) {
    updates.dutyHours = req.body.dutyHours.trim().slice(0, 120);
  }
  if (typeof req.body.consultationFeeXaf === 'number' && req.body.consultationFeeXaf > 0) {
    updates.consultationFeeXaf = req.body.consultationFeeXaf;
  }

  try {
    const updated = await updateDoctorStatusAdmin(doctorId, updates);
    if (!updated) {
      res.status(404).json({ error: 'Médecin introuvable.' });
      return;
    }
    invalidatePublicCache();
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/admin/users/:id/role', withSeed, requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }

  const targetUserId = Number(req.params.id);
  const role = String(req.body.role ?? '');
  const pharmacyId = req.body.pharmacyId ? Number(req.body.pharmacyId) : null;
  const insurerId = req.body.insurerId ? Number(req.body.insurerId) : null;
  const doctorId = req.body.doctorId ? Number(req.body.doctorId) : null;

  if (
    !targetUserId ||
    !['citizen', 'pharmacist', 'doctor', 'insurer', 'ministry', 'admin'].includes(role)
  ) {
    res.status(400).json({ error: 'Rôle invalide.' });
    return;
  }

  try {
    const [updated] = await db
      .update(users)
      .set({ role, pharmacyId, insurerId, doctorId })
      .where(eq(users.id, targetUserId))
      .returning();
    res.json(updated ?? null);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PharmaGarde Congo server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
