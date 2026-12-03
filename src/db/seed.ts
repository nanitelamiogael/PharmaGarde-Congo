import { count, eq } from 'drizzle-orm';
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
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

const MED_CATALOG_UPDATES: Record<
  string,
  { form: string; manufacturer: string; description: string }
> = {
  'Coartem 80/480 mg': {
    form: 'Comprimés pelliculés',
    manufacturer: 'Novartis Pharma',
    description: 'Traitement curatif de première intention du paludisme simple à Plasmodium falciparum.',
  },
  'Doliprane 1000 mg': {
    form: 'Comprimés sécables',
    manufacturer: 'Opella / Sanofi',
    description: 'Antalgique et antipyrétique indiqué en cas de fièvre et douleurs modérées chez l’adulte.',
  },
  'Augmentin 1 g': {
    form: 'Sachets poudre buvable',
    manufacturer: 'GSK',
    description: 'Antibiotique à large spectre (amoxicilline / acide clavulanique) pour infections bactériennes.',
  },
  'Ventoline 100 µg': {
    form: 'Aérosol-doseur inhalé',
    manufacturer: 'GSK',
    description: 'Bronchodilatateur d’action rapide indiqué pour la crise d’asthme et le bronchospasme.',
  },
  'Efferalgan Pédiatrique': {
    form: 'Solution buvable',
    manufacturer: 'UPSA',
    description: 'Paracétamol pédiatrique avec pipette graduée selon le poids de l’enfant (3 à 26 kg).',
  },
  'Sérum Réhydratation Orale (SRO)': {
    form: 'Poudre pour solution orale',
    manufacturer: 'OMS / Unicef Standard',
    description: 'Prévention et correction de la déshydratation aiguë chez le nourrisson et l’adulte.',
  },
  'Artésunate Injectable 60 mg': {
    form: 'Poudre + solvant IV/IM',
    manufacturer: 'Fosun Pharma',
    description: 'Traitement d’urgence hospitalier et officinal des accès palustres graves.',
  },
  'Flagyl 500 mg': {
    form: 'Comprimés pelliculés',
    manufacturer: 'Sanofi',
    description: 'Antiparasitaire et antibactérien de la famille des nitro-5-imidazolés.',
  },
  'Amlor 5 mg': {
    form: 'Gélules',
    manufacturer: 'Pfizer',
    description: 'Inhibiteur calcique indiqué dans le traitement de l’hypertension artérielle.',
  },
  'Insuline Lantus SoloStar': {
    form: 'Stylo prérempli injectable',
    manufacturer: 'Sanofi',
    description: 'Insuline basale analogue d’action prolongée (24 heures) pour le contrôle glycémique.',
  },
  'Spasfon Lyoc 80 mg': {
    form: 'Lyophilisats oraux',
    manufacturer: 'Teva Santé',
    description: 'Antispasmodique musculotrope pour douleurs abdominales, digestives et gynécologiques.',
  },
  'Azithromycine 250 mg': {
    form: 'Comprimés pelliculés',
    manufacturer: 'Biogaran',
    description: 'Antibiotique macrolide à prise unique quotidienne pour infections respiratoires et ORL.',
  },
};

const EXTRA_PARAPHARMACY_PRODUCTS = [
  {
    name: 'Bétadine Dermique 10%',
    genericName: 'Povidone iodée',
    category: 'Parapharmacie & Hygiène',
    dosage: 'Flacon 125 ml',
    form: 'Solution antiseptique',
    manufacturer: 'Mylan / Viatris',
    description: 'Antiseptique local à large spectre pour le nettoyage des plaies et soins cutanés.',
    requiresPrescription: false,
    basePrice: 2800,
  },
  {
    name: 'Compresses Stériles Gaze 10x10',
    genericName: 'Gaze hydrophile stérile',
    category: 'Parapharmacie & Hygiène',
    dosage: 'Boîte de 50 sachets',
    form: 'Dispositif médical',
    manufacturer: 'Urgo Médical',
    description: 'Compresses stériles haute absorption pour pansements et soins post-opératoires.',
    requiresPrescription: false,
    basePrice: 2200,
  },
  {
    name: 'Gel Hydroalcoolique Assainissant',
    genericName: 'Éthanol 70% + Glycérine',
    category: 'Parapharmacie & Hygiène',
    dosage: 'Flacon pompe 250 ml',
    form: 'Gel désinfectant',
    manufacturer: 'Cooper Laboratoire',
    description: 'Désinfection rapide des mains sans rinçage, enrichi en agents hydratants.',
    requiresPrescription: false,
    basePrice: 1900,
  },
  {
    name: 'Thermomètre Infrarouge Médical',
    genericName: 'Capteur frontal sans contact',
    category: 'Urgence',
    dosage: 'Unité calibrée',
    form: 'Appareil de mesure',
    manufacturer: 'Omron Healthcare',
    description: 'Mesure instantanée de la température corporelle en 1 seconde avec alarme fièvre.',
    requiresPrescription: false,
    basePrice: 14500,
  },
  {
    name: 'Tensiomètre Brassard Automatique',
    genericName: 'Oscillométrie digitale',
    category: 'Cardiologie',
    dosage: 'Brassard adulte 22-42 cm',
    form: 'Appareil médical',
    manufacturer: 'Omron M2 Basic',
    description: 'Suivi précis de la tension artérielle systolique, diastolique et du pouls à domicile.',
    requiresPrescription: false,
    basePrice: 28500,
  },
  {
    name: 'Sérum Physiologique Unidose',
    genericName: 'Chlorure de sodium 0,9%',
    category: 'Pédiatrie',
    dosage: 'Boîte de 30 unidoses 5 ml',
    form: 'Solution nasale & ophtalmique',
    manufacturer: 'Gifrer',
    description: 'Lavage nasal et oculaire quotidien du nourrisson, de l’enfant et de l’adulte.',
    requiresPrescription: false,
    basePrice: 2100,
  },
];

async function runSeed(): Promise<void> {
  const existing = await db.select({ value: count() }).from(pharmacies);
  if ((existing[0]?.value ?? 0) === 0) {
    await seedInitialData();
  }
  await enrichExistingCatalog();
  await ensureNationalCoverage();
  await enrichOperationalData();
  await ensureMedicalDirectory();
  await ensureInsuranceAndEpidemiologyData();
  await ensureMinistryAndHealthCorpsData();
}

async function enrichExistingCatalog(): Promise<void> {
  const existingMeds = await db.select().from(medications);
  for (const med of existingMeds) {
    const meta = MED_CATALOG_UPDATES[med.name];
    if (meta && !med.description) {
      await db
        .update(medications)
        .set({
          form: meta.form,
          manufacturer: meta.manufacturer,
          description: meta.description,
        })
        .where(eq(medications.id, med.id));
    }
  }

  const existingNames = new Set(existingMeds.map((m) => m.name));
  const missingExtras = EXTRA_PARAPHARMACY_PRODUCTS.filter((p) => !existingNames.has(p.name));
  if (missingExtras.length > 0) {
    const allPharmacies = await db.select().from(pharmacies);
    for (const extra of missingExtras) {
      const [insertedMed] = await db
        .insert(medications)
        .values({
          name: extra.name,
          genericName: extra.genericName,
          category: extra.category,
          dosage: extra.dosage,
          form: extra.form,
          manufacturer: extra.manufacturer,
          description: extra.description,
          requiresPrescription: extra.requiresPrescription,
        })
        .returning();

      const invRows = allPharmacies.map((pharm, idx) => {
        const qty = (idx + insertedMed.id) % 5 === 0 ? 4 : 10 + ((idx * 3 + insertedMed.id) % 18);
        return {
          pharmacyId: pharm.id,
          medicationId: insertedMed.id,
          quantity: qty,
          priceXaf: extra.basePrice + (idx % 3) * 200,
          status: qty <= 6 ? 'low' : 'available',
        };
      });
      if (invRows.length > 0) {
        await db.insert(pharmacyInventory).values(invRows);
      }
    }
  }

  const existingPrescriptions = await db.select({ value: count() }).from(prescriptions);
  if ((existingPrescriptions[0]?.value ?? 0) === 0) {
    const allPharmacies = await db.select().from(pharmacies).limit(3);
    if (allPharmacies.length > 0) {
      await db.insert(prescriptions).values([
        {
          pharmacyId: allPharmacies[0].id,
          citizenName: 'Davy Bantsimba',
          citizenPhone: '+242 06 811 23 40',
          deliveryMode: 'Retrait au comptoir de garde',
          medicationsList: 'Coartem 80/480 mg (1 boîte), Doliprane 1000 mg (1 boîte)',
          urgency: 'Urgent (garde de nuit)',
          attachmentName: 'ordonnance_chu_brazzaville.jpg',
          status: 'ready',
          pharmacyNotes: 'Ordonnance préparée et contrôlée. Disponible au guichet de garde.',
          estimatedTotalXaf: 5000,
        },
      ]);
    }
  }
}

const EXTRA_NATIONAL_PHARMACIES = [
  {
    name: 'Pharmacie Talangaï Nord',
    city: 'Brazzaville',
    district: 'Talangaï',
    address: 'Avenue Marien Ngouabi, Arrêt Mikalou',
    phone: '+242 06 628 14 70',
    latitude: -4.225,
    longitude: 15.28,
    isVerified: true,
    isOnDuty: true,
    dutyHours: 'Garde de nuit · 19h30 - 07h30',
    imageUrl: '/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg',
  },
  {
    name: 'Pharmacie du Djoué',
    city: 'Brazzaville',
    district: 'Makélékélé',
    address: 'Pont du Djoué, Avenue de la République',
    phone: '+242 05 517 89 02',
    latitude: -4.295,
    longitude: 15.24,
    isVerified: true,
    isOnDuty: true,
    dutyHours: '24h/24 · Permanence urgence pédiatrique',
    imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
  },
  {
    name: 'Pharmacie de la Sangha',
    city: 'Ouesso',
    district: 'Centre-Ville',
    address: 'Boulevard de la Sangha, face Préfecture',
    phone: '+242 06 490 11 28',
    latitude: 1.6136,
    longitude: 16.0517,
    isVerified: true,
    isOnDuty: true,
    dutyHours: 'Garde départementale · 19h30 - 07h30',
    imageUrl: '/src/assets/images/medication_stock_shelves_1796140409618.jpg',
  },
  {
    name: 'Pharmacie Centrale d’Owando',
    city: 'Owando',
    district: 'Centre',
    address: 'Avenue de l’Indépendance, près de l’Hôpital d’Owando',
    phone: '+242 05 331 64 55',
    latitude: -0.4833,
    longitude: 15.9,
    isVerified: true,
    isOnDuty: true,
    dutyHours: '24h/24 · Garde Cuvette',
    imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
  },
  {
    name: 'Pharmacie de l’Alima',
    city: 'Oyo',
    district: 'Centre-Ville',
    address: 'Route Nationale 2, Rond-Point Oyo',
    phone: '+242 06 702 33 19',
    latitude: -1.1333,
    longitude: 15.9833,
    isVerified: true,
    isOnDuty: false,
    dutyHours: '07h30 - 20h30',
    imageUrl: '/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg',
  },
  {
    name: 'Pharmacie de Madingou',
    city: 'Madingou',
    district: 'Marché Central',
    address: 'Avenue de la Gare, Centre Madingou',
    phone: '+242 05 449 20 81',
    latitude: -4.15,
    longitude: 13.55,
    isVerified: true,
    isOnDuty: true,
    dutyHours: 'Garde de nuit · 19h30 - 07h30',
    imageUrl: '/src/assets/images/medication_stock_shelves_1796140409618.jpg',
  },
  {
    name: 'Pharmacie de Sibiti',
    city: 'Sibiti',
    district: 'Centre',
    address: 'Place de la Mairie, Sibiti',
    phone: '+242 06 815 90 14',
    latitude: -3.6833,
    longitude: 13.35,
    isVerified: true,
    isOnDuty: false,
    dutyHours: '08h00 - 20h00',
    imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
  },
  {
    name: 'Pharmacie de la Likouala',
    city: 'Impfondo',
    district: 'Port Fluvial',
    address: 'Avenue du Port, Impfondo',
    phone: '+242 06 522 76 43',
    latitude: 1.6167,
    longitude: 18.0667,
    isVerified: true,
    isOnDuty: true,
    dutyHours: '24h/24 · Garde Nord Congo',
    imageUrl: '/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg',
  },
];

const EXTRA_ESSENTIAL_MEDICATIONS = [
  {
    name: 'Quinine Injectable 600 mg',
    genericName: 'Quinine dichlorhydrate',
    category: 'Antipaludéen',
    dosage: 'Boîte de 5 ampoules',
    form: 'Solution injectable',
    manufacturer: 'Sanofi / Laborex',
    description: 'Antipaludique injectable réservé au traitement hospitalier ou encadré du paludisme sévère.',
    requiresPrescription: true,
    basePrice: 2500,
  },
  {
    name: 'Test Rapide Paludisme (TDR)',
    genericName: 'Dépistage antigénique HRP2',
    category: 'Antipaludéen',
    dosage: 'Kit unitaire stérile',
    form: 'Dispositif de diagnostic',
    manufacturer: 'Abbott Diagnostics',
    description: 'Test de diagnostic rapide du paludisme avec résultat en 15 minutes.',
    requiresPrescription: false,
    basePrice: 1000,
  },
  {
    name: 'Ciprofloxacine 500 mg',
    genericName: 'Ciprofloxacine',
    category: 'Antibiotique',
    dosage: 'Boîte de 10 comprimés',
    form: 'Comprimés pelliculés',
    manufacturer: 'Biogaran',
    description: 'Antibiotique fluoroquinolone indiqué dans les infections urinaires et digestives.',
    requiresPrescription: true,
    basePrice: 3000,
  },
  {
    name: 'Metformine 500 mg',
    genericName: 'Metformine chlorhydrate',
    category: 'Cardiologie',
    dosage: 'Boîte de 30 comprimés',
    form: 'Comprimés pelliculés',
    manufacturer: 'Merck Santé',
    description: 'Traitement de référence du diabète de type 2 en prise orale quotidienne.',
    requiresPrescription: true,
    basePrice: 2000,
  },
  {
    name: 'Oméprazole 20 mg',
    genericName: 'Oméprazole',
    category: 'Antalgique',
    dosage: 'Boîte de 14 gélules',
    form: 'Gélules gastro-résistantes',
    manufacturer: 'AstraZeneca',
    description: 'Inhibiteur de la pompe à protons pour reflux gastro-œsophagien et ulcères.',
    requiresPrescription: false,
    basePrice: 2500,
  },
  {
    name: 'Ibuprofène 400 mg',
    genericName: 'Ibuprofène',
    category: 'Antalgique',
    dosage: 'Boîte de 20 comprimés',
    form: 'Comprimés enrobés',
    manufacturer: 'UPSA',
    description: 'Anti-inflammatoire non stéroïdien contre douleurs aiguës, céphalées et fièvre.',
    requiresPrescription: false,
    basePrice: 1500,
  },
  {
    name: 'Oxygène Médical (Bouteille)',
    genericName: 'Oxygène gazeux médicinal O2',
    category: 'Urgence',
    dosage: 'Consigne & recharge 2L',
    form: 'Gaz médical d’urgence',
    manufacturer: 'Air Liquide Santé',
    description: 'Assistance respiratoire d’urgence sur prescription médicale ou évacuation.',
    requiresPrescription: true,
    basePrice: 15000,
  },
];

async function ensureNationalCoverage(): Promise<void> {
  const existingPharmacies = await db.select().from(pharmacies);
  const existingPharmacyNames = new Set(existingPharmacies.map((p) => p.name));
  const existingMeds = await db.select().from(medications);
  const existingMedNames = new Set(existingMeds.map((m) => m.name));

  const newPharms = [];
  for (const ph of EXTRA_NATIONAL_PHARMACIES) {
    if (!existingPharmacyNames.has(ph.name)) {
      const [inserted] = await db.insert(pharmacies).values(ph).returning();
      newPharms.push(inserted);
    }
  }

  const newMeds = [];
  for (const med of EXTRA_ESSENTIAL_MEDICATIONS) {
    if (!existingMedNames.has(med.name)) {
      const [inserted] = await db
        .insert(medications)
        .values({
          name: med.name,
          genericName: med.genericName,
          category: med.category,
          dosage: med.dosage,
          form: med.form,
          manufacturer: med.manufacturer,
          description: med.description,
          requiresPrescription: med.requiresPrescription,
        })
        .returning();
      newMeds.push({ ...inserted, basePrice: med.basePrice });
    }
  }

  if (newPharms.length > 0) {
    const allMeds = await db.select().from(medications);
    const invToInsert: Array<{
      pharmacyId: number;
      medicationId: number;
      quantity: number;
      priceXaf: number;
      status: string;
    }> = [];
    for (const np of newPharms) {
      allMeds.forEach((med, idx) => {
        const seedVal = (np.id * 5 + idx * 3) % 10;
        const qty = seedVal === 0 ? 0 : seedVal <= 2 ? 5 : 14 + seedVal * 2;
        const extraMeta = EXTRA_ESSENTIAL_MEDICATIONS.find((e) => e.name === med.name);
        const base = extraMeta?.basePrice ?? 3200;
        invToInsert.push({
          pharmacyId: np.id,
          medicationId: med.id,
          quantity: qty,
          priceXaf: base + ((np.id + idx) % 3) * 150,
          status: qty === 0 ? 'out_of_stock' : qty <= 6 ? 'low' : 'available',
        });
      });
    }
    if (invToInsert.length > 0) {
      await db.insert(pharmacyInventory).values(invToInsert);
    }
  }

  if (newMeds.length > 0) {
    const allPharmsNow = await db.select().from(pharmacies);
    const invToInsert: Array<{
      pharmacyId: number;
      medicationId: number;
      quantity: number;
      priceXaf: number;
      status: string;
    }> = [];
    for (const nm of newMeds) {
      allPharmsNow.forEach((ph, idx) => {
        const seedVal = (ph.id * 3 + nm.id * 7) % 10;
        const qty = seedVal === 0 ? 0 : seedVal <= 2 ? 4 : 12 + seedVal * 2;
        invToInsert.push({
          pharmacyId: ph.id,
          medicationId: nm.id,
          quantity: qty,
          priceXaf: nm.basePrice + (idx % 3) * 150,
          status: qty === 0 ? 'out_of_stock' : qty <= 6 ? 'low' : 'available',
        });
      });
    }
    if (invToInsert.length > 0) {
      await db.insert(pharmacyInventory).values(invToInsert);
    }
  }
}

async function enrichOperationalData(): Promise<void> {
  const allPharmacies = await db.select().from(pharmacies).orderBy(pharmacies.id);
  if (allPharmacies.length === 0) return;
  const p1 = allPharmacies[0];
  const p2 = allPharmacies[1] ?? p1;
  const p6 = allPharmacies[5] ?? p1;

  const existingPayments = await db.select({ value: count() }).from(payments);
  if ((existingPayments[0]?.value ?? 0) === 0) {
    await db.insert(payments).values([
      {
        pharmacyId: p1.id,
        payerName: 'Chancelvie Makosso',
        payerPhoneMasked: '+242 06 *** ** 09',
        provider: 'MTN MoMo',
        transactionRef: 'PG-MTN-261201A',
        amountXaf: 7000,
        paymentStatus: 'authorized_escrow',
        pharmacyControlNote: 'En attente de validation officinale avant débit définitif',
      },
      {
        pharmacyId: p1.id,
        payerName: 'Brice Ngoma',
        payerPhoneMasked: '+242 05 *** ** 33',
        provider: 'Airtel Money',
        transactionRef: 'PG-AIR-261201B',
        amountXaf: 2400,
        paymentStatus: 'captured',
        pharmacyControlNote: 'Produit contrôlé et remis au comptoir',
        controlledBy: 'Dr. Mpassi (Titulaire)',
      },
      {
        pharmacyId: p6.id,
        payerName: 'Nadège Mavoungou',
        payerPhoneMasked: '+242 06 *** ** 45',
        provider: 'MTN MoMo',
        transactionRef: 'PG-MTN-261201C',
        amountXaf: 4200,
        paymentStatus: 'authorized_escrow',
        pharmacyControlNote: 'Ordonnance Ventoline à vérifier au comptoir',
      },
    ]);
  }

  const existingCustomers = await db.select({ value: count() }).from(pharmacyCustomers);
  if ((existingCustomers[0]?.value ?? 0) === 0) {
    await db.insert(pharmacyCustomers).values([
      {
        pharmacyId: p1.id,
        fullName: 'Chancelvie Makosso',
        phone: '+242 06 442 18 09',
        district: 'Ouenzé',
        clinicalNotes: 'Traitement antipaludéen familial · Suivi pédiatrique ponctuel',
        totalOrders: 3,
        totalSpentXaf: 14500,
      },
      {
        pharmacyId: p1.id,
        fullName: 'Brice Ngoma',
        phone: '+242 05 618 74 33',
        district: 'Poto-Poto',
        clinicalNotes: 'Aucune allergie connue · Préférence Airtel Money',
        totalOrders: 5,
        totalSpentXaf: 26800,
      },
      {
        pharmacyId: p1.id,
        fullName: 'Davy Bantsimba',
        phone: '+242 06 811 23 40',
        district: 'Moungali',
        clinicalNotes: 'Patient suivi cardiologie (Amlor 5 mg mensuel)',
        totalOrders: 4,
        totalSpentXaf: 31200,
      },
      {
        pharmacyId: p2.id,
        fullName: 'Estelle Loubaki',
        phone: '+242 06 509 84 12',
        district: 'Centre-Ville',
        clinicalNotes: 'Allergie pénicilline signalée — privilégier macrolides sur avis médical',
        totalOrders: 2,
        totalSpentXaf: 9600,
      },
    ]);
  }

  const existingProcurements = await db.select({ value: count() }).from(procurementOrders);
  if ((existingProcurements[0]?.value ?? 0) === 0) {
    const allMeds = await db.select().from(medications).limit(4);
    await db.insert(procurementOrders).values([
      {
        pharmacyId: p1.id,
        medicationId: allMeds[0]?.id ?? null,
        medicationName: allMeds[0]?.name ?? 'Coartem 80/480 mg',
        supplierName: 'CAMEPS Congo',
        quantityOrdered: 40,
        unitCostXaf: 2600,
        totalCostXaf: 104000,
        expectedDate: '2026-12-04',
        priority: 'Critique',
        status: 'ordered',
        notes: 'Réapprovisionnement pré-week-end de garde Brazzaville',
      },
      {
        pharmacyId: p1.id,
        medicationId: allMeds[3]?.id ?? null,
        medicationName: allMeds[3]?.name ?? 'Ventoline 100 µg',
        supplierName: 'Laborex Congo',
        quantityOrdered: 25,
        unitCostXaf: 3100,
        totalCostXaf: 77500,
        expectedDate: '2026-12-06',
        priority: 'Réapprovisionnement',
        status: 'planned',
        notes: 'Commande hebdomadaire inhalateurs urgence',
      },
      {
        pharmacyId: p1.id,
        medicationId: allMeds[1]?.id ?? null,
        medicationName: allMeds[1]?.name ?? 'Doliprane 1000 mg',
        supplierName: 'Ubipharm Brazzaville',
        quantityOrdered: 60,
        unitCostXaf: 1050,
        totalCostXaf: 63000,
        expectedDate: '2026-12-01',
        priority: 'Préventif',
        status: 'received',
        notes: 'Lot contrôlé et réceptionné en rayon',
      },
    ]);
  }
}

async function seedInitialData(): Promise<void> {
  const insertedPharmacies = await db
    .insert(pharmacies)
    .values([
      {
        name: 'Pharmacie Saint-Michel',
        city: 'Brazzaville',
        district: 'Poto-Poto',
        address: 'Avenue de la Paix, face Rond-Point Poto-Poto',
        phone: '+242 06 612 45 10',
        latitude: -4.2634,
        longitude: 15.2832,
        isVerified: true,
        isOnDuty: true,
        dutyHours: '24h/24 · Garde active jusqu’à 07h30',
        imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
      },
      {
        name: 'Pharmacie du Boulevard',
        city: 'Brazzaville',
        district: 'Centre-Ville',
        address: 'Boulevard Denis Sassou-Nguesso, Immeuble CNSS',
        phone: '+242 05 534 18 90',
        latitude: -4.2695,
        longitude: 15.2768,
        isVerified: true,
        isOnDuty: true,
        dutyHours: 'Garde de nuit · 19h30 - 07h30',
        imageUrl: '/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg',
      },
      {
        name: 'Pharmacie Croix du Sud',
        city: 'Brazzaville',
        district: 'Bacongo',
        address: 'Avenue de l’OUA, Marché Total',
        phone: '+242 06 841 22 04',
        latitude: -4.2876,
        longitude: 15.2584,
        isVerified: true,
        isOnDuty: false,
        dutyHours: '07h30 - 20h00',
        imageUrl: '/src/assets/images/medication_stock_shelves_1796140409618.jpg',
      },
      {
        name: 'Pharmacie de Moungali',
        city: 'Brazzaville',
        district: 'Moungali',
        address: 'Avenue des Trois Martyrs, Rond-Point Moungali',
        phone: '+242 06 903 77 15',
        latitude: -4.2528,
        longitude: 15.2749,
        isVerified: true,
        isOnDuty: true,
        dutyHours: '24h/24 · Garde continue',
        imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
      },
      {
        name: 'Pharmacie Mfilou Espoir',
        city: 'Brazzaville',
        district: 'Mfilou',
        address: 'Route de l’Aéroport Maya-Maya, Arrêt Mfilou',
        phone: '+242 05 719 63 40',
        latitude: -4.2491,
        longitude: 15.2314,
        isVerified: true,
        isOnDuty: false,
        dutyHours: '08h00 - 20h30',
        imageUrl: '/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg',
      },
      {
        name: 'Pharmacie de l’Océan',
        city: 'Pointe-Noire',
        district: 'Lumumba',
        address: 'Avenue Charles de Gaulle, Centre-Ville',
        phone: '+242 06 672 14 88',
        latitude: -4.7761,
        longitude: 11.8636,
        isVerified: true,
        isOnDuty: true,
        dutyHours: '24h/24 · Garde active jusqu’à 08h00',
        imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
      },
      {
        name: 'Pharmacie Tié-Tié Santé',
        city: 'Pointe-Noire',
        district: 'Tié-Tié',
        address: 'Avenue de l’Indépendance, Carrefour Tié-Tié',
        phone: '+242 05 588 92 11',
        latitude: -4.7894,
        longitude: 11.8842,
        isVerified: true,
        isOnDuty: true,
        dutyHours: 'Garde de nuit · 20h00 - 07h30',
        imageUrl: '/src/assets/images/medication_stock_shelves_1796140409618.jpg',
      },
      {
        name: 'Pharmacie Loandjili Nord',
        city: 'Pointe-Noire',
        district: 'Loandjili',
        address: 'Route Nationale 1, Rond-Point Loandjili',
        phone: '+242 06 410 35 62',
        latitude: -4.7495,
        longitude: 11.8891,
        isVerified: true,
        isOnDuty: false,
        dutyHours: '07h30 - 20h00',
        imageUrl: '/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg',
      },
      {
        name: 'Pharmacie Centrale du Niari',
        city: 'Dolisie',
        district: 'Centre-Ville',
        address: 'Avenue de la République, près de l’Hôpital Général',
        phone: '+242 06 515 29 44',
        latitude: -4.1983,
        longitude: 12.6666,
        isVerified: true,
        isOnDuty: true,
        dutyHours: '24h/24 · Garde départementale',
        imageUrl: '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg',
      },
      {
        name: 'Pharmacie de la Bouenza',
        city: 'Nkayi',
        district: 'Centre',
        address: 'Avenue de l’Indépendance, face Mairie de Nkayi',
        phone: '+242 05 320 48 19',
        latitude: -4.1819,
        longitude: 13.2844,
        isVerified: true,
        isOnDuty: true,
        dutyHours: 'Garde de nuit · 19h00 - 07h30',
        imageUrl: '/src/assets/images/medication_stock_shelves_1796140409618.jpg',
      },
    ])
    .returning();

  const insertedMeds = await db
    .insert(medications)
    .values([
      {
        name: 'Coartem 80/480 mg',
        genericName: 'Artéméther + Luméfantrine',
        category: 'Antipaludéen',
        dosage: 'Boîte de 6 comprimés',
        ...MED_CATALOG_UPDATES['Coartem 80/480 mg'],
        requiresPrescription: false,
      },
      {
        name: 'Doliprane 1000 mg',
        genericName: 'Paracétamol',
        category: 'Antalgique',
        dosage: 'Boîte de 8 comprimés',
        ...MED_CATALOG_UPDATES['Doliprane 1000 mg'],
        requiresPrescription: false,
      },
      {
        name: 'Augmentin 1 g',
        genericName: 'Amoxicilline + Acide clavulanique',
        category: 'Antibiotique',
        dosage: 'Boîte de 14 sachets',
        ...MED_CATALOG_UPDATES['Augmentin 1 g'],
        requiresPrescription: true,
      },
      {
        name: 'Ventoline 100 µg',
        genericName: 'Salbutamol',
        category: 'Urgence',
        dosage: 'Flacon inhalateur 200 doses',
        ...MED_CATALOG_UPDATES['Ventoline 100 µg'],
        requiresPrescription: true,
      },
      {
        name: 'Efferalgan Pédiatrique',
        genericName: 'Paracétamol sirop',
        category: 'Pédiatrie',
        dosage: 'Flacon 90 ml',
        ...MED_CATALOG_UPDATES['Efferalgan Pédiatrique'],
        requiresPrescription: false,
      },
      {
        name: 'Sérum Réhydratation Orale (SRO)',
        genericName: 'Électrolytes + Glucose',
        category: 'Pédiatrie',
        dosage: 'Lot de 10 sachets',
        ...MED_CATALOG_UPDATES['Sérum Réhydratation Orale (SRO)'],
        requiresPrescription: false,
      },
      {
        name: 'Artésunate Injectable 60 mg',
        genericName: 'Artésunate',
        category: 'Antipaludéen',
        dosage: 'Flacon + solvant IV/IM',
        ...MED_CATALOG_UPDATES['Artésunate Injectable 60 mg'],
        requiresPrescription: true,
      },
      {
        name: 'Flagyl 500 mg',
        genericName: 'Métronidazole',
        category: 'Antibiotique',
        dosage: 'Boîte de 14 comprimés',
        ...MED_CATALOG_UPDATES['Flagyl 500 mg'],
        requiresPrescription: true,
      },
      {
        name: 'Amlor 5 mg',
        genericName: 'Amlodipine',
        category: 'Cardiologie',
        dosage: 'Boîte de 30 gélules',
        ...MED_CATALOG_UPDATES['Amlor 5 mg'],
        requiresPrescription: true,
      },
      {
        name: 'Insuline Lantus SoloStar',
        genericName: 'Insuline glargine 100 UI/ml',
        category: 'Urgence',
        dosage: 'Stylo prérempli 3 ml',
        ...MED_CATALOG_UPDATES['Insuline Lantus SoloStar'],
        requiresPrescription: true,
      },
      {
        name: 'Spasfon Lyoc 80 mg',
        genericName: 'Phloroglucinol',
        category: 'Antalgique',
        dosage: 'Boîte de 10 lyophilisats',
        ...MED_CATALOG_UPDATES['Spasfon Lyoc 80 mg'],
        requiresPrescription: false,
      },
      {
        name: 'Azithromycine 250 mg',
        genericName: 'Azithromycine',
        category: 'Antibiotique',
        dosage: 'Boîte de 6 comprimés',
        ...MED_CATALOG_UPDATES['Azithromycine 250 mg'],
        requiresPrescription: true,
      },
    ])
    .returning();

  const inventoryRows: Array<{
    pharmacyId: number;
    medicationId: number;
    quantity: number;
    priceXaf: number;
    status: string;
  }> = [];

  const basePrices = [3500, 1500, 6800, 4200, 2400, 1800, 5500, 2900, 7200, 12500, 3100, 4800];

  insertedPharmacies.forEach((pharm, pIdx) => {
    insertedMeds.forEach((med, mIdx) => {
      const seedVal = (pIdx * 7 + mIdx * 3) % 10;
      if (seedVal === 9 && mIdx > 5) {
        return;
      }
      const quantity = seedVal === 0 ? 0 : seedVal <= 2 ? 4 + seedVal : 12 + seedVal * 3;
      const status = quantity === 0 ? 'out_of_stock' : quantity <= 6 ? 'low' : 'available';
      const priceXaf = basePrices[mIdx] + (pIdx % 3) * 150;
      inventoryRows.push({
        pharmacyId: pharm.id,
        medicationId: med.id,
        quantity,
        priceXaf,
        status,
      });
    });
  });

  await db.insert(pharmacyInventory).values(inventoryRows);

  await db.insert(dutyShifts).values([
    {
      pharmacyId: insertedPharmacies[0].id,
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      shiftType: 'Garde 24h/24',
      status: 'approved',
      notes: 'Équipe complète · Stock antipaludéen et pédiatrie vérifié',
      validatedBy: 'Direction Générale de la Pharmacie',
    },
    {
      pharmacyId: insertedPharmacies[1].id,
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      shiftType: 'Garde de Nuit (20h - 07h)',
      status: 'approved',
      notes: 'Permanence nocturne centre-ville',
      validatedBy: 'Direction Générale de la Pharmacie',
    },
    {
      pharmacyId: insertedPharmacies[5].id,
      startDate: '2026-12-01',
      endDate: '2026-12-03',
      shiftType: 'Garde 24h/24',
      status: 'approved',
      notes: 'Permanence maritime Pointe-Noire',
      validatedBy: 'Inspection Départementale Kouilou',
    },
    {
      pharmacyId: insertedPharmacies[2].id,
      startDate: '2026-12-05',
      endDate: '2026-12-07',
      shiftType: 'Week-end & Férié',
      status: 'pending',
      notes: 'Demande de rotation week-end Bacongo — 2 pharmaciens assistants confirmés',
    },
    {
      pharmacyId: insertedPharmacies[7].id,
      startDate: '2026-12-06',
      endDate: '2026-12-07',
      shiftType: 'Garde de Nuit (20h - 07h)',
      status: 'pending',
      notes: 'Tour de garde secteur Loandjili RN1',
    },
  ]);

  await db.insert(dutyCalendars).values([
    {
      title: 'Calendrier Officiel des Gardes — Brazzaville (Décembre 2026 · Semaine 1)',
      city: 'Brazzaville',
      periodLabel: '01 Déc – 07 Déc 2026',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      summary: 'Couverture 24h/24 assurée sur Poto-Poto, Centre-Ville, Moungali, Bacongo et Talangaï.',
      publishedBy: 'Ordre National des Pharmaciens du Congo',
      isPublished: true,
    },
    {
      title: 'Calendrier Officiel des Gardes — Pointe-Noire (Décembre 2026 · Semaine 1)',
      city: 'Pointe-Noire',
      periodLabel: '01 Déc – 07 Déc 2026',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      summary: 'Rotation nocturne et continue sur Lumumba, Tié-Tié, Mvou-Mvou et Loandjili.',
      publishedBy: 'Direction Départementale de la Santé · Kouilou',
      isPublished: true,
    },
    {
      title: 'Calendrier Départemental — Dolisie & Nkayi',
      city: 'Dolisie',
      periodLabel: '01 Déc – 15 Déc 2026',
      startDate: '2026-12-01',
      endDate: '2026-12-15',
      summary: 'Permanences d’urgence Niari & Bouenza coordonnées avec les hôpitaux généraux.',
      publishedBy: 'Coordination Pharmaceutique Niari-Bouenza',
      isPublished: true,
    },
  ]);

  await db.insert(customerRequests).values([
    {
      pharmacyId: insertedPharmacies[0].id,
      medicationId: insertedMeds[0].id,
      citizenName: 'Chancelvie Makosso',
      citizenPhone: '+242 06 442 18 09',
      medicationName: 'Coartem 80/480 mg',
      quantityRequested: 2,
      unitPriceXaf: 3500,
      totalXaf: 7000,
      deliveryMode: 'Retrait en pharmacie',
      note: 'Passage prévu dans 20 minutes depuis Ouenzé.',
      status: 'pending',
    },
    {
      pharmacyId: insertedPharmacies[0].id,
      medicationId: insertedMeds[4].id,
      citizenName: 'Brice Ngoma',
      citizenPhone: '+242 05 618 74 33',
      medicationName: 'Efferalgan Pédiatrique',
      quantityRequested: 1,
      unitPriceXaf: 2400,
      totalXaf: 2400,
      deliveryMode: 'Retrait en pharmacie',
      note: 'Pour enfant de 4 ans, urgence fièvre nocturne.',
      status: 'confirmed',
      pharmacyReply: 'Flacon réservé au comptoir de garde, présentez-vous à l’entrée nuit.',
    },
    {
      pharmacyId: insertedPharmacies[5].id,
      medicationId: insertedMeds[3].id,
      citizenName: 'Nadège Mavoungou',
      citizenPhone: '+242 06 790 12 45',
      medicationName: 'Ventoline 100 µg',
      quantityRequested: 1,
      unitPriceXaf: 4200,
      totalXaf: 4200,
      deliveryMode: 'Livraison à domicile',
      note: 'Disponibilité urgente secteur Lumumba.',
      status: 'pending',
    },
  ]);

  await db.insert(notifications).values([
    {
      targetRole: 'all',
      pharmacyId: insertedPharmacies[0].id,
      title: 'Garde nocturne active à Brazzaville',
      message: 'Les pharmacies Saint-Michel, du Boulevard et de Moungali assurent la permanence 24h/24 cette nuit.',
      isRead: false,
    },
    {
      targetRole: 'pharmacist',
      pharmacyId: insertedPharmacies[0].id,
      title: 'Nouvelle demande client reçue',
      message: 'Chancelvie Makosso souhaite réserver 2 boîtes de Coartem 80/480 mg.',
      isRead: false,
    },
    {
      targetRole: 'admin',
      pharmacyId: insertedPharmacies[2].id,
      title: '2 déclarations de garde en attente',
      message: 'Pharmacie Croix du Sud et Pharmacie Loandjili Nord attendent votre validation.',
      isRead: false,
    },
  ]);
}

async function ensureMedicalDirectory(): Promise<void> {
  const existingDoctors = await db.select({ value: count() }).from(doctors);
  if ((existingDoctors[0]?.value ?? 0) === 0) {
    const insertedDoctors = await db
      .insert(doctors)
      .values([
        {
          fullName: 'Dr. Armel Ngakosso',
          category: 'Médecin de garde',
          specialty: 'Médecine d’urgence & Garde',
          city: 'Brazzaville',
          district: 'Poto-Poto',
          hospitalOrClinic: 'CHU de Brazzaville · Pôle Urgences',
          phone: '+242 06 612 40 18',
          experienceYears: 11,
          consultationFeeXaf: 10000,
          homeVisitAvailable: true,
          homeVisitFeeXaf: 20000,
          isOnDuty: true,
          isAvailableOnline: true,
          dutyHours: '24h/24 · Permanence urgence nuit & week-end',
          languages: 'Français · Lingala · Kituba',
          bio: 'Médecin urgentiste assurant les téléconsultations de garde et l’orientation rapide sans déplacement inutile.',
        },
        {
          fullName: 'Dr. Nadège Koutika',
          category: 'Médecin de garde',
          specialty: 'Urgences médicales & Pédiatrie de nuit',
          city: 'Pointe-Noire',
          district: 'Lumumba',
          hospitalOrClinic: 'Hôpital Général Adolphe Sicé',
          phone: '+242 05 584 21 90',
          experienceYears: 9,
          consultationFeeXaf: 10000,
          homeVisitAvailable: true,
          homeVisitFeeXaf: 20000,
          isOnDuty: true,
          isAvailableOnline: true,
          dutyHours: 'Garde nocturne · 19h00 - 07h30',
          languages: 'Français · Kituba',
          bio: 'Prise en charge en ligne des fièvres aiguës, accès palustres et urgences pédiatriques nocturnes.',
        },
        {
          fullName: 'Dr. Franck Bissila',
          category: 'Médecin de garde',
          specialty: 'Médecine d’urgence & Soins intensifs',
          city: 'Dolisie',
          district: 'Centre-Ville',
          hospitalOrClinic: 'Hôpital Général de Dolisie',
          phone: '+242 06 530 14 77',
          experienceYears: 10,
          consultationFeeXaf: 8000,
          homeVisitAvailable: true,
          homeVisitFeeXaf: 16000,
          isOnDuty: true,
          isAvailableOnline: true,
          dutyHours: '24h/24 · Garde départementale Niari',
          languages: 'Français · Kituba',
          bio: 'Téléconsultation immédiate et visite à domicile dans le périmètre urbain de Dolisie et Nkayi.',
        },
        {
          fullName: 'Dr. Mireille Mabiala',
          category: 'Généraliste',
          specialty: 'Médecine générale & Paludisme',
          city: 'Brazzaville',
          district: 'Bacongo',
          hospitalOrClinic: 'Clinique Médicale Bacongo',
          phone: '+242 06 671 88 24',
          experienceYears: 8,
          consultationFeeXaf: 7500,
          homeVisitAvailable: true,
          homeVisitFeeXaf: 15000,
          isOnDuty: true,
          isAvailableOnline: true,
          dutyHours: '08h00 - 20h00 · Vidéo & Visite à domicile',
          languages: 'Français · Lari · Lingala',
          bio: 'Consultations générales à distance, renouvellement d’ordonnances et visites à domicile pour personnes âgées ou à mobilité réduite.',
        },
        {
          fullName: 'Dr. Serge Moukoko',
          category: 'Généraliste',
          specialty: 'Médecine générale & Suivi familial',
          city: 'Pointe-Noire',
          district: 'Tié-Tié',
          hospitalOrClinic: 'Centre Médical Tié-Tié',
          phone: '+242 05 710 49 62',
          experienceYears: 12,
          consultationFeeXaf: 7500,
          homeVisitAvailable: true,
          homeVisitFeeXaf: 15000,
          isOnDuty: false,
          isAvailableOnline: true,
          dutyHours: '08h00 - 19h00',
          languages: 'Français · Kituba · Vili',
          bio: 'Suivi médical familial, bilan infectieux, ordonnances numériques transmises aux pharmacies partenaires.',
        },
        {
          fullName: 'Dr. Patricia Ondongo',
          category: 'Généraliste',
          specialty: 'Médecine générale & Prévention',
          city: 'Ouesso',
          district: 'Centre-Ville',
          hospitalOrClinic: 'Hôpital de Base d’Ouesso',
          phone: '+242 06 498 55 12',
          experienceYears: 7,
          consultationFeeXaf: 6500,
          homeVisitAvailable: false,
          homeVisitFeeXaf: 0,
          isOnDuty: true,
          isAvailableOnline: true,
          dutyHours: '07h30 - 19h00 · Téléconsultation Nord Congo',
          languages: 'Français · Lingala',
          bio: 'Téléconsultation accessible dans la Sangha, la Cuvette et la Likouala pour éviter les longs trajets.',
        },
        {
          fullName: 'Dr. Clarisse Malonga',
          category: 'Spécialiste',
          specialty: 'Pédiatrie',
          city: 'Brazzaville',
          district: 'Moungali',
          hospitalOrClinic: 'Polyclinique Les Orchidées',
          phone: '+242 06 842 19 03',
          experienceYears: 14,
          consultationFeeXaf: 15000,
          homeVisitAvailable: true,
          homeVisitFeeXaf: 25000,
          isOnDuty: true,
          isAvailableOnline: true,
          dutyHours: '08h00 - 21h00 · Astreinte pédiatrique',
          languages: 'Français · Lingala',
          bio: 'Spécialiste du nourrisson et de l’enfant : fièvres, troubles respiratoires, nutrition et vaccination.',
        },
        {
          fullName: 'Dr. Henriette Bouanga',
          category: 'Spécialiste',
          specialty: 'Cardiologie',
          city: 'Brazzaville',
          district: 'Centre-Ville',
          hospitalOrClinic: 'Centre Cardiovasculaire du Fleuve',
          phone: '+242 06 903 77 41',
          experienceYears: 16,
          consultationFeeXaf: 18000,
          homeVisitAvailable: false,
          homeVisitFeeXaf: 0,
          isOnDuty: false,
          isAvailableOnline: true,
          dutyHours: '08h30 - 17h30',
          languages: 'Français · Kituba',
          bio: 'Suivi de l’hypertension artérielle, lecture d’ECG à distance et ajustement thérapeutique.',
        },
        {
          fullName: 'Dr. Solange Tchicaya',
          category: 'Spécialiste',
          specialty: 'Gynécologie-Obstétrique',
          city: 'Pointe-Noire',
          district: 'Mvou-Mvou',
          hospitalOrClinic: 'Clinique Maternité Océane',
          phone: '+242 05 640 32 88',
          experienceYears: 13,
          consultationFeeXaf: 15000,
          homeVisitAvailable: false,
          homeVisitFeeXaf: 0,
          isOnDuty: true,
          isAvailableOnline: true,
          dutyHours: '08h00 - 20h00 · Suivi grossesse en ligne',
          languages: 'Français · Kituba',
          bio: 'Téléconsultation prénatale, conseils post-partum et orientation rapide vers la maternité.',
        },
        {
          fullName: 'Dr. Arsène Okemba',
          category: 'Spécialiste',
          specialty: 'Diabétologie & Endocrinologie',
          city: 'Brazzaville',
          district: 'Talangaï',
          hospitalOrClinic: 'Hôpital de Base de Talangaï',
          phone: '+242 06 551 94 20',
          experienceYears: 12,
          consultationFeeXaf: 15000,
          homeVisitAvailable: false,
          homeVisitFeeXaf: 0,
          isOnDuty: false,
          isAvailableOnline: true,
          dutyHours: '08h00 - 17h00',
          languages: 'Français · Lingala',
          bio: 'Équilibration glycémique à distance, adaptation de doses d’insuline et suivi métabolique.',
        },
        {
          fullName: 'Dr. Lionel Poaty',
          category: 'Spécialiste',
          specialty: 'Pneumologie & Asthme',
          city: 'Pointe-Noire',
          district: 'Loandjili',
          hospitalOrClinic: 'Hôpital de Base de Loandjili',
          phone: '+242 06 729 63 15',
          experienceYears: 11,
          consultationFeeXaf: 15000,
          homeVisitAvailable: true,
          homeVisitFeeXaf: 25000,
          isOnDuty: false,
          isAvailableOnline: true,
          dutyHours: '08h30 - 18h00',
          languages: 'Français · Kituba',
          bio: 'Prise en charge de l’asthme, bronchites chroniques et bilan respiratoire sans attente.',
        },
      ])
      .returning();

    if (insertedDoctors.length > 0) {
      await db.insert(medicalConsultations).values([
        {
          doctorId: insertedDoctors[0].id,
          patientName: 'Davy Bantsimba',
          patientPhone: '+242 06 811 23 40',
          city: 'Brazzaville',
          district: 'Moungali',
          consultationMode: 'Vidéo HD sécurisée',
          urgencyLevel: 'Urgence immédiate (Garde)',
          symptoms: 'Fièvre à 39,2°C, frissons et courbatures depuis ce soir, difficulté à me déplacer.',
          preferredSlot: 'Immédiat (dans les 20 min)',
          paymentProvider: 'MTN MoMo',
          feeXaf: 10000,
          paymentRef: 'CON-MTN-261202A',
          status: 'confirmed',
          doctorNotes: 'Téléconsultation confirmée. Préparer un test TDR paludisme si disponible.',
          prescriptionSummary: 'Coartem 80/480 mg (1 boîte), Doliprane 1000 mg (1 boîte)',
        },
        {
          doctorId: insertedDoctors[3].id,
          patientName: 'Estelle Loubaki',
          patientPhone: '+242 06 509 84 12',
          city: 'Brazzaville',
          district: 'Bacongo',
          consultationMode: 'Médecin à domicile',
          urgencyLevel: 'Rapide (Aujourd’hui)',
          symptoms: 'Douleurs articulaires importantes empêchant le déplacement jusqu’au cabinet.',
          preferredSlot: 'Aujourd’hui · 16h00',
          paymentProvider: 'Airtel Money',
          feeXaf: 15000,
          paymentRef: 'CON-AIR-261202B',
          status: 'pending',
          doctorNotes: '',
          prescriptionSummary: '',
        },
      ]);
    }
  }

  const existingGuides = await db.select({ value: count() }).from(healthGuides);
  if ((existingGuides[0]?.value ?? 0) === 0) {
    await db.insert(healthGuides).values([
      {
        title: 'Fièvre élevée et suspicion de paludisme',
        category: 'Paludisme & Fièvre',
        summary: 'Conduite à tenir avant le déplacement : dépistage rapide (TDR), hydratation et consultation médicale en ligne.',
        guidanceSteps: 'Prenez la température, réalisez un TDR en pharmacie ou demandez une téléconsultation de garde avant toute prise d’antipaludéen sans avis médical.',
        warningSigns: 'Convulsions, somnolence inhabituelle, vomissements incoercibles, difficultés respiratoires ou température > 40°C : appelez le SAMU 118 immédiatement.',
        recommendedSpecialty: 'Médecin de garde',
      },
      {
        title: 'Crise d’asthme et gêne respiratoire nocturne',
        category: 'Urgences & Premiers secours',
        summary: 'Évaluer la gravité de la crise à domicile et contacter un médecin de garde ou pneumologue sans délai.',
        guidanceSteps: 'Installez la personne assise, administrez 2 bouffées du bronchodilatateur de secours (Ventoline) et vérifiez la disponibilité d’oxygène médical sur la carte.',
        warningSigns: 'Impossibilité de parler, lèvres bleutées ou absence d’amélioration après 15 minutes : contactez immédiatement le 118.',
        recommendedSpecialty: 'Pneumologie & Asthme',
      },
      {
        title: 'Fièvre et déshydratation chez le nourrisson',
        category: 'Maternité & Pédiatrie',
        summary: 'Surveillance pédiatrique à domicile avec réhydratation orale (SRO) et avis pédiatrique vidéo.',
        guidanceSteps: 'Proposez du Sérum de Réhydratation Orale par petites gorgées répétées et consultez un pédiatre en ligne pour adapter la posologie au poids exact.',
        warningSigns: 'Refus total de boire, yeux cernés, couches sèches depuis plus de 6 heures ou enfant difficile à réveiller.',
        recommendedSpecialty: 'Pédiatrie',
      },
      {
        title: 'Poussée hypertensive et suivi cardiaque',
        category: 'Maladies chroniques',
        summary: 'Que faire en cas de maux de tête intenses, vertiges ou chiffres tensionnels élevés à l’automesure.',
        guidanceSteps: 'Reposez-vous 15 minutes au calme, notez 3 mesures espacées de 5 minutes sur votre tensiomètre et transmettez-les au cardiologue en téléconsultation.',
        warningSigns: 'Douleur thoracique, paralysie d’un membre, trouble brutal de la parole ou de la vision : urgence vitale 118.',
        recommendedSpecialty: 'Cardiologie',
      },
      {
        title: 'Suivi du diabète et équilibre glycémique',
        category: 'Maladies chroniques',
        summary: 'Ajustement du traitement oral ou de l’insuline sans file d’attente hospitalière.',
        guidanceSteps: 'Rassemblez vos dernières glycémies à jeun et réservez un créneau avec un diabétologue pour renouveler votre ordonnance directement vers une pharmacie.',
        warningSigns: 'Sueurs froides, malaise brutal, confusion ou glycémie inférieure à 0,70 g/L : resucrage immédiat et avis médical.',
        recommendedSpecialty: 'Diabétologie & Endocrinologie',
      },
      {
        title: 'Suivi prénatal & Urgences maternité',
        category: 'Maternité & Pédiatrie',
        summary: 'Accompagnement obstétrical à distance pour éviter les déplacements fatigants durant la grossesse.',
        guidanceSteps: 'Consultez votre gynécologue-obstétricien en vidéo pour interpréter vos bilans biologiques et préparer votre trousse d’accouchement en pharmacie.',
        warningSigns: 'Saignements, contractions régulières précoces, fièvre ou perte de liquide : rendez-vous en urgence à la maternité la plus proche.',
        recommendedSpecialty: 'Gynécologie-Obstétrique',
      },
    ]);
  }

  const existingFacilities = await db.select({ value: count() }).from(healthFacilities);
  if ((existingFacilities[0]?.value ?? 0) === 0) {
    await db.insert(healthFacilities).values([
      {
        name: 'Centre Hospitalier Universitaire de Brazzaville (CHU-B)',
        facilityType: 'CHU / Hôpital Général',
        city: 'Brazzaville',
        district: 'Centre-Ville',
        address: 'Boulevard Auxence Ickonga, Brazzaville',
        emergencyPhone: '+242 06 668 41 00',
        servicesSummary: 'Urgences 24h/24 · Réanimation · Pédiatrie · Maternité · Cardiologie',
        isOpen24h: true,
        latitude: -4.2704,
        longitude: 15.2768,
      },
      {
        name: 'Hôpital de Base de Talangaï',
        facilityType: 'CHU / Hôpital Général',
        city: 'Brazzaville',
        district: 'Talangaï',
        address: 'Avenue Marien Ngouabi, Talangaï',
        emergencyPhone: '+242 06 654 20 11',
        servicesSummary: 'Urgences médicales · Maternité · Laboratoire · Garde permanente',
        isOpen24h: true,
        latitude: -4.2279,
        longitude: 15.2848,
      },
      {
        name: 'Hôpital de Base de Makélékélé',
        facilityType: 'CHU / Hôpital Général',
        city: 'Brazzaville',
        district: 'Makélékélé',
        address: 'Avenue de l’OUA, Makélékélé',
        emergencyPhone: '+242 05 533 18 45',
        servicesSummary: 'Médecine générale · Urgences pédiatriques · Soins infirmiers',
        isOpen24h: true,
        latitude: -4.2901,
        longitude: 15.2494,
      },
      {
        name: 'Hôpital Général Adolphe Sicé',
        facilityType: 'CHU / Hôpital Général',
        city: 'Pointe-Noire',
        district: 'Lumumba',
        address: 'Boulevard Général Charles de Gaulle, Pointe-Noire',
        emergencyPhone: '+242 05 594 12 30',
        servicesSummary: 'Urgences 24h/24 · Chirurgie · Gynécologie · Pédiatrie',
        isOpen24h: true,
        latitude: -4.7772,
        longitude: 11.8639,
      },
      {
        name: 'Hôpital de Base de Loandjili',
        facilityType: 'CHU / Hôpital Général',
        city: 'Pointe-Noire',
        district: 'Loandjili',
        address: 'Route Nationale 1, Secteur Loandjili',
        emergencyPhone: '+242 06 618 72 90',
        servicesSummary: 'Urgences · Pneumologie · Médecine interne · Maternité',
        isOpen24h: true,
        latitude: -4.749,
        longitude: 11.8842,
      },
      {
        name: 'Hôpital Général de Dolisie',
        facilityType: 'CHU / Hôpital Général',
        city: 'Dolisie',
        district: 'Centre-Ville',
        address: 'Avenue de la République, Dolisie',
        emergencyPhone: '+242 06 515 30 00',
        servicesSummary: 'Urgences départementales Niari · Chirurgie · Maternité',
        isOpen24h: true,
        latitude: -4.1984,
        longitude: 12.6675,
      },
      {
        name: 'Hôpital de Base d’Ouesso',
        facilityType: 'CHU / Hôpital Général',
        city: 'Ouesso',
        district: 'Centre-Ville',
        address: 'Avenue de la Sangha, Ouesso',
        emergencyPhone: '+242 06 491 08 22',
        servicesSummary: 'Urgences 24h/24 · Médecine générale · Pédiatrie · Paludisme',
        isOpen24h: true,
        latitude: 1.6152,
        longitude: 16.0504,
      },
      {
        name: 'SAMU Congo & Secours Médical d’Urgence',
        facilityType: 'Centre de Secours',
        city: 'Brazzaville',
        district: 'National',
        address: 'Coordination Nationale · Interventions 24h/24',
        emergencyPhone: '118',
        servicesSummary: 'Régulation médicale d’urgence · Ambulance · Évacuation sanitaire',
        isOpen24h: true,
        latitude: -4.2672,
        longitude: 15.2745,
      },
    ]);
  }
}

async function ensureInsuranceAndEpidemiologyData(): Promise<void> {
  // 1. Congolese Health Insurers & Mutuals
  const existingInsurers = await db.select({ value: count() }).from(healthInsurers);
  if ((existingInsurers[0]?.value ?? 0) === 0) {
    await db.insert(healthInsurers).values([
      {
        name: 'NSIA Assurances Santé Congo',
        shortName: 'NSIA Santé',
        insurerType: 'Assureur santé privé',
        city: 'Brazzaville',
        address: 'Avenue Amilcar Cabral, Centre-Ville, Brazzaville',
        phone: '+242 06 620 44 00',
        email: 'sante.congo@groupensia.com',
        coverageRatePercent: 80,
        annualCeilingXaf: 4500000,
        coveredServices: 'Téléconsultation · Pharmacie de garde · Hospitalisation · Maternité',
        partnerPharmaciesCount: 28,
        isActive: true,
      },
      {
        name: 'AGC — Assurances Générales du Congo',
        shortName: 'AGC Santé',
        insurerType: 'Assureur santé privé',
        city: 'Brazzaville',
        address: 'Boulevard Denis Sassou-Nguesso, Brazzaville',
        phone: '+242 05 581 12 00',
        email: 'prestations@agcassurances.cg',
        coverageRatePercent: 80,
        annualCeilingXaf: 4000000,
        coveredServices: 'Ordonnances officinales · Soins ambulatoires · Spécialistes',
        partnerPharmaciesCount: 24,
        isActive: true,
      },
      {
        name: 'ARC — Assurances et Réassurances du Congo',
        shortName: 'ARC Santé',
        insurerType: 'Assureur santé public & entreprise',
        city: 'Brazzaville',
        address: 'Avenue Foch, Centre-Ville, Brazzaville',
        phone: '+242 06 670 19 30',
        email: 'sante@arccongo.cg',
        coverageRatePercent: 75,
        annualCeilingXaf: 3500000,
        coveredServices: 'Médicaments essentiels · Urgences · Consultations générales',
        partnerPharmaciesCount: 32,
        isActive: true,
      },
      {
        name: 'Ascoma Congo — Courtage & Tiers Payant Santé',
        shortName: 'Ascoma Congo',
        insurerType: 'Gestionnaire tiers payant',
        city: 'Pointe-Noire',
        address: 'Avenue Charles de Gaulle, Pointe-Noire',
        phone: '+242 05 740 88 10',
        email: 'tierspayant@ascoma.cg',
        coverageRatePercent: 85,
        annualCeilingXaf: 6000000,
        coveredServices: 'Tiers payant direct en pharmacie · Téléconsultation · Évacuation',
        partnerPharmaciesCount: 30,
        isActive: true,
      },
      {
        name: 'CAMU — Caisse d’Assurance Maladie Universelle',
        shortName: 'CAMU Congo',
        insurerType: 'Mutuelle publique nationale',
        city: 'Brazzaville',
        address: 'Quartier Plateau, Brazzaville',
        phone: '+242 06 500 18 18',
        email: 'contact@camu.gouv.cg',
        coverageRatePercent: 70,
        annualCeilingXaf: 1800000,
        coveredServices: 'Paludisme · Pédiatrie · Maternité · Médicaments génériques essentiels',
        partnerPharmaciesCount: 42,
        isActive: true,
      },
      {
        name: 'CNSS — Action Sanitaire & Mutuelle Salariés',
        shortName: 'CNSS Santé',
        insurerType: 'Organisme social & mutuelle',
        city: 'Brazzaville',
        address: 'Immeuble CNSS, Boulevard Denis Sassou-Nguesso',
        phone: '+242 05 534 00 40',
        email: 'sante@cnss.cg',
        coverageRatePercent: 75,
        annualCeilingXaf: 2500000,
        coveredServices: 'Consultations · Maladies chroniques (HTA, Diabète) · Pharmacie',
        partnerPharmaciesCount: 36,
        isActive: true,
      },
    ]);
  }

  const allInsurers = await db.select().from(healthInsurers).orderBy(healthInsurers.id);
  const allPharmacies = await db.select().from(pharmacies).orderBy(pharmacies.id);
  const allConsultations = await db
    .select()
    .from(medicalConsultations)
    .orderBy(medicalConsultations.id);
  const allPrescriptions = await db.select().from(prescriptions).orderBy(prescriptions.id);
  const allDoctors = await db.select().from(doctors).orderBy(doctors.id);

  // 2. Backfill rxCode & insurer linkage on existing consultations & prescriptions
  for (let i = 0; i < allConsultations.length; i++) {
    const c = allConsultations[i];
    if (!c.rxCode) {
      const insurer = allInsurers[i % allInsurers.length];
      const estimatedMedCost = c.prescriptionSummary ? 12500 : 0;
      const rate = insurer?.coverageRatePercent ?? 80;
      const covered = Math.round((estimatedMedCost * rate) / 100);
      await db
        .update(medicalConsultations)
        .set({
          rxCode: `RX-CG-26120${c.id}`,
          pathologyCategory: i === 0 ? 'Paludisme' : 'Rhumatologie & Douleurs',
          insurerId: insurer?.id ?? null,
          insuranceMemberNumber: insurer ? `${insurer.shortName.slice(0, 3).toUpperCase()}-242-88${c.id}` : '',
          insuranceStatus: c.prescriptionSummary ? 'preview' : 'none',
          coveredAmountXaf: covered,
        })
        .where(eq(medicalConsultations.id, c.id));
    }
  }

  for (let i = 0; i < allPrescriptions.length; i++) {
    const rx = allPrescriptions[i];
    if (!rx.rxCode) {
      const insurer = allInsurers[(i + 1) % allInsurers.length];
      const baseTotal = rx.estimatedTotalXaf > 0 ? rx.estimatedTotalXaf : 9400;
      const rate = insurer?.coverageRatePercent ?? 80;
      const covered = Math.round((baseTotal * rate) / 100);
      await db
        .update(prescriptions)
        .set({
          rxCode: `RX-CG-PH260${rx.id}`,
          pathologyCategory:
            rx.medicationsList.toLowerCase().includes('coartem')
              ? 'Paludisme'
              : rx.medicationsList.toLowerCase().includes('ventoline')
              ? 'Infections respiratoires & Asthme'
              : 'Infections & Antibiotiques',
          insurerId: insurer?.id ?? null,
          insuranceMemberNumber: insurer ? `${insurer.shortName.slice(0, 3).toUpperCase()}-242-51${rx.id}` : '',
          insuranceStatus: 'pre_approved',
          coveredAmountXaf: covered,
          estimatedTotalXaf: baseTotal,
        })
        .where(eq(prescriptions.id, rx.id));
    }
  }

  // 3. Seed insurance claims (early previews of doctor prescriptions + pharmacy scans)
  const existingClaims = await db.select({ value: count() }).from(insuranceClaims);
  if ((existingClaims[0]?.value ?? 0) === 0 && allInsurers.length > 0) {
    const c1 = allConsultations[0];
    const rx1 = allPrescriptions[0];
    const doc1 = allDoctors[0];
    const docCardio = allDoctors.find((d) => d.specialty === 'Cardiologie') ?? allDoctors[0];
    const docPed = allDoctors.find((d) => d.specialty === 'Pédiatrie') ?? allDoctors[0];
    const p1 = allPharmacies[0];
    const pPn = allPharmacies.find((p) => p.city === 'Pointe-Noire') ?? p1;

    await db.insert(insuranceClaims).values([
      {
        insurerId: allInsurers[0].id,
        consultationId: c1?.id ?? null,
        doctorId: doc1?.id ?? null,
        pharmacyId: p1?.id ?? null,
        rxCode: `RX-CG-26120${c1?.id ?? 1}`,
        sourceType: 'Ordonnance médecin',
        patientMaskedName: 'Davy B. (Brazzaville)',
        memberNumberMasked: 'NSI-242-***881',
        city: 'Brazzaville',
        pathologyCategory: 'Paludisme',
        medicationsSummary: 'Coartem 80/480 mg (1 boîte), Doliprane 1000 mg (1 boîte)',
        totalAmountXaf: 12500,
        coverageRatePercent: allInsurers[0].coverageRatePercent,
        coveredAmountXaf: 10000,
        patientCopayXaf: 2500,
        status: 'preview',
        insurerNote: 'Aperçu reçu dès émission de l’ordonnance par Dr. Armel Ngakosso.',
      },
      {
        insurerId: allInsurers[1]?.id ?? allInsurers[0].id,
        prescriptionId: rx1?.id ?? null,
        pharmacyId: p1?.id ?? null,
        doctorId: docPed?.id ?? null,
        rxCode: `RX-CG-PH260${rx1?.id ?? 1}`,
        sourceType: 'Dépôt pharmacie',
        patientMaskedName: 'Brice N. (Poto-Poto)',
        memberNumberMasked: 'AGC-242-***511',
        city: 'Brazzaville',
        pathologyCategory: 'Infections & Antibiotiques',
        medicationsSummary: rx1?.medicationsList || 'Augmentin 1 g (1 boîte), Doliprane 1000 mg (1 boîte)',
        totalAmountXaf: 9400,
        coverageRatePercent: allInsurers[1]?.coverageRatePercent ?? 80,
        coveredAmountXaf: 7520,
        patientCopayXaf: 1880,
        status: 'pre_approved',
        insurerNote: 'Prise en charge 80% pré-approuvée pour délivrance en pharmacie de garde.',
        reviewedBy: 'Cellule Médicale AGC',
        reviewedAt: new Date(),
      },
      {
        insurerId: allInsurers[2]?.id ?? allInsurers[0].id,
        doctorId: docCardio?.id ?? null,
        pharmacyId: p1?.id ?? null,
        rxCode: 'RX-CG-261299',
        sourceType: 'Ordonnance médecin',
        patientMaskedName: 'Justine M. (Moungali)',
        memberNumberMasked: 'ARC-242-***304',
        city: 'Brazzaville',
        pathologyCategory: 'Hypertension & Cardiologie',
        medicationsSummary: 'Amlor 5 mg (2 boîtes · renouvellement mensuel HTA), Kardégic 75 mg',
        totalAmountXaf: 16800,
        coverageRatePercent: allInsurers[2]?.coverageRatePercent ?? 75,
        coveredAmountXaf: 12600,
        patientCopayXaf: 4200,
        status: 'preview',
        insurerNote: 'Ordonnance chronique de cardiologie transmise en aperçu avant passage au comptoir.',
      },
      {
        insurerId: allInsurers[3]?.id ?? allInsurers[0].id,
        doctorId: docPed?.id ?? null,
        pharmacyId: pPn?.id ?? null,
        rxCode: 'RX-CG-PN4402',
        sourceType: 'Ordonnance médecin',
        patientMaskedName: 'Kévin T. (Lumumba)',
        memberNumberMasked: 'ASC-242-***772',
        city: 'Pointe-Noire',
        pathologyCategory: 'Infections respiratoires & Asthme',
        medicationsSummary: 'Ventoline 100 µg (1 inhalateur), Azithromycine 250 mg (1 boîte)',
        totalAmountXaf: 14200,
        coverageRatePercent: allInsurers[3]?.coverageRatePercent ?? 85,
        coveredAmountXaf: 12070,
        patientCopayXaf: 2130,
        status: 'validated',
        insurerNote: 'Accord tiers payant validé · Numéro scannable directement à Pointe-Noire.',
        reviewedBy: 'Service Tiers Payant Ascoma',
        reviewedAt: new Date(),
      },
      {
        insurerId: allInsurers[4]?.id ?? allInsurers[0].id,
        doctorId: docPed?.id ?? null,
        pharmacyId: p1?.id ?? null,
        rxCode: 'RX-CG-CAM910',
        sourceType: 'Ordonnance médecin',
        patientMaskedName: 'Ornella B. (Bacongo)',
        memberNumberMasked: 'CAM-242-***119',
        city: 'Brazzaville',
        pathologyCategory: 'Affections pédiatriques & Fièvres',
        medicationsSummary: 'Efferalgan Pédiatrique (1 flacon), Sérum Réhydratation Orale (4 sachets)',
        totalAmountXaf: 5800,
        coverageRatePercent: allInsurers[4]?.coverageRatePercent ?? 70,
        coveredAmountXaf: 4060,
        patientCopayXaf: 1740,
        status: 'preview',
        insurerNote: 'Ordonnance pédiatrique d’urgence transmise en aperçu CAMU.',
      },
    ]);
  }

  // 4. Seed 6-Month National Epidemiology & Disease Surveillance Stats (Jul - Dec 2026)
  const existingStats = await db.select({ value: count() }).from(diseaseMonthlyStats);
  if ((existingStats[0]?.value ?? 0) === 0) {
    const months = [
      { key: '2026-07', label: 'Juillet 2026', rainFactor: 0.72 },
      { key: '2026-08', label: 'Août 2026', rainFactor: 0.78 },
      { key: '2026-09', label: 'Septembre 2026', rainFactor: 0.92 },
      { key: '2026-10', label: 'Octobre 2026', rainFactor: 1.15 },
      { key: '2026-11', label: 'Novembre 2026', rainFactor: 1.28 },
      { key: '2026-12', label: 'Décembre 2026', rainFactor: 1.35 },
    ];

    const cities = [
      { name: 'Brazzaville', popWeight: 1.0 },
      { name: 'Pointe-Noire', popWeight: 0.82 },
      { name: 'Dolisie', popWeight: 0.34 },
      { name: 'Nkayi', popWeight: 0.24 },
      { name: 'Ouesso', popWeight: 0.22 },
    ];

    const diseases = [
      {
        diseaseName: 'Paludisme simple & grave',
        category: 'Paludisme',
        baseCases: 420,
        avgCost: 7800,
        seasonal: true,
        tip: 'Renforcer les stocks de Coartem 80/480 mg, Artésunate injectable et TDR paludisme avant le pic des pluies.',
      },
      {
        diseaseName: 'Infections respiratoires & Asthme',
        category: 'Infections respiratoires & Asthme',
        baseCases: 235,
        avgCost: 11200,
        seasonal: true,
        tip: 'Surveiller la disponibilité des bronchodilatateurs (Ventoline) et macrolides durant l’humidité nocturne.',
      },
      {
        diseaseName: 'Hypertension artérielle & Suivi cardiaque',
        category: 'Hypertension & Cardiologie',
        baseCases: 195,
        avgCost: 14500,
        seasonal: false,
        tip: 'Pathologie chronique prioritaire pour les mutuelles : anticiper les renouvellements mensuels d’Amlor.',
      },
      {
        diseaseName: 'Affections pédiatriques & Fièvres infantiles',
        category: 'Affections pédiatriques & Fièvres',
        baseCases: 180,
        avgCost: 6900,
        seasonal: true,
        tip: 'Garantir les antipyrétiques pédiatriques et SRO dans les pharmacies de garde nocturne.',
      },
      {
        diseaseName: 'Diabète & Suivi métabolique',
        category: 'Diabète & Endocrinologie',
        baseCases: 125,
        avgCost: 18500,
        seasonal: false,
        tip: 'Assurer la chaîne du froid pour l’insuline Lantus et la prise en charge CNSS / assureurs.',
      },
      {
        diseaseName: 'Gastro-entérite & Syndromes digestifs',
        category: 'Gastro-entérite & Diarrhées',
        baseCases: 150,
        avgCost: 6200,
        seasonal: true,
        tip: 'Assurer l’accès continu aux sachets SRO, Flagyl 500 mg et Spasfon.',
      },
    ];

    const statRows: Array<typeof diseaseMonthlyStats.$inferInsert> = [];
    for (let mIdx = 0; mIdx < months.length; mIdx++) {
      const m = months[mIdx];
      const prevM = months[Math.max(0, mIdx - 1)];
      for (const c of cities) {
        for (const d of diseases) {
          const factor = d.seasonal ? m.rainFactor : 0.96 + mIdx * 0.02;
          const prevFactor = d.seasonal ? prevM.rainFactor : 0.96 + Math.max(0, mIdx - 1) * 0.02;
          const casesCount = Math.round(d.baseCases * c.popWeight * factor);
          const prevCases = Math.round(d.baseCases * c.popWeight * prevFactor);
          const trendPercent =
            mIdx === 0 || prevCases === 0
              ? 4
              : Math.round(((casesCount - prevCases) / prevCases) * 100);
          const consultationsCount = Math.round(casesCount * 0.48);
          const prescriptionsCount = Math.round(casesCount * 0.84);
          const alertLevel =
            casesCount >= 320 || trendPercent >= 15
              ? 'Élevé'
              : casesCount >= 140
              ? 'Modéré'
              : 'Faible';

          statRows.push({
            monthKey: m.key,
            monthLabel: m.label,
            city: c.name,
            diseaseName: d.diseaseName,
            category: d.category,
            casesCount,
            consultationsCount,
            prescriptionsCount,
            avgTreatmentCostXaf: d.avgCost,
            trendPercent,
            alertLevel,
            preventionTip: d.tip,
          });
        }
      }
    }

    await db.insert(diseaseMonthlyStats).values(statRows);
  }
}

async function ensureMinistryAndHealthCorpsData(): Promise<void> {
  const existingControls = await db.select({ value: count() }).from(medicationControls);
  if ((existingControls[0]?.value ?? 0) === 0) {
    await db.insert(medicationControls).values([
      {
        medicationName: 'Coartem 80/480 mg',
        dci: 'Artéméther + Luméfantrine',
        batchNumber: 'LOT-CG-2026-841',
        manufacturer: 'Novartis Pharma',
        distributor: 'CAMEPS Congo',
        therapeuticClass: 'Antipaludique',
        controlStatus: 'conforme',
        reason: 'Dosage et intégrité des comprimés conformes aux normes LNCMQ Brazzaville.',
        citiesAffected: 'Toutes les villes',
        pharmacyStockFrozen: false,
        inspectedBy: 'LNCMQ / Direction de la Pharmacie',
      },
      {
        medicationName: 'Artésunate Injectable 60 mg',
        dci: 'Artésunate IV/IM',
        batchNumber: 'LOT-CG-2026-412',
        manufacturer: 'Fosun Pharma',
        distributor: 'CAMEPS Congo',
        therapeuticClass: 'Antipaludique urgence',
        controlStatus: 'conforme',
        reason: 'Lot libéré après contrôle stérilité et solvant bicarbonaté.',
        citiesAffected: 'Brazzaville · Pointe-Noire · Dolisie · Ouesso',
        pharmacyStockFrozen: false,
        inspectedBy: 'LNCMQ / Direction de la Pharmacie',
      },
      {
        medicationName: 'Insuline Lantus SoloStar',
        dci: 'Insuline glargine 100 UI/ml',
        batchNumber: 'LOT-CG-2026-905',
        manufacturer: 'Sanofi',
        distributor: 'Laborex Congo',
        therapeuticClass: 'Endocrinologie',
        controlStatus: 'conforme',
        reason: 'Chaîne du froid contrôlée entre 2°C et 8°C à l’arrivée au port de Pointe-Noire.',
        citiesAffected: 'Brazzaville · Pointe-Noire',
        pharmacyStockFrozen: false,
        inspectedBy: 'Inspection Pharmaceutique Kouilou',
      },
      {
        medicationName: 'Augmentin 1 g Sachets',
        dci: 'Amoxicilline + Acide clavulanique',
        batchNumber: 'LOT-CG-2026-774',
        manufacturer: 'GSK',
        distributor: 'Ubipharm Congo',
        therapeuticClass: 'Antibiotique',
        controlStatus: 'sous_surveillance',
        reason: 'Vérification renforcée de l’étanchéité des sachets en zone côtière humide.',
        citiesAffected: 'Pointe-Noire · Dolisie',
        pharmacyStockFrozen: false,
        inspectedBy: 'LNCMQ / Direction Générale de la Pharmacie',
      },
      {
        medicationName: 'Efferalgan Pédiatrique',
        dci: 'Paracétamol 30 mg/ml',
        batchNumber: 'LOT-CG-2026-318',
        manufacturer: 'UPSA',
        distributor: 'Laborex Congo',
        therapeuticClass: 'Antipyrétique pédiatrique',
        controlStatus: 'conforme',
        reason: 'Pipette doseuse conforme et notice vérifiée.',
        citiesAffected: 'Toutes les villes',
        pharmacyStockFrozen: false,
        inspectedBy: 'LNCMQ Brazzaville',
      },
      {
        medicationName: 'Sirop Antitussif Enfant Lot-X24',
        dci: 'Oxomémazine (lot retiré)',
        batchNumber: 'LOT-X24-RET',
        manufacturer: 'Fabricant non homologué',
        distributor: 'Circuit hors CAMEPS',
        therapeuticClass: 'Pneumologie',
        controlStatus: 'rappel_lot',
        reason: 'Rappel immédiat de lot : défaut de bouchon sécurité et variation de concentration.',
        citiesAffected: 'Brazzaville · Nkayi',
        pharmacyStockFrozen: true,
        inspectedBy: 'Direction de la Pharmacie et du Médicament (DPM)',
      },
      {
        medicationName: 'Comprimés Antalgiques 500 mg sans vignette',
        dci: 'Substance non garantie',
        batchNumber: 'LOT-ILLICIT-09',
        manufacturer: 'Origine inconnue (marché parallèle)',
        distributor: 'Hors réseau officinal agréé',
        therapeuticClass: 'Alerte Contrefaçon',
        controlStatus: 'faux_suspect',
        reason: 'Médicament de rue suspecté falsifié. Achetez exclusivement en pharmacie agréée PharmaGarde.',
        citiesAffected: 'Brazzaville · Pointe-Noire · Dolisie',
        pharmacyStockFrozen: true,
        inspectedBy: 'Brigade Mixte Ministère de la Santé',
      },
    ]);
  }

  const existingEpidemics = await db.select({ value: count() }).from(epidemicAlerts);
  if ((existingEpidemics[0]?.value ?? 0) === 0) {
    await db.insert(epidemicAlerts).values([
      {
        diseaseName: 'Paludisme saisonnier (pic des pluies)',
        category: 'Paludisme',
        city: 'Brazzaville',
        department: 'Brazzaville',
        alertLevel: 'Alerte Épidémique',
        reportedCases: 567,
        activeCases: 148,
        hospitalizedCases: 24,
        preventiveMeasures:
          'Utilisation de moustiquaires imprégnées, assainissement des eaux stagnantes et test TDR gratuit en CSI avant traitement.',
        recommendedStockAlert: 'Coartem 80/480 mg · Artésunate IV 60 mg · Kits TDR Paludisme',
        coordinatorName: 'Dr. Gaspard Moukassa · DGLM',
        status: 'active',
      },
      {
        diseaseName: 'Syndromes respiratoires aigus & Asthme',
        category: 'Infections respiratoires & Asthme',
        city: 'Pointe-Noire',
        department: 'Pointe-Noire / Kouilou',
        alertLevel: 'Vigilance',
        reportedCases: 248,
        activeCases: 64,
        hospitalizedCases: 9,
        preventiveMeasures:
          'Consultation précoce en cas de fièvre + gêne respiratoire, protection nocturne des nourrissons.',
        recommendedStockAlert: 'Ventoline 100 µg · Azithromycine 250 mg · Sérum physiologique',
        coordinatorName: 'Direction Départementale Santé Kouilou',
        status: 'active',
      },
      {
        diseaseName: 'Gastro-entérites aiguës & Risque hydrique',
        category: 'Gastro-entérite & Diarrhées',
        city: 'Dolisie',
        department: 'Niari',
        alertLevel: 'Vigilance',
        reportedCases: 82,
        activeCases: 21,
        hospitalizedCases: 5,
        preventiveMeasures:
          'Eau bouillie ou traitée par chlore, lavage des mains au savon et réhydratation immédiate par SRO.',
        recommendedStockAlert: 'Sérum Réhydratation Orale (SRO) · Zinc pédiatrique · Flagyl 500 mg',
        coordinatorName: 'Coordination Sanitaire Niari',
        status: 'active',
      },
      {
        diseaseName: 'Surveillance fièvres virales & arboviroses',
        category: 'Affections pédiatriques & Fièvres',
        city: 'Ouesso',
        department: 'Sangha',
        alertLevel: 'Veille',
        reportedCases: 46,
        activeCases: 11,
        hospitalizedCases: 2,
        preventiveMeasures:
          'Isolement des cas suspects fébriles avec éruption et prélèvement envoyé au LNSP Brazzaville.',
        recommendedStockAlert: 'Paracétamol injectable · Kits prélèvement LNSP · Solutés',
        coordinatorName: 'District Sanitaire Sangha',
        status: 'contained',
      },
      {
        diseaseName: 'Vaccination de rattrapage Rougeole & Fièvre Jaune',
        category: 'Prévention Vaccinale',
        city: 'Nkayi',
        department: 'Bouenza',
        alertLevel: 'Veille',
        reportedCases: 19,
        activeCases: 4,
        hospitalizedCases: 0,
        preventiveMeasures:
          'Campagne de vaccination gratuite dans les CSI et hôpitaux de base pour enfants de 9 à 59 mois.',
        recommendedStockAlert: 'Vaccins PEV chaîne de froid · Vitamine A',
        coordinatorName: 'PEV / Ministère de la Santé',
        status: 'active',
      },
    ]);
  }

  const existingPv = await db.select({ value: count() }).from(pharmacovigilanceReports);
  if ((existingPv[0]?.value ?? 0) === 0) {
    await db.insert(pharmacovigilanceReports).values([
      {
        ticketCode: 'PV-CG-202601',
        reporterType: 'Pharmacien',
        reporterName: 'Pharmacie Saint-Michel',
        reporterPhoneMasked: '+242 06 *** ** 12',
        city: 'Brazzaville',
        pharmacyOrSource: 'Contrôle comptoir Poto-Poto',
        medicationName: 'Sirop Antitussif Enfant Lot-X24',
        batchNumber: 'LOT-X24-RET',
        severity: 'Grave / Lot suspect',
        description: 'Bouchon sécurité défectueux constaté sur 2 flacons avant mise en rayon.',
        status: 'confirmed_recall',
        ministryActionNote: 'Lot mis en quarantaine et rappel national publié par la DPM.',
        reviewedBy: 'Direction de la Pharmacie (DPM)',
      },
      {
        ticketCode: 'PV-CG-202602',
        reporterType: 'Médecin',
        reporterName: 'Dr. Armel Ngakosso',
        reporterPhoneMasked: '+242 06 *** ** 18',
        city: 'Brazzaville',
        pharmacyOrSource: 'Téléconsultation CHU',
        medicationName: 'Augmentin 1 g',
        batchNumber: 'LOT-CG-2026-774',
        severity: 'Modéré',
        description: 'Légère éruption cutanée post-prise notifiée pour suivi de tolérance.',
        status: 'under_review',
        ministryActionNote: 'Dossier en cours d’analyse au centre national de pharmacovigilance.',
        reviewedBy: 'Centre National Pharmacovigilance',
      },
      {
        ticketCode: 'PV-CG-202603',
        reporterType: 'Citoyen',
        reporterName: 'B. Moungali',
        reporterPhoneMasked: '+242 05 *** ** 41',
        city: 'Pointe-Noire',
        pharmacyOrSource: 'Signalement vendeur ambulant non agréé',
        medicationName: 'Comprimés Antalgiques sans vignette',
        batchNumber: 'LOT-ILLICIT-09',
        severity: 'Grave / Lot suspect',
        description: 'Boîte sans notice ni date de péremption lisible proposée hors pharmacie.',
        status: 'confirmed_recall',
        ministryActionNote: 'Saisine de l’inspection départementale Kouilou et alerte citoyenne publiée.',
        reviewedBy: 'Inspection Sanitaire Kouilou',
      },
    ]);
  }

  const existingCorps = await db.select({ value: count() }).from(healthCorpsMembers);
  if ((existingCorps[0]?.value ?? 0) === 0) {
    await db.insert(healthCorpsMembers).values([
      {
        branchName: 'Biologistes & Laboratoires',
        category: 'Laboratoire national de référence',
        titleOrRole: 'Laboratoire National de Santé Publique (LNSP)',
        facilityName: 'LNSP · Plateau des 15 Ans',
        city: 'Brazzaville',
        district: 'Moungali',
        phone: '+242 06 622 14 90',
        available24h: true,
        servicesOffered: 'Bilan paludisme/TDR, sérologies, bactériologie, surveillance épidémique',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Biologistes & Laboratoires',
        category: 'Biologie médicale & Imagerie',
        titleOrRole: 'Laboratoire Biologique du Littoral',
        facilityName: 'Centre Médical Lumumba',
        city: 'Pointe-Noire',
        district: 'Lumumba',
        phone: '+242 05 540 88 21',
        available24h: false,
        servicesOffered: 'NFS, glycémie, HbA1c, bilan rénal/hépatique, frottis & goutte épaisse',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Infirmiers & Sages-Femmes',
        category: 'Maternité & PMI 24h/24',
        titleOrRole: 'Maternité Blanche Gomes & Équipe Sages-Femmes',
        facilityName: 'Hôpital Mère-Enfant Blanche Gomes',
        city: 'Brazzaville',
        district: 'Centre-Ville',
        phone: '+242 06 655 31 04',
        available24h: true,
        servicesOffered: 'Suivi prénatal, accouchements sécurisés, néonatologie, vaccination PEV',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Infirmiers & Sages-Femmes',
        category: 'Soins infirmiers à domicile',
        titleOrRole: 'Réseau Infirmiers Diplômés d’État — Tié-Tié',
        facilityName: 'CSI Tié-Tié / Équipe Mobile',
        city: 'Pointe-Noire',
        district: 'Tié-Tié',
        phone: '+242 06 811 45 70',
        available24h: true,
        servicesOffered: 'Pansements post-opératoires, injections prescrites, perfusions, suivi tensionnel',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Banques de Sang (CNTS) & Secours',
        category: 'Transfusion sanguine',
        titleOrRole: 'Centre National de Transfusion Sanguine (CNTS)',
        facilityName: 'CNTS Siège Brazzaville',
        city: 'Brazzaville',
        district: 'Centre-Ville',
        phone: '+242 06 668 90 15',
        available24h: true,
        servicesOffered: 'Collecte de sang, qualification biologique, poches d’urgence obstétricale & chirurgicale',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Banques de Sang (CNTS) & Secours',
        category: 'Secours & Évacuation',
        titleOrRole: 'SAMU & Protection Civile · Unité Niari',
        facilityName: 'Antenne Secours Hôpital Dolisie',
        city: 'Dolisie',
        district: 'Centre-Ville',
        phone: '118',
        available24h: true,
        servicesOffered: 'Régulation médicale d’urgence, transport médicalisé inter-urbain',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Dentistes & Ophtalmologie',
        category: 'Chirurgie Dentaire',
        titleOrRole: 'Clinique Dentaire & Maxillo-Faciale de Poto-Poto',
        facilityName: 'Polyclinique de Poto-Poto',
        city: 'Brazzaville',
        district: 'Poto-Poto',
        phone: '+242 05 630 19 44',
        available24h: false,
        servicesOffered: 'Urgences dentaires, extractions, soins carieux et prothèses',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Dentistes & Ophtalmologie',
        category: 'Ophtalmologie',
        titleOrRole: 'Service d’Ophtalmologie Hôpital Adolphe Sicé',
        facilityName: 'Hôpital Général Adolphe Sicé',
        city: 'Pointe-Noire',
        district: 'Centre-Ville',
        phone: '+242 05 584 22 10',
        available24h: false,
        servicesOffered: 'Fond d’œil, glaucome, conjonctivites, dépistage rétinopathie diabétique',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Kinésithérapie & Nutrition',
        category: 'Rééducation & Kinésithérapie',
        titleOrRole: 'Centre de Rééducation Fonctionnelle de Bacongo',
        facilityName: 'Hôpital de Base de Makélékélé',
        city: 'Brazzaville',
        district: 'Makélékélé',
        phone: '+242 06 590 77 32',
        available24h: false,
        servicesOffered: 'Rééducation post-AVC, traumatologie, kinésithérapie respiratoire pédiatrique',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Kinésithérapie & Nutrition',
        category: 'Nutrition & Santé Mentale',
        titleOrRole: 'Unité Nutritionnelle & Soutien Psychologique',
        facilityName: 'Centre Hospitalier de Nkayi',
        city: 'Nkayi',
        district: 'Centre-Ville',
        phone: '+242 06 472 18 93',
        available24h: false,
        servicesOffered: 'Prise en charge malnutrition infantile, éducation thérapeutique diabète/HTA',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Inspecteurs & Santé Communautaire',
        category: 'Inspection Pharmaceutique & Hygiène',
        titleOrRole: 'Inspection Générale de la Santé & DPM',
        facilityName: 'Ministère de la Santé et de la Population',
        city: 'Brazzaville',
        district: 'Centre-Ville',
        phone: '+242 06 600 18 00',
        available24h: false,
        servicesOffered: 'Contrôle qualité des officines, lutte contre les faux médicaments, agréments sanitaires',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Inspecteurs & Santé Communautaire',
        category: 'Agents de Santé Communautaire',
        titleOrRole: 'Relais Communautaires & Prévention Sangha',
        facilityName: 'District Sanitaire d’Ouesso',
        city: 'Ouesso',
        district: 'Centre-Ville',
        phone: '+242 06 498 55 80',
        available24h: true,
        servicesOffered: 'Sensibilisation paludisme, eau potable, orientation femmes enceintes et vaccination',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Médecins & Urgentistes',
        category: 'Médecine & Drépanocytose',
        titleOrRole: 'Centre National de Référence de la Drépanocytose',
        facilityName: 'CNRD · CHU Brazzaville',
        city: 'Brazzaville',
        district: 'Poto-Poto',
        phone: '+242 06 668 44 50',
        available24h: true,
        servicesOffered: 'Prise en charge crises vaso-occlusives, suivi pédiatrique et adulte 24h/24',
        isVerifiedByMinistry: true,
      },
      {
        branchName: 'Pharmaciens & Officines',
        category: 'Approvisionnement Public',
        titleOrRole: 'Centrale d’Achat CAMEPS Congo',
        facilityName: 'CAMEPS · Siège National',
        city: 'Brazzaville',
        district: 'Mpila',
        phone: '+242 06 620 41 00',
        available24h: false,
        servicesOffered: 'Distribution médicaments essentiels génériques certifiés et kits d’urgence hospitaliers',
        isVerifiedByMinistry: true,
      },
    ]);
  }
}
