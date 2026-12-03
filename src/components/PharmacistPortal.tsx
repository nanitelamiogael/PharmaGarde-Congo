import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileText,
  MapPin,
  Package,
  Phone,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch, clearApiCache, formatXaf } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  CustomerRequest,
  DiseaseMonthlyStat,
  DutyShift,
  PaymentRecord,
  Pharmacy,
  PharmacyCustomer,
  Prescription,
  PrescriptionScanLookupResult,
  ProcurementOrder,
} from '../types';

interface DashboardData {
  pharmacy: Pharmacy;
  allMedications: Array<{
    id: number;
    name: string;
    genericName: string;
    category: string;
    dosage: string;
    requiresPrescription: boolean;
  }>;
  inventory: Array<{
    id: number;
    medicationId: number;
    quantity: number;
    priceXaf: number;
    status: string;
    updatedAt: string;
    medicationName: string;
    genericName: string;
    category: string;
    dosage: string;
    form?: string;
    manufacturer?: string;
  }>;
  shifts: DutyShift[];
  requests: CustomerRequest[];
  prescriptions: Prescription[];
  payments: PaymentRecord[];
  customers: PharmacyCustomer[];
  procurements: ProcurementOrder[];
  cityDiseaseStats?: DiseaseMonthlyStat[];
  recentScannableCodes?: Array<{
    rxCode: string;
    pathologyCategory: string;
    status: string;
    insurerName: string;
  }>;
  stats: {
    totalSkus: number;
    availableSkus: number;
    lowStockSkus: number;
    outOfStockSkus: number;
    pendingRequests: number;
    confirmedRequests: number;
    pendingPrescriptions: number;
    approvedShifts: number;
    pendingPaymentsCount: number;
    capturedRevenueXaf: number;
    escrowRevenueXaf: number;
    totalCustomers: number;
    activeProcurements: number;
    availabilityRate: number;
  };
  analytics: {
    stockByCategory: Array<{ category: string; units: number; valueXaf: number }>;
    paymentsByProvider: Array<{ provider: string; count: number; totalXaf: number }>;
  };
}

type PharmacistTab =
  | 'payments'
  | 'inventory'
  | 'analytics'
  | 'customers'
  | 'procurements'
  | 'prescriptions'
  | 'shifts';

export function PharmacistPortal() {
  const { appUser, firebaseUser, signInWithGoogle, refreshProfile } = useAuth();
  const [allPharmacies, setAllPharmacies] = useState<Pharmacy[]>([]);
  const [selectedPharmacyId, setSelectedPharmacyId] = useState<number>(1);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PharmacistTab>('payments');

  // Stock filters & edits buffer
  const [stockSearch, setStockSearch] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'alerts' | 'available'>('all');
  const [stockDrafts, setStockDrafts] = useState<
    Record<number, { quantity: number; priceXaf: number }>
  >({});
  const [savingMedId, setSavingMedId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add new medication state
  const [newMedName, setNewMedName] = useState('');
  const [newMedGeneric, setNewMedGeneric] = useState('');
  const [newMedCategory, setNewMedCategory] = useState('Antipaludéen');
  const [newMedDosage, setNewMedDosage] = useState('Boîte de 10 comprimés');
  const [newMedQty, setNewMedQty] = useState(15);
  const [newMedPrice, setNewMedPrice] = useState(3500);

  // Payment control notes
  const [paymentNoteDrafts, setPaymentNoteDrafts] = useState<Record<number, string>>({});
  const [controllingPaymentId, setControllingPaymentId] = useState<number | null>(null);

  // CRM Customers
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerNoteDrafts, setCustomerNoteDrafts] = useState<Record<number, string>>({});
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustDistrict, setNewCustDistrict] = useState('');
  const [newCustNotes, setNewCustNotes] = useState('');

  // Procurements
  const [procMedId, setProcMedId] = useState<string>('');
  const [procMedName, setProcMedName] = useState('');
  const [procSupplier, setProcSupplier] = useState('CAMEPS Congo');
  const [procQty, setProcQty] = useState(30);
  const [procUnitCost, setProcUnitCost] = useState(1800);
  const [procDate, setProcDate] = useState('2026-12-10');
  const [procPriority, setProcPriority] = useState('Réapprovisionnement');
  const [procNotes, setProcNotes] = useState('');

  // Declare duty shift state
  const [shiftStart, setShiftStart] = useState('2026-12-08');
  const [shiftEnd, setShiftEnd] = useState('2026-12-09');
  const [shiftType, setShiftType] = useState('Garde de Nuit (20h - 07h)');
  const [shiftNotes, setShiftNotes] = useState('');

  // Reply buffer for requests & prescriptions
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [rxNotesDrafts, setRxNotesDrafts] = useState<Record<number, string>>({});
  const [rxTotalDrafts, setRxTotalDrafts] = useState<Record<number, number>>({});

  // Pharmacy duty & GPS profile state
  const [pharmOnDuty, setPharmOnDuty] = useState(false);
  const [pharmHours, setPharmHours] = useState('07h30 - 20h00');
  const [pharmPhone, setPharmPhone] = useState('');
  const [pharmAddress, setPharmAddress] = useState('');
  const [pharmLat, setPharmLat] = useState<number>(-4.2634);
  const [pharmLng, setPharmLng] = useState<number>(15.2832);
  const [savingPharmacy, setSavingPharmacy] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);

  // Onboarding pharmacy select for citizen switching to pharmacist
  const [onboardingPharmacyId, setOnboardingPharmacyId] = useState<number>(1);
  const [onboardingPhone, setOnboardingPhone] = useState('');

  // Online Prescription Scanner state
  const [scanCodeInput, setScanCodeInput] = useState('');
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<PrescriptionScanLookupResult | null>(null);
  const [scanImagePreviewUrl, setScanImagePreviewUrl] = useState<string | null>(null);
  const [cameraScanNotice, setCameraScanNotice] = useState<string | null>(null);
  const [importingScan, setImportingScan] = useState(false);

  useEffect(() => {
    apiFetch<Pharmacy[]>('/api/pharmacies')
      .then((list) => {
        setAllPharmacies(list);
        if (appUser?.pharmacyId) {
          setSelectedPharmacyId(appUser.pharmacyId);
          setOnboardingPharmacyId(appUser.pharmacyId);
        } else if (list[0]) {
          setSelectedPharmacyId(list[0].id);
          setOnboardingPharmacyId(list[0].id);
        }
      })
      .catch(() => {});
  }, [appUser?.pharmacyId]);

  const loadDashboard = useCallback(async () => {
    if (!appUser || (appUser.role !== 'pharmacist' && appUser.role !== 'admin')) return;
    setLoading(true);
    setError(null);
    try {
      const targetId = appUser.role === 'admin' ? selectedPharmacyId : appUser.pharmacyId;
      const url = targetId
        ? `/api/pharmacist/dashboard?pharmacyId=${targetId}`
        : '/api/pharmacist/dashboard';
      const res = await apiFetch<DashboardData>(url);
      setData(res);

      const drafts: Record<number, { quantity: number; priceXaf: number }> = {};
      for (const row of res.inventory) {
        drafts[row.medicationId] = { quantity: row.quantity, priceXaf: row.priceXaf };
      }
      setStockDrafts(drafts);

      const totals: Record<number, number> = {};
      for (const rx of res.prescriptions) {
        totals[rx.id] = rx.estimatedTotalXaf || 0;
      }
      setRxTotalDrafts(totals);

      const custNotes: Record<number, string> = {};
      for (const c of res.customers) {
        custNotes[c.id] = c.clinicalNotes || '';
      }
      setCustomerNoteDrafts(custNotes);

      setPharmOnDuty(Boolean(res.pharmacy.isOnDuty));
      setPharmHours(res.pharmacy.dutyHours || '07h30 - 20h00');
      setPharmPhone(res.pharmacy.phone || '');
      setPharmAddress(res.pharmacy.address || '');
      setPharmLat(Number(res.pharmacy.latitude) || -4.2634);
      setPharmLng(Number(res.pharmacy.longitude) || 15.2832);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger l’espace pharmacien.');
    } finally {
      setLoading(false);
    }
  }, [appUser, selectedPharmacyId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const filteredInventory = useMemo(() => {
    if (!data) return [];
    const q = stockSearch.trim().toLowerCase();
    return data.inventory.filter((row) => {
      if (stockStatusFilter === 'alerts' && row.status === 'available') return false;
      if (stockStatusFilter === 'available' && row.status !== 'available') return false;
      if (!q) return true;
      return (
        row.medicationName.toLowerCase().includes(q) ||
        row.genericName.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q)
      );
    });
  }, [data, stockSearch, stockStatusFilter]);

  const lowStockAlerts = useMemo(() => {
    if (!data) return [];
    return data.inventory.filter((r) => r.quantity <= 6);
  }, [data]);

  const filteredCustomers = useMemo(() => {
    if (!data) return [];
    const q = customerSearch.trim().toLowerCase();
    if (!q) return data.customers;
    return data.customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.district.toLowerCase().includes(q) ||
        c.clinicalNotes.toLowerCase().includes(q)
    );
  }, [data, customerSearch]);

  const handleActivatePharmacist = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          role: 'pharmacist',
          pharmacyId: onboardingPharmacyId,
          phone: onboardingPhone || appUser?.phone || '',
        }),
      });
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation impossible.');
    }
  };

  const handleControlPayment = async (paymentId: number, decision: 'capture' | 'refund') => {
    if (!data) return;
    setControllingPaymentId(paymentId);
    setFeedback(null);
    setError(null);
    try {
      await apiFetch(`/api/pharmacist/payments/${paymentId}/control`, {
        method: 'POST',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          decision,
          controlNote: paymentNoteDrafts[paymentId] || '',
        }),
      });
      setFeedback(
        decision === 'capture'
          ? 'Achat contrôlé, montant encaissé et stock officinal mis à jour.'
          : 'Achat refusé — remboursement Mobile Money déclenché et client notifié.'
      );
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du contrôle du paiement.');
    } finally {
      setControllingPaymentId(null);
    }
  };

  const handleSaveStock = async (
    medicationId: number,
    overrideQty?: number,
    overridePrice?: number
  ) => {
    if (!data) return;
    const draft = stockDrafts[medicationId];
    const quantity = overrideQty ?? draft?.quantity ?? 0;
    const priceXaf = overridePrice ?? draft?.priceXaf ?? 0;
    setSavingMedId(medicationId);
    setFeedback(null);
    try {
      await apiFetch('/api/pharmacist/inventory', {
        method: 'PUT',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          medicationId,
          quantity: Math.max(0, quantity),
          priceXaf: Math.max(0, priceXaf),
        }),
      });
      setFeedback('Stock et tarif actualisés dans PostgreSQL.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    } finally {
      setSavingMedId(null);
    }
  };

  const handleDeleteInventory = async (inventoryId: number) => {
    if (!data) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/pharmacist/inventory/${inventoryId}?pharmacyId=${data.pharmacy.id}`, {
        method: 'DELETE',
      });
      setFeedback('Produit retiré de votre stock.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const handleAddMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    try {
      await apiFetch('/api/pharmacist/medications', {
        method: 'POST',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          name: newMedName,
          genericName: newMedGeneric,
          category: newMedCategory,
          dosage: newMedDosage,
          quantity: newMedQty,
          priceXaf: newMedPrice,
        }),
      });
      setNewMedName('');
      setNewMedGeneric('');
      setFeedback('Nouveau médicament ajouté au catalogue et au stock.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’ajout.');
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    try {
      await apiFetch('/api/pharmacist/customers', {
        method: 'POST',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          fullName: newCustName,
          phone: newCustPhone,
          district: newCustDistrict,
          clinicalNotes: newCustNotes,
        }),
      });
      setNewCustName('');
      setNewCustPhone('');
      setNewCustDistrict('');
      setNewCustNotes('');
      setFeedback('Fiche client enregistrée dans le fichier officinal.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’ajout client.');
    }
  };

  const handleSaveCustomerNote = async (customerId: number) => {
    if (!data) return;
    try {
      await apiFetch(`/api/pharmacist/customers/${customerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          clinicalNotes: customerNoteDrafts[customerId] ?? '',
        }),
      });
      setFeedback('Notes cliniques du patient actualisées.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de sauvegarder la fiche.');
    }
  };

  const handleCreateProcurement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    try {
      await apiFetch('/api/pharmacist/procurements', {
        method: 'POST',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          medicationId: procMedId ? Number(procMedId) : null,
          medicationName: procMedName,
          supplierName: procSupplier,
          quantityOrdered: procQty,
          unitCostXaf: procUnitCost,
          expectedDate: procDate,
          priority: procPriority,
          notes: procNotes,
        }),
      });
      setProcMedId('');
      setProcMedName('');
      setProcNotes('');
      setFeedback('Commande d’approvisionnement planifiée auprès du grossiste.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la planification.');
    }
  };

  const handleReceiveProcurement = async (orderId: number) => {
    if (!data) return;
    try {
      await apiFetch(`/api/pharmacist/procurements/${orderId}/receive`, {
        method: 'PATCH',
        body: JSON.stringify({ pharmacyId: data.pharmacy.id }),
      });
      setFeedback('Lot réceptionné : stock officinal automatiquement réapprovisionné.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Réception impossible.');
    }
  };

  const handleSavePharmacyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSavingPharmacy(true);
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/api/pharmacist/pharmacy', {
        method: 'PATCH',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          isOnDuty: pharmOnDuty,
          dutyHours: pharmHours,
          phone: pharmPhone,
          address: pharmAddress,
          latitude: Number(pharmLat),
          longitude: Number(pharmLng),
        }),
      });
      clearApiCache();
      setFeedback('Fiche officinale, statut de garde et position GPS enregistrés.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour de l’officine.');
    } finally {
      setSavingPharmacy(false);
    }
  };

  const handleDetectPharmacyGps = () => {
    if (!navigator.geolocation) {
      setError('Géolocalisation non disponible sur cet appareil.');
      return;
    }
    setLocatingGps(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPharmLat(Number(pos.coords.latitude.toFixed(5)));
        setPharmLng(Number(pos.coords.longitude.toFixed(5)));
        setFeedback('Position GPS relevée. Cliquez sur « Enregistrer » pour valider.');
        setLocatingGps(false);
      },
      () => {
        setError('Impossible de relever votre position GPS actuelle.');
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleDeclareShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    try {
      await apiFetch('/api/pharmacist/shifts', {
        method: 'POST',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          startDate: shiftStart,
          endDate: shiftEnd,
          shiftType,
          notes: shiftNotes,
        }),
      });
      setShiftNotes('');
      setFeedback('Déclaration de tour de garde transmise pour validation administrative.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la déclaration.');
    }
  };

  const handleRespondRequest = async (
    requestId: number,
    status: 'confirmed' | 'unavailable' | 'completed'
  ) => {
    if (!data) return;
    try {
      await apiFetch(`/api/pharmacist/requests/${requestId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          status,
          pharmacyReply:
            replyDrafts[requestId] ||
            (status === 'confirmed'
              ? 'Produit disponible et réservé à votre nom (stock mis à jour).'
              : status === 'unavailable'
              ? 'Produit actuellement en rupture, veuillez consulter une autre officine de garde.'
              : 'Retrait effectué au comptoir.'),
        }),
      });
      setFeedback(
        status === 'confirmed'
          ? 'Réservation confirmée et stock officinal décrémenté automatiquement.'
          : 'Réponse envoyée au client.'
      );
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la réponse.');
    }
  };

  const handleRespondPrescription = async (
    prescriptionId: number,
    status: 'preparing' | 'ready' | 'completed' | 'rejected'
  ) => {
    if (!data) return;
    try {
      await apiFetch(`/api/pharmacist/prescriptions/${prescriptionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          pharmacyId: data.pharmacy.id,
          status,
          estimatedTotalXaf: rxTotalDrafts[prescriptionId] ?? 0,
          pharmacyNotes:
            rxNotesDrafts[prescriptionId] ||
            (status === 'ready'
              ? 'Ordonnance prête au guichet de garde.'
              : status === 'preparing'
              ? 'Vérification et préparation en cours.'
              : 'Ordonnance délivrée.'),
        }),
      });
      setFeedback('Statut de l’ordonnance actualisé et patient notifié.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  };

  const handleLookupScanCode = async (overrideCode?: string) => {
    if (!data) return;
    const codeToCheck = (overrideCode ?? scanCodeInput).trim();
    if (!codeToCheck) {
      setScanError('Saisissez un code ordonnance (ex : RX-CG-...) ou chargez un QR code.');
      return;
    }
    if (overrideCode) {
      setScanCodeInput(overrideCode);
    }
    setScanLoading(true);
    setScanError(null);
    setCameraScanNotice(null);
    try {
      const res = await apiFetch<PrescriptionScanLookupResult>(
        `/api/pharmacist/prescriptions/lookup?code=${encodeURIComponent(
          codeToCheck
        )}&pharmacyId=${data.pharmacy.id}`
      );
      setScanResult(res);
    } catch (err) {
      setScanResult(null);
      setScanError(err instanceof Error ? err.message : 'Code ordonnance introuvable.');
    } finally {
      setScanLoading(false);
    }
  };

  const handleScanImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    setCameraScanNotice(null);

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      setScanImagePreviewUrl(dataUrl);

      // Attempt native BarcodeDetector QR/barcode decoding if supported by browser
      try {
        const win = window as unknown as {
          BarcodeDetector?: new (opts?: { formats?: string[] }) => {
            detect: (img: ImageBitmap) => Promise<Array<{ rawValue?: string }>>;
          };
        };
        if (win.BarcodeDetector) {
          const detector = new win.BarcodeDetector({
            formats: ['qr_code', 'code_128', 'ean_13'],
          });
          const bitmap = await createImageBitmap(file);
          const barcodes = await detector.detect(bitmap);
          const foundVal = barcodes.find((b) => b.rawValue)?.rawValue?.trim();
          if (foundVal) {
            setCameraScanNotice(`QR/Code détecté automatiquement : ${foundVal}`);
            await handleLookupScanCode(foundVal);
            return;
          }
        }
      } catch {
        // Fallback to manual RX-CG code entry below
      }
      setCameraScanNotice(
        'Image chargée. Si aucun QR code n’est détecté automatiquement, saisissez le code RX-CG indiqué sur l’ordonnance ci-dessus.'
      );
    };
    reader.readAsDataURL(file);
  };

  const handleValidateAndImportScan = async () => {
    if (!data || !scanResult) return;
    setImportingScan(true);
    setScanError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        lookup: PrescriptionScanLookupResult;
        importedPrescription: Prescription | null;
      }>('/api/pharmacist/prescriptions/scan', {
        method: 'POST',
        body: JSON.stringify({
          code: scanResult.rxCode,
          pharmacyId: data.pharmacy.id,
          importToQueue: true,
        }),
      });
      setScanResult(res.lookup);
      setFeedback(
        `Ordonnance ${res.lookup.rxCode} scannée, vérifiée et ajoutée à votre file de préparation.`
      );
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Erreur lors de la validation du scan.');
    } finally {
      setImportingScan(false);
    }
  };

  if (!firebaseUser) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 bg-white border border-slate-200 rounded-xl overflow-hidden items-stretch">
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center space-y-5">
          <p className="text-xs font-medium text-emerald-700">Portail Officinal · Pharmaciens du Congo</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Contrôlez vos achats Mobile Money, vos stocks, vos clients et vos approvisionnements.
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
            Connectez-vous avec votre compte professionnel pour contrôler les paiements MTN MoMo et
            Airtel Money, gérer votre fichier clients, planifier vos commandes grossistes et piloter
            vos statistiques en temps réel.
          </p>
          <div>
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              Se connecter avec Google
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 min-h-[260px] bg-slate-100">
          <img
            src="/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg"
            alt="Pharmacienne vérifiant les stocks en officine"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>
    );
  }

  if (appUser && appUser.role !== 'pharmacist' && appUser.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-5">
        <div>
          <p className="text-xs font-medium text-emerald-700">Rattachement Officinal</p>
          <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
            Activer votre espace pharmacien
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Sélectionnez l’officine que vous représentez pour gérer ses ventes, stocks, clients et
            approvisionnements.
          </p>
        </div>

        <form onSubmit={handleActivatePharmacist} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Pharmacie rattachée
            </label>
            <select
              value={onboardingPharmacyId}
              onChange={(e) => setOnboardingPharmacyId(Number(e.target.value))}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            >
              {allPharmacies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.city} — {p.district})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Téléphone de contact professionnel
            </label>
            <input
              type="tel"
              required
              value={onboardingPhone}
              onChange={(e) => setOnboardingPhone(e.target.value)}
              placeholder="+242 06 600 00 00"
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            Accéder au tableau de bord pharmacien
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">
            Espace Pharmacien Sécurisé · {data?.pharmacy.city ?? 'Congo'} ·{' '}
            {data?.pharmacy.district ?? ''}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            {data?.pharmacy.name ?? 'Tableau de bord officinal'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('prescriptions')}
            className="h-9 px-3.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            Scanner une ordonnance
          </button>
          {appUser?.role === 'admin' && allPharmacies.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-600 whitespace-nowrap">Officine supervisée :</label>
              <select
                value={selectedPharmacyId}
                onChange={(e) => setSelectedPharmacyId(Number(e.target.value))}
                className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                {allPharmacies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.city})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {/* Executive KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Paiements à contrôler</p>
            <p className="font-mono-tabular text-2xl font-semibold text-amber-700 mt-1">
              {data.stats.pendingPaymentsCount} achat(s)
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              {formatXaf(data.stats.escrowRevenueXaf)} sous séquestre
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Recettes validées</p>
            <p className="font-mono-tabular text-2xl font-semibold text-emerald-700 mt-1">
              {formatXaf(data.stats.capturedRevenueXaf)}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              {data.stats.totalCustomers} client(s) suivi(s)
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Disponibilité du stock</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {data.stats.availabilityRate}%
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              {data.stats.outOfStockSkus} rupture(s) · {data.stats.lowStockSkus} faible(s)
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Approvisionnements & Garde</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {data.stats.activeProcurements} lot(s)
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {data.pharmacy.isOnDuty ? 'Officine de garde active' : 'Service standard'}
            </p>
          </div>
        </div>
      )}

      {/* Segmented Portal Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full lg:w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'payments'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          Achats & Paiements ({data?.stats.pendingPaymentsCount ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'inventory'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          Stocks ({data?.stats.totalSkus ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'analytics'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Statistiques
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'customers'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Clients ({data?.stats.totalCustomers ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('procurements')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'procurements'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          Approvisionnements ({data?.stats.activeProcurements ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('prescriptions')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'prescriptions'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Ordonnances ({data?.stats.pendingPrescriptions ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('shifts')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'shifts'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          Gardes
        </button>
      </div>

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Chargement des données de votre officine...
        </div>
      ) : activeTab === 'payments' ? (
        <div className="space-y-6">
          {/* Mobile Money Purchase Control Queue */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Contrôle des achats & paiements Mobile Money
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Vérifiez la conformité du stock ou de l’ordonnance avant d’encaisser les fonds
                  pré-autorisés (MTN MoMo, Airtel Money) ou de rembourser le patient.
                </p>
              </div>
              <span className="font-mono-tabular text-xs text-slate-600">
                {data.payments.length} transaction(s)
              </span>
            </div>

            {data.payments.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                Aucun paiement en ligne enregistré pour cette officine.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.payments.map((pay) => {
                  const isPending =
                    pay.paymentStatus === 'authorized_escrow' ||
                    pay.paymentStatus === 'pending_counter';
                  return (
                    <div key={pay.id} className="p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div>
                          <p className="text-xs text-slate-500 font-mono-tabular">
                            Réf : <strong className="text-slate-900">{pay.transactionRef}</strong> ·{' '}
                            {pay.provider} · Compte {pay.payerPhoneMasked}
                          </p>
                          <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                            {pay.payerName} —{' '}
                            <span className="font-mono-tabular text-emerald-700">
                              {formatXaf(pay.amountXaf)}
                            </span>
                          </h3>
                          {pay.pharmacyControlNote && (
                            <p className="text-xs text-slate-600 mt-1">{pay.pharmacyControlNote}</p>
                          )}
                          {pay.controlledBy && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Contrôlé par {pay.controlledBy}
                            </p>
                          )}
                        </div>

                        <span
                          className={`text-xs font-semibold whitespace-nowrap ${
                            pay.paymentStatus === 'captured'
                              ? 'text-emerald-700'
                              : pay.paymentStatus === 'refunded'
                              ? 'text-red-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {pay.paymentStatus === 'captured'
                            ? 'Validé & Encaissé'
                            : pay.paymentStatus === 'refunded'
                            ? 'Refusé & Remboursé'
                            : pay.paymentStatus === 'pending_counter'
                            ? 'À encaisser au comptoir'
                            : 'Sous séquestre · À contrôler'}
                        </span>
                      </div>

                      {isPending && (
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            value={paymentNoteDrafts[pay.id] ?? ''}
                            onChange={(e) =>
                              setPaymentNoteDrafts((prev) => ({
                                ...prev,
                                [pay.id]: e.target.value,
                              }))
                            }
                            placeholder="Note de contrôle officinal (lot vérifié, ordonnance conforme...)"
                            className="flex-1 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={controllingPaymentId === pay.id}
                              onClick={() => handleControlPayment(pay.id, 'capture')}
                              className="h-9 px-3.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 whitespace-nowrap cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              Valider l’achat & Encaisser
                            </button>
                            <button
                              type="button"
                              disabled={controllingPaymentId === pay.id}
                              onClick={() => handleControlPayment(pay.id, 'refund')}
                              className="h-9 px-3 text-xs font-medium border border-slate-200 bg-white text-red-700 rounded-lg hover:bg-red-50 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              Refuser & Rembourser
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Direct Reservations & Requests */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Réservations & demandes liées aux produits
              </h2>
              <span className="font-mono-tabular text-xs text-slate-500">
                {data.requests.length} demande(s)
              </span>
            </div>

            {data.requests.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">Aucune demande client pour le moment.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.requests.map((req) => (
                  <div key={req.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          {req.citizenName} ·{' '}
                          <a
                            href={`tel:${req.citizenPhone.replace(/\s+/g, '')}`}
                            className="font-mono-tabular text-emerald-700 hover:underline inline-flex items-center gap-1"
                          >
                            <Phone className="w-3 h-3" />
                            {req.citizenPhone}
                          </a>
                          {req.deliveryMode ? ` · ${req.deliveryMode}` : ''}
                        </p>
                        <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                          {req.medicationName} — {req.quantityRequested} unité(s)
                          {req.totalXaf ? ` (${formatXaf(req.totalXaf)})` : ''}
                        </h3>
                        {req.note && <p className="text-xs text-slate-600 mt-1">{req.note}</p>}
                        {req.pharmacyReply && (
                          <p className="text-xs text-emerald-800 mt-1.5">
                            Réponse envoyée : {req.pharmacyReply}
                          </p>
                        )}
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          req.status === 'confirmed' || req.status === 'completed'
                            ? 'text-emerald-700'
                            : req.status === 'unavailable'
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {req.status === 'confirmed'
                          ? 'Réservé'
                          : req.status === 'completed'
                          ? 'Retiré'
                          : req.status === 'unavailable'
                          ? 'Indisponible'
                          : 'En attente'}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={replyDrafts[req.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Message au patient (ex : prêt au comptoir de garde)"
                        className="flex-1 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'confirmed')}
                          className="h-9 px-3 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                        >
                          Confirmer & décrémenter stock
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'unavailable')}
                          className="h-9 px-3 text-xs font-medium border border-slate-200 bg-white text-red-700 rounded-lg hover:bg-red-50 whitespace-nowrap cursor-pointer"
                        >
                          Rupture
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'completed')}
                          className="h-9 px-3 text-xs font-medium border border-slate-200 bg-white text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                        >
                          Clôturer
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'inventory' ? (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Gestion des stocks de produits ({filteredInventory.length}/{data.inventory.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Tarifs en Francs CFA · Ajustement rapide -1/+5 ou édition manuelle
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Filtrer un produit..."
                    className="h-9 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>
                <select
                  value={stockStatusFilter}
                  onChange={(e) =>
                    setStockStatusFilter(e.target.value as 'all' | 'alerts' | 'available')
                  }
                  className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="alerts">Alertes & ruptures</option>
                  <option value="available">Disponibles uniquement</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Médicament</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4">Quantité</th>
                    <th className="py-3 px-4">Prix (FCFA)</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredInventory.map((row) => {
                    const draft = stockDrafts[row.medicationId] ?? {
                      quantity: row.quantity,
                      priceXaf: row.priceXaf,
                    };
                    return (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{row.medicationName}</div>
                          <div className="text-xs text-slate-500">
                            {row.genericName} · {row.dosage} · {row.category}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          <span
                            className={
                              row.status === 'out_of_stock'
                                ? 'text-red-600'
                                : row.status === 'low'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }
                          >
                            {row.status === 'out_of_stock'
                              ? 'Rupture'
                              : row.status === 'low'
                              ? 'Stock faible'
                              : 'Disponible'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveStock(row.medicationId, Math.max(0, row.quantity - 1))
                              }
                              className="w-7 h-8 text-xs font-semibold border border-slate-200 rounded bg-white hover:bg-slate-100 cursor-pointer"
                              title="Décrémenter de 1"
                            >
                              -1
                            </button>
                            <input
                              type="number"
                              min={0}
                              value={draft.quantity}
                              onChange={(e) =>
                                setStockDrafts((prev) => ({
                                  ...prev,
                                  [row.medicationId]: {
                                    ...draft,
                                    quantity: Math.max(0, Number(e.target.value) || 0),
                                  },
                                }))
                              }
                              className="w-20 h-8 px-2 text-xs border border-slate-200 rounded-md font-mono-tabular bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveStock(row.medicationId, row.quantity + 5)}
                              className="w-8 h-8 text-xs font-semibold border border-slate-200 rounded bg-white hover:bg-slate-100 cursor-pointer"
                              title="Réapprovisionner +5"
                            >
                              +5
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <input
                            type="number"
                            min={0}
                            step={50}
                            value={draft.priceXaf}
                            onChange={(e) =>
                              setStockDrafts((prev) => ({
                                ...prev,
                                [row.medicationId]: {
                                  ...draft,
                                  priceXaf: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className="w-24 h-8 px-2 text-xs border border-slate-200 rounded-md font-mono-tabular bg-white"
                          />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={savingMedId === row.medicationId}
                              onClick={() => handleSaveStock(row.medicationId)}
                              className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                            >
                              {savingMedId === row.medicationId ? '...' : 'Enregistrer'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteInventory(row.id)}
                              title="Retirer ce produit"
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded border border-transparent hover:border-red-200 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleAddMedication}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-700" />
              Ajouter un nouveau produit au catalogue officinal
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newMedName}
                onChange={(e) => setNewMedName(e.target.value)}
                placeholder="Nom commercial (ex : Clamoxyl 500 mg)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                required
                value={newMedGeneric}
                onChange={(e) => setNewMedGeneric(e.target.value)}
                placeholder="Molécule / DCI (ex : Amoxicilline)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <select
                value={newMedCategory}
                onChange={(e) => setNewMedCategory(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Antipaludéen">Antipaludéen</option>
                <option value="Antibiotique">Antibiotique</option>
                <option value="Antalgique">Antalgique</option>
                <option value="Pédiatrie">Pédiatrie</option>
                <option value="Cardiologie">Cardiologie</option>
                <option value="Urgence">Urgence</option>
                <option value="Parapharmacie & Hygiène">Parapharmacie & Hygiène</option>
              </select>
              <input
                type="text"
                required
                value={newMedDosage}
                onChange={(e) => setNewMedDosage(e.target.value)}
                placeholder="Présentation (Boîte de 12)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="number"
                min={0}
                value={newMedQty}
                onChange={(e) => setNewMedQty(Number(e.target.value) || 0)}
                placeholder="Stock initial"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={newMedPrice}
                  onChange={(e) => setNewMedPrice(Number(e.target.value) || 0)}
                  placeholder="Prix FCFA"
                  className="flex-1 h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
                <button
                  type="submit"
                  className="h-10 px-4 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                >
                  Ajouter
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : activeTab === 'analytics' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Stock Value by Category */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Valeur du stock par catégorie thérapeutique
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Valorisation temps réel de votre inventaire en Francs CFA
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-emerald-700">
                {formatXaf(
                  data.analytics.stockByCategory.reduce((sum, c) => sum + c.valueXaf, 0)
                )}
              </span>
            </div>

            <div className="space-y-4">
              {(() => {
                const maxVal = Math.max(
                  1,
                  ...data.analytics.stockByCategory.map((c) => c.valueXaf)
                );
                return data.analytics.stockByCategory.map((cat) => {
                  const pct = Math.round((cat.valueXaf / maxVal) * 100);
                  return (
                    <div key={cat.category} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-900">{cat.category}</span>
                        <span className="font-mono-tabular text-slate-600">
                          {cat.units} u. ·{' '}
                          <strong className="text-slate-900">{formatXaf(cat.valueXaf)}</strong>
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-700 rounded-full transition-all"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Mobile Money Mix & Stock Health */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Répartition des paiements clients
              </h2>
              {data.analytics.paymentsByProvider.length === 0 ? (
                <p className="text-xs text-slate-500">Aucune transaction enregistrée.</p>
              ) : (
                <div className="space-y-3">
                  {(() => {
                    const maxPay = Math.max(
                      1,
                      ...data.analytics.paymentsByProvider.map((p) => p.totalXaf)
                    );
                    return data.analytics.paymentsByProvider.map((p) => {
                      const pct = Math.round((p.totalXaf / maxPay) * 100);
                      const barColor =
                        p.provider === 'MTN MoMo'
                          ? 'bg-amber-400'
                          : p.provider === 'Airtel Money'
                          ? 'bg-red-600'
                          : 'bg-emerald-700';
                      return (
                        <div key={p.provider} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-900">
                              {p.provider} ({p.count})
                            </span>
                            <span className="font-mono-tabular text-slate-700">
                              {formatXaf(p.totalXaf)}
                            </span>
                          </div>
                          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(6, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Synthèse opérationnelle
              </h2>
              <div className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600">Références disponibles</span>
                  <span className="font-mono-tabular font-semibold text-emerald-700">
                    {data.stats.availableSkus}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600">Alertes seuil bas (&le; 6)</span>
                  <span className="font-mono-tabular font-semibold text-amber-700">
                    {data.stats.lowStockSkus}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600">Ruptures critiques</span>
                  <span className="font-mono-tabular font-semibold text-red-600">
                    {data.stats.outOfStockSkus}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600">Commandes confirmées</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {data.stats.confirmedRequests}
                  </span>
                </div>
              </div>
            </div>

            {data.cityDiseaseStats && data.cityDiseaseStats.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-700" />
                  Pathologies du mois ({data.pharmacy.city})
                </h2>
                <p className="text-xs text-slate-500">
                  Anticipez vos commandes CAMEPS / Laborex selon la demande locale.
                </p>
                <div className="divide-y divide-slate-100 text-xs">
                  {data.cityDiseaseStats.slice(0, 5).map((st) => (
                    <div key={st.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{st.diseaseName}</p>
                        <p className="text-[11px] text-slate-500">
                          Vigilance : {st.alertLevel} · Coût moy. {formatXaf(st.avgTreatmentCostXaf)}
                        </p>
                      </div>
                      <span className="font-mono-tabular font-semibold text-emerald-700 whitespace-nowrap">
                        {st.casesCount} cas
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'customers' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Gestion des clients & suivi patient ({filteredCustomers.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Historique des achats et notes pharmaceutiques confidentielles
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Nom, quartier, tél..."
                  className="h-9 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">Aucun dossier client trouvé.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredCustomers.map((cust) => (
                  <div key={cust.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {cust.fullName}
                        </h3>
                        <p className="text-xs text-slate-500">
                          <a
                            href={`tel:${cust.phone.replace(/\s+/g, '')}`}
                            className="font-mono-tabular text-emerald-700 hover:underline"
                          >
                            {cust.phone}
                          </a>
                          {cust.district ? ` · ${cust.district}` : ''}
                        </p>
                      </div>
                      <div className="text-right font-mono-tabular text-xs">
                        <p className="font-semibold text-slate-900">
                          {formatXaf(cust.totalSpentXaf)}
                        </p>
                        <p className="text-slate-500">{cust.totalOrders} commande(s)</p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={customerNoteDrafts[cust.id] ?? ''}
                        onChange={(e) =>
                          setCustomerNoteDrafts((prev) => ({
                            ...prev,
                            [cust.id]: e.target.value,
                          }))
                        }
                        placeholder="Allergies, traitement chronique, consignes..."
                        className="flex-1 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveCustomerNote(cust.id)}
                        className="h-9 px-3.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        Sauvegarder la fiche
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleAddCustomer}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-700" />
              Nouveau dossier client
            </h2>
            <input
              type="text"
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              placeholder="Nom et prénom du patient"
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            />
            <input
              type="tel"
              required
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              placeholder="Téléphone (+242 06 ...)"
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
            />
            <input
              type="text"
              value={newCustDistrict}
              onChange={(e) => setNewCustDistrict(e.target.value)}
              placeholder="Quartier (ex : Bacongo, Moungali...)"
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            />
            <textarea
              rows={3}
              value={newCustNotes}
              onChange={(e) => setNewCustNotes(e.target.value)}
              placeholder="Notes cliniques (allergies, suivi HTA, pédiatrie...)"
              className="w-full p-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            />
            <button
              type="submit"
              className="w-full h-10 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              Enregistrer le client
            </button>
          </form>
        </div>
      ) : activeTab === 'procurements' ? (
        <div className="space-y-6">
          {/* Smart Low-Stock Alerts */}
          {lowStockAlerts.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-amber-950 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  Alertes automatiques de réapprovisionnement ({lowStockAlerts.length})
                </h2>
                <span className="text-xs text-amber-900">
                  Cliquez pour pré-remplir votre bon de commande grossiste
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {lowStockAlerts.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-amber-200 rounded-lg p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {item.medicationName}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-red-700">
                        {item.quantity === 0 ? 'Rupture totale (0)' : `Stock critique : ${item.quantity} u.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProcMedId(String(item.medicationId));
                        setProcMedName(item.medicationName);
                        setProcQty(item.quantity === 0 ? 40 : 25);
                        setProcUnitCost(Math.round(item.priceXaf * 0.65));
                        setProcPriority(
                          item.quantity === 0 ? 'Urgent - Rupture' : 'Réapprovisionnement'
                        );
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold bg-amber-700 text-white rounded-md hover:bg-amber-800 whitespace-nowrap cursor-pointer"
                    >
                      Commander
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateProcurement}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
            >
              <h2 className="font-display text-base font-semibold text-slate-900">
                Nouveau plan d’approvisionnement
              </h2>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Produit depuis l’inventaire (optionnel)
                </label>
                <select
                  value={procMedId}
                  onChange={(e) => {
                    const idStr = e.target.value;
                    setProcMedId(idStr);
                    const found = data.inventory.find((i) => String(i.medicationId) === idStr);
                    if (found) {
                      setProcMedName(found.medicationName);
                      setProcUnitCost(Math.round(found.priceXaf * 0.65));
                    }
                  }}
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="">-- Sélectionner ou saisir ci-dessous --</option>
                  {data.inventory.map((i) => (
                    <option key={i.medicationId} value={i.medicationId}>
                      {i.medicationName} (stock : {i.quantity})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">Désignation du produit</label>
                <input
                  type="text"
                  required
                  value={procMedName}
                  onChange={(e) => setProcMedName(e.target.value)}
                  placeholder="Ex : Coartem 80/480 mg"
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Grossiste / Centrale</label>
                  <select
                    value={procSupplier}
                    onChange={(e) => setProcSupplier(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="CAMEPS Congo">CAMEPS Congo</option>
                    <option value="Laborex Congo">Laborex Congo</option>
                    <option value="Ubipharm Brazzaville">Ubipharm Brazzaville</option>
                    <option value="Saphar Pointe-Noire">Saphar Pointe-Noire</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Priorité</label>
                  <select
                    value={procPriority}
                    onChange={(e) => setProcPriority(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="Urgent - Rupture">Urgent - Rupture</option>
                    <option value="Réapprovisionnement">Réapprovisionnement</option>
                    <option value="Stock de garde">Stock de garde</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Quantité</label>
                  <input
                    type="number"
                    min={1}
                    value={procQty}
                    onChange={(e) => setProcQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Coût u. (FCFA)</label>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={procUnitCost}
                    onChange={(e) => setProcUnitCost(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Date prévue</label>
                  <input
                    type="date"
                    required
                    value={procDate}
                    onChange={(e) => setProcDate(e.target.value)}
                    className="w-full h-10 px-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                  />
                </div>
              </div>

              <input
                type="text"
                value={procNotes}
                onChange={(e) => setProcNotes(e.target.value)}
                placeholder="Observations (chaîne du froid, numéro de bon...)"
                className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-500">Coût total estimé :</span>
                <span className="font-mono-tabular font-bold text-slate-900">
                  {formatXaf(procQty * procUnitCost)}
                </span>
              </div>

              <button
                type="submit"
                className="w-full h-10 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                Planifier l’approvisionnement
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Commandes fournisseurs & réceptions ({data.procurements.length})
                </h2>
              </div>

              {data.procurements.length === 0 ? (
                <div className="p-8 text-sm text-slate-500">
                  Aucune commande fournisseur planifiée.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.procurements.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500">
                          {ord.supplierName} · {ord.priority} · Livraison prévue le{' '}
                          <span className="font-mono-tabular">{ord.expectedDate}</span>
                        </p>
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {ord.medicationName} —{' '}
                          <span className="font-mono-tabular">{ord.quantityOrdered} unités</span>
                        </h3>
                        <p className="text-xs font-mono-tabular text-slate-600">
                          Total : {formatXaf(ord.totalCostXaf)}
                          {ord.notes ? ` · ${ord.notes}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`text-xs font-semibold ${
                            ord.status === 'received' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {ord.status === 'received' ? 'Réceptionné' : 'En cours'}
                        </span>
                        {ord.status !== 'received' && (
                          <button
                            type="button"
                            onClick={() => handleReceiveProcurement(ord.id)}
                            className="h-9 px-3.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            Réceptionner en stock
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : activeTab === 'prescriptions' ? (
        <div className="space-y-6">
          {/* Online Prescription Scanner Line */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-emerald-700" />
                  Ligne de scan d’ordonnances numériques & tiers payant
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scannez un QR code papier/mobile ou saisissez le code RX-CG / CON- pour vérifier
                  l’ordonnance du médecin, l’accord de l’assurance santé et la disponibilité en
                  stock.
                </p>
              </div>
              <label className="h-9 px-3.5 text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-800 rounded-lg hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                <Camera className="w-3.5 h-3.5 text-emerald-700" />
                <span>Scanner photo / QR code</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleScanImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <QrCode className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={scanCodeInput}
                  onChange={(e) => setScanCodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleLookupScanCode();
                    }
                  }}
                  placeholder="Code ordonnance (ex : RX-CG-PALU-2026 ou CON-MTN-...)"
                  className="w-full h-10 pl-10 pr-3 text-xs sm:text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular uppercase"
                />
              </div>
              <button
                type="button"
                disabled={scanLoading}
                onClick={() => handleLookupScanCode()}
                className="h-10 px-5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {scanLoading ? 'Vérification...' : 'Vérifier l’ordonnance'}
              </button>
            </div>

            {data.recentScannableCodes && data.recentScannableCodes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">Codes récents prêts à scanner :</span>
                {data.recentScannableCodes.map((item) => (
                  <button
                    key={item.rxCode}
                    type="button"
                    onClick={() => handleLookupScanCode(item.rxCode)}
                    className="px-2.5 py-1 font-mono-tabular text-[11px] font-medium border border-slate-200 bg-slate-50 text-slate-800 rounded-md hover:border-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    {item.rxCode} · {item.insurerName}
                  </button>
                ))}
              </div>
            )}

            {cameraScanNotice && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center gap-3">
                {scanImagePreviewUrl && (
                  <img
                    src={scanImagePreviewUrl}
                    alt="Capture de l’ordonnance scannée"
                    className="w-16 h-16 object-cover rounded border border-slate-200 shrink-0"
                  />
                )}
                <span>{cameraScanNotice}</span>
              </div>
            )}

            {scanError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {scanError}
              </div>
            )}

            {scanResult && (
              <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-mono-tabular text-xs font-semibold text-emerald-800">
                      {scanResult.rxCode} · {scanResult.pathologyCategory} · {scanResult.city}
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Patient : {scanResult.patientName} ({scanResult.patientPhoneMasked})
                    </h3>
                    <p className="text-xs text-slate-600">
                      Prescripteur : <strong>{scanResult.doctorName}</strong> (
                      {scanResult.hospitalOrClinic})
                    </p>
                    <p className="text-xs text-slate-800 pt-1">
                      <strong>Produits prescrits :</strong> {scanResult.medicationsSummary}
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-lg p-3.5 min-w-[240px] space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Assurance santé</span>
                      <span className="font-semibold text-slate-900">
                        {scanResult.insurer
                          ? `${scanResult.insurer.shortName} (${scanResult.coverageRatePercent}%)`
                          : 'Sans tiers payant'}
                      </span>
                    </div>
                    {scanResult.insurer && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Carte / Accord</span>
                        <span className="font-mono-tabular text-slate-800">
                          {scanResult.insuranceMemberNumberMasked || '—'} ·{' '}
                          {scanResult.insuranceStatus}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <span className="text-slate-500">Montant estimé</span>
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        {formatXaf(scanResult.estimatedTotalXaf)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Part assureur</span>
                      <span className="font-mono-tabular font-semibold text-emerald-700">
                        {formatXaf(scanResult.coveredAmountXaf)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-700 font-semibold">Reste à payer client</span>
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {formatXaf(scanResult.patientCopayXaf)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Matching Stock Check */}
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Correspondance immédiate dans votre stock ({scanResult.matchedInventory.length}{' '}
                    référence(s) détectée(s))
                  </p>
                  {scanResult.matchedInventory.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Aucune correspondance exacte automatique — vérifiez vos références dans
                      l’onglet Stocks.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {scanResult.matchedInventory.map((m) => (
                        <div
                          key={m.medicationId}
                          className="p-2.5 border border-slate-100 rounded-md bg-slate-50 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {m.medicationName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Stock : <strong className="font-mono-tabular">{m.quantity}</strong>
                            </p>
                          </div>
                          <span className="font-mono-tabular font-semibold text-emerald-700 shrink-0">
                            {formatXaf(m.priceXaf)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-600">
                    {scanResult.alreadyScannedAt
                      ? `Déjà scannée le ${new Date(
                          scanResult.alreadyScannedAt
                        ).toLocaleString('fr-FR')}`
                      : 'Première vérification au comptoir : la validation horodate le dossier assureur.'}
                  </span>
                  <button
                    type="button"
                    disabled={importingScan}
                    onClick={handleValidateAndImportScan}
                    className="h-10 px-5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    {importingScan
                      ? 'Validation en cours...'
                      : 'Valider le scan & préparer l’ordonnance'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Ordonnances en ligne reçues
              </h2>
              <span className="font-mono-tabular text-xs text-slate-500">
                {data.prescriptions.length} ordonnance(s)
              </span>
            </div>

          {data.prescriptions.length === 0 ? (
            <div className="p-8 text-sm text-slate-500">Aucune ordonnance reçue pour le moment.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.prescriptions.map((rx) => (
                <div key={rx.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500">
                        {rx.citizenName} ·{' '}
                        <a
                          href={`tel:${rx.citizenPhone.replace(/\s+/g, '')}`}
                          className="font-mono-tabular text-emerald-700 hover:underline"
                        >
                          {rx.citizenPhone}
                        </a>{' '}
                        · {rx.deliveryMode} · {rx.urgency}
                      </p>
                      <h3 className="font-display text-sm font-semibold text-slate-900">
                        {rx.medicationsList}
                      </h3>
                      {rx.attachmentName && (
                        <p className="text-xs text-slate-500 font-mono-tabular">
                          Pièce jointe : {rx.attachmentName}
                        </p>
                      )}
                      {rx.deliveryAddress && (
                        <p className="text-xs text-slate-600">Adresse : {rx.deliveryAddress}</p>
                      )}
                    </div>

                    <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                      {rx.status === 'ready'
                        ? 'Prête'
                        : rx.status === 'preparing'
                        ? 'En préparation'
                        : rx.status === 'completed'
                        ? 'Délivrée'
                        : rx.status === 'rejected'
                        ? 'Refusée'
                        : 'Nouvelle'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={rxTotalDrafts[rx.id] ?? rx.estimatedTotalXaf ?? 0}
                      onChange={(e) =>
                        setRxTotalDrafts((prev) => ({
                          ...prev,
                          [rx.id]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      placeholder="Montant FCFA"
                      className="sm:col-span-3 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                    />
                    <input
                      type="text"
                      value={rxNotesDrafts[rx.id] ?? ''}
                      onChange={(e) =>
                        setRxNotesDrafts((prev) => ({ ...prev, [rx.id]: e.target.value }))
                      }
                      placeholder="Note au patient (substitutions, heure de retrait...)"
                      className="sm:col-span-5 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                    />
                    <div className="sm:col-span-4 flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => handleRespondPrescription(rx.id, 'preparing')}
                        className="h-9 px-2.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Préparer
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespondPrescription(rx.id, 'ready')}
                        className="h-9 px-2.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
                      >
                        Marquer prête
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespondPrescription(rx.id, 'completed')}
                        className="h-9 px-2.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        Délivrée
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleSavePharmacyProfile}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-700" />
                  Officine, Garde &amp; Position GPS
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mettez à jour votre statut de garde immédiat, vos horaires d’ouverture, votre adresse et votre géolocalisation OpenStreetMap.
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 px-3.5 py-2 border border-slate-200 rounded-lg bg-slate-50 text-xs font-semibold text-slate-900 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={pharmOnDuty}
                  onChange={(e) => setPharmOnDuty(e.target.checked)}
                  className="w-4 h-4 accent-emerald-700 rounded cursor-pointer"
                />
                De garde active
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Horaires de garde / ouverture</label>
                <input
                  type="text"
                  required
                  value={pharmHours}
                  onChange={(e) => setPharmHours(e.target.value)}
                  placeholder="Ex : 20h00 - 07h30 ou 24h/24"
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Téléphone d’astreinte</label>
                <input
                  type="tel"
                  required
                  value={pharmPhone}
                  onChange={(e) => setPharmPhone(e.target.value)}
                  placeholder="+242 06 600 00 00"
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-600 mb-1">Adresse &amp; repère de quartier</label>
                <input
                  type="text"
                  required
                  value={pharmAddress}
                  onChange={(e) => setPharmAddress(e.target.value)}
                  placeholder="Avenue / Carrefour"
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="block text-xs text-slate-600 mb-1">Latitude GPS</label>
                <input
                  type="number"
                  step="0.00001"
                  required
                  value={pharmLat}
                  onChange={(e) => setPharmLat(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs text-slate-600 mb-1">Longitude GPS</label>
                <input
                  type="number"
                  step="0.00001"
                  required
                  value={pharmLng}
                  onChange={(e) => setPharmLng(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <div className="sm:col-span-6 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={locatingGps}
                  onClick={handleDetectPharmacyGps}
                  className="h-10 px-3.5 text-xs font-medium border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  {locatingGps ? 'Localisation…' : 'Mettre à jour via GPS'}
                </button>
                <button
                  type="submit"
                  disabled={savingPharmacy}
                  className="h-10 px-5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                >
                  {savingPharmacy ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleDeclareShift}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Déclarer un tour de garde
            </h2>
            <p className="text-xs text-slate-500">
              Votre déclaration est transmise à l’administrateur sanitaire pour validation et
              publication sur la carte nationale.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Date de début</label>
                <input
                  type="date"
                  required
                  value={shiftStart}
                  onChange={(e) => setShiftStart(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Date de fin</label>
                <input
                  type="date"
                  required
                  value={shiftEnd}
                  onChange={(e) => setShiftEnd(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Type de permanence</label>
              <select
                value={shiftType}
                onChange={(e) => setShiftType(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Garde de Nuit (20h - 07h)">Garde de Nuit (20h - 07h)</option>
                <option value="Garde 24h/24">Garde 24h/24</option>
                <option value="Week-end & Férié">Week-end & Férié</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Notes d’organisation</label>
              <textarea
                rows={3}
                value={shiftNotes}
                onChange={(e) => setShiftNotes(e.target.value)}
                placeholder="Ex : Équipe de garde complète, accès d’urgence côté avenue..."
                className="w-full p-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
            </div>
            <button
              type="submit"
              className="w-full h-10 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              Soumettre la déclaration de garde
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Historique des gardes déclarées
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {data.shifts.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">Aucune déclaration enregistrée.</p>
              ) : (
                data.shifts.map((shift) => (
                  <div key={shift.id} className="p-5 flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{shift.shiftType}</p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                        Du {shift.startDate} au {shift.endDate}
                      </p>
                      {shift.notes && <p className="text-xs text-slate-600 mt-1.5">{shift.notes}</p>}
                    </div>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        shift.status === 'approved'
                          ? 'text-emerald-700'
                          : shift.status === 'rejected'
                          ? 'text-red-600'
                          : 'text-amber-700'
                      }`}
                    >
                      {shift.status === 'approved'
                        ? 'Validée'
                        : shift.status === 'rejected'
                        ? 'Refusée'
                        : 'En attente'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        </div>
      )}
    </div>
  );
}
