import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileWarning,
  PackageX,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch, clearApiCache } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  DiseaseMonthlyStat,
  EpidemicAlert,
  HealthCorpsMember,
  MedicationControl,
  PharmacovigilanceReport,
} from '../types';

interface MinistryDashboardData {
  medicationControls: MedicationControl[];
  epidemicAlerts: EpidemicAlert[];
  pharmacovigilanceReports: PharmacovigilanceReport[];
  healthCorps: HealthCorpsMember[];
  stockAlertsByCity: Array<{
    pharmacyId: number;
    pharmacyName: string;
    city: string;
    district: string;
    isOnDuty: boolean;
    totalRefs: number;
    outOfStockCount: number;
    lowStockCount: number;
  }>;
  criticalTopItems: Array<{
    pharmacyName: string;
    city: string;
    medicationName: string;
    quantity: number;
    status: string;
  }>;
  diseaseStats: {
    totalsByDisease: Array<{
      category: string;
      diseaseName: string;
      totalCases: number;
      totalPrescriptions: number;
      avgCostXaf: number;
      alertLevel: string;
    }>;
    rows: DiseaseMonthlyStat[];
  };
  metrics: {
    totalControls: number;
    recalledOrSuspectBatches: number;
    activeEpidemicAlerts: number;
    totalActiveEpidemicCases: number;
    pendingPharmacovigilance: number;
    verifiedHealthCorps: number;
    totalOutOfStockLots: number;
  };
}

const HEALTH_BRANCHES = [
  'Médecins & Urgentistes',
  'Pharmaciens & Officines',
  'Infirmiers & Sages-Femmes',
  'Biologistes & Laboratoires',
  'Dentistes & Ophtalmologie',
  'Banques de Sang (CNTS) & Secours',
  'Kinésithérapie & Nutrition',
  'Inspecteurs & Santé Communautaire',
];

const CONGO_CITIES = [
  'Brazzaville',
  'Pointe-Noire',
  'Dolisie',
  'Nkayi',
  'Ouesso',
  'Owando',
  'Oyo',
  'Madingou',
  'Sibiti',
  'Impfondo',
];

export function MinistryPortal() {
  const { appUser, firebaseUser, signInWithGoogle } = useAuth();
  const [data, setData] = useState<MinistryDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tab, setTab] = useState<'medications' | 'epidemics' | 'pharmacovigilance' | 'corps'>(
    'medications'
  );

  // Medication control form
  const [mcName, setMcName] = useState('');
  const [mcDci, setMcDci] = useState('');
  const [mcBatch, setMcBatch] = useState('');
  const [mcManufacturer, setMcManufacturer] = useState('');
  const [mcDistributor, setMcDistributor] = useState('CAMEPS Congo');
  const [mcClass, setMcClass] = useState('Antipaludique');
  const [mcStatus, setMcStatus] = useState('conforme');
  const [mcCities, setMcCities] = useState('Toutes les villes');
  const [mcReason, setMcReason] = useState('');
  const [mcFrozen, setMcFrozen] = useState(false);

  // Epidemic alert form
  const [epDisease, setEpDisease] = useState('');
  const [epCategory, setEpCategory] = useState('Paludisme');
  const [epCity, setEpCity] = useState('Brazzaville');
  const [epDepartment, setEpDepartment] = useState('Brazzaville');
  const [epLevel, setEpLevel] = useState('Vigilance');
  const [epReported, setEpReported] = useState(35);
  const [epActive, setEpActive] = useState(14);
  const [epHospitalized, setEpHospitalized] = useState(3);
  const [epMeasures, setEpMeasures] = useState('');
  const [epStocks, setEpStocks] = useState('');

  // Pharmacovigilance review notes
  const [pvNotes, setPvNotes] = useState<Record<number, string>>({});

  // Health corps form
  const [hcBranch, setHcBranch] = useState(HEALTH_BRANCHES[2]);
  const [hcCategory, setHcCategory] = useState('');
  const [hcTitle, setHcTitle] = useState('');
  const [hcFacility, setHcFacility] = useState('');
  const [hcCity, setHcCity] = useState('Brazzaville');
  const [hcDistrict, setHcDistrict] = useState('');
  const [hcPhone, setHcPhone] = useState('+242 06 ');
  const [hcServices, setHcServices] = useState('');
  const [hc24h, setHc24h] = useState(false);

  const isAuthorized = appUser?.role === 'ministry' || appUser?.role === 'admin';

  const loadDashboard = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<MinistryDashboardData>('/api/ministry/dashboard');
      setData(res);
      setPvNotes(
        Object.fromEntries(
          res.pharmacovigilanceReports.map((r) => [r.id, r.ministryActionNote || ''])
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement Ministère.');
    } finally {
      setLoading(false);
    }
  }, [isAuthorized]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCreateMedControl = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/api/ministry/medication-controls', {
        method: 'POST',
        body: JSON.stringify({
          medicationName: mcName,
          dci: mcDci,
          batchNumber: mcBatch,
          manufacturer: mcManufacturer,
          distributor: mcDistributor,
          therapeuticClass: mcClass,
          controlStatus: mcStatus,
          citiesAffected: mcCities,
          reason: mcReason,
          pharmacyStockFrozen:
            mcFrozen || mcStatus === 'rappel_lot' || mcStatus === 'faux_suspect',
        }),
      });
      setMcName('');
      setMcDci('');
      setMcBatch('');
      setMcManufacturer('');
      setMcReason('');
      setMcFrozen(false);
      setFeedback('Contrôle de lot enregistré dans le registre national du Ministère.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    }
  };

  const handleUpdateMedStatus = async (item: MedicationControl, nextStatus: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiFetch(`/api/ministry/medication-controls/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          controlStatus: nextStatus,
          pharmacyStockFrozen: nextStatus === 'rappel_lot' || nextStatus === 'faux_suspect',
        }),
      });
      setFeedback(`Lot ${item.batchNumber} mis à jour (${nextStatus}).`);
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour du lot.');
    }
  };

  const handleCreateEpidemic = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/api/ministry/epidemics', {
        method: 'POST',
        body: JSON.stringify({
          diseaseName: epDisease,
          category: epCategory,
          city: epCity,
          department: epDepartment,
          alertLevel: epLevel,
          reportedCases: epReported,
          activeCases: epActive,
          hospitalizedCases: epHospitalized,
          preventiveMeasures: epMeasures,
          recommendedStockAlert: epStocks,
        }),
      });
      setEpDisease('');
      setEpMeasures('');
      setEpStocks('');
      setFeedback('Alerte épidémique publiée et diffusée aux citoyens et officines.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la publication.');
    }
  };

  const handleUpdateEpidemicStatus = async (
    alert: EpidemicAlert,
    updates: Partial<{ status: string; alertLevel: string; activeCases: number }>
  ) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/ministry/epidemics/${alert.id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      setFeedback(`Suivi épidémique « ${alert.diseaseName} » actualisé.`);
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  };

  const handleReviewPv = async (
    reportId: number,
    status: 'under_review' | 'confirmed_recall' | 'dismissed'
  ) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/ministry/pharmacovigilance/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ministryActionNote: pvNotes[reportId] || '',
        }),
      });
      setFeedback('Dossier de pharmacovigilance mis à jour.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de traitement.');
    }
  };

  const handleCreateHealthCorps = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/api/ministry/health-corps', {
        method: 'POST',
        body: JSON.stringify({
          branchName: hcBranch,
          category: hcCategory || hcBranch,
          titleOrRole: hcTitle,
          facilityName: hcFacility,
          city: hcCity,
          district: hcDistrict || 'Centre-Ville',
          phone: hcPhone,
          available24h: hc24h,
          servicesOffered: hcServices,
        }),
      });
      setHcTitle('');
      setHcFacility('');
      setHcCategory('');
      setHcDistrict('');
      setHcServices('');
      setFeedback('Branche / structure sanitaire ajoutée à l’annuaire agréé.');
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’ajout.');
    }
  };

  const handleToggleHealthCorps = async (
    member: HealthCorpsMember,
    field: 'available24h' | 'isVerifiedByMinistry',
    value: boolean
  ) => {
    try {
      await apiFetch(`/api/ministry/health-corps/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value }),
      });
      setFeedback(`Statut de ${member.titleOrRole} mis à jour.`);
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    }
  };

  if (!firebaseUser) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <p className="text-xs font-semibold text-emerald-700">
          Ministère de la Santé et de la Population · République du Congo
        </p>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Contrôle des Médicaments, Épidémies & Corps de Santé
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Connectez-vous avec un compte autorisé du Ministère (Direction de la Pharmacie / DGLM) ou
          administrateur pour piloter les contrôles de lots, alertes épidémiques et signalements de
          pharmacovigilance.
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          className="px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
        >
          Se connecter avec Google
        </button>
      </div>
    );
  }

  if (appUser && !isAuthorized) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-3">
        <div className="flex items-center gap-2 text-amber-700 text-sm font-semibold">
          <ShieldAlert className="w-4 h-4" />
          Accès réservé aux services du Ministère de la Santé
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Votre compte ({appUser.email}) dispose actuellement du rôle <strong>{appUser.role}</strong>.
          Seuls les comptes habilités <strong>ministry</strong> ou <strong>admin</strong> peuvent
          publier des rappels de lots ou déclencher des alertes épidémiques officielles. Les
          citoyens et praticiens peuvent consulter les alertes et signaler un médicament suspect
          depuis l’espace public « Santé Publique & Corps ».
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold text-emerald-700">
          Ministère de la Santé · DPM / LNCMQ / DGLM · Supervision Nationale
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
          Contrôle des Médicaments, Épidémies & Branches de Santé
        </h1>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Lots contrôlés / Rappels</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {data.metrics.totalControls}{' '}
              <span className="text-sm font-semibold text-red-600">
                ({data.metrics.recalledOrSuspectBatches} alerte)
              </span>
            </p>
            <p className="text-xs text-slate-500 mt-1">Registre LNCMQ / DPM</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Foyers épidémiques actifs</p>
            <p className="font-mono-tabular text-2xl font-bold text-amber-700 mt-1">
              {data.metrics.activeEpidemicAlerts} zones
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              {data.metrics.totalActiveEpidemicCases} cas actifs suivis
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Pharmacovigilance à traiter</p>
            <p className="font-mono-tabular text-2xl font-bold text-emerald-700 mt-1">
              {data.metrics.pendingPharmacovigilance}
            </p>
            <p className="text-xs text-slate-500 mt-1">Signalements citoyens & pro</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Corps agréés · Ruptures</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {data.metrics.verifiedHealthCorps} / {data.metrics.totalOutOfStockLots}
            </p>
            <p className="text-xs text-slate-500 mt-1">Structures · Lots à 0 en officine</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('medications')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'medications'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Contrôle Médicaments & Lots
        </button>
        <button
          type="button"
          onClick={() => setTab('epidemics')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'epidemics'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          Épidémies & Ruptures de Stock
        </button>
        <button
          type="button"
          onClick={() => setTab('pharmacovigilance')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'pharmacovigilance'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileWarning className="w-3.5 h-3.5" />
          Pharmacovigilance ({data?.metrics.pendingPharmacovigilance ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('corps')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'corps' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Corps & Branches de Santé
        </button>
      </div>

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Chargement des registres du Ministère de la Santé...
        </div>
      ) : tab === 'medications' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateMedControl}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-700" />
              Enregistrer un contrôle qualité ou un rappel de lot (LNCMQ / DPM)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={mcName}
                onChange={(e) => setMcName(e.target.value)}
                placeholder="Nom du médicament (ex : Coartem 80/480 mg)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                required
                value={mcDci}
                onChange={(e) => setMcDci(e.target.value)}
                placeholder="DCI (molécule active)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                required
                value={mcBatch}
                onChange={(e) => setMcBatch(e.target.value)}
                placeholder="N° de lot (ex : LOT-CG-2026-990)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular uppercase"
              />
              <input
                type="text"
                value={mcManufacturer}
                onChange={(e) => setMcManufacturer(e.target.value)}
                placeholder="Fabricant / Laboratoire"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <select
                value={mcDistributor}
                onChange={(e) => setMcDistributor(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="CAMEPS Congo">CAMEPS Congo</option>
                <option value="Laborex Congo">Laborex Congo</option>
                <option value="Ubipharm Congo">Ubipharm Congo</option>
                <option value="Hors réseau officinal agréé">Hors réseau officinal agréé</option>
              </select>
              <select
                value={mcStatus}
                onChange={(e) => setMcStatus(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="conforme">Conforme · Libéré</option>
                <option value="sous_surveillance">Sous surveillance renforcée</option>
                <option value="rappel_lot">Rappel de lot immédiat</option>
                <option value="faux_suspect">Faux médicament / Saisie</option>
              </select>
              <input
                type="text"
                value={mcClass}
                onChange={(e) => setMcClass(e.target.value)}
                placeholder="Classe thérapeutique"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                value={mcCities}
                onChange={(e) => setMcCities(e.target.value)}
                placeholder="Villes concernées"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700 px-2">
                <input
                  type="checkbox"
                  checked={mcFrozen}
                  onChange={(e) => setMcFrozen(e.target.checked)}
                />
                Bloquer la délivrance en pharmacie
              </label>
              <input
                type="text"
                required
                value={mcReason}
                onChange={(e) => setMcReason(e.target.value)}
                placeholder="Décision technique, motif d’inspection ou consigne aux officines..."
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 sm:col-span-2"
              />
              <button
                type="submit"
                className="h-10 px-4 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                Publier le contrôle officiel
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Registre des lots inspectés ({data.medicationControls.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Lot & Médicament</th>
                    <th className="py-3 px-4">Circuit / Fabricant</th>
                    <th className="py-3 px-4">Observation LNCMQ</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-right">Décision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {data.medicationControls.map((lot) => (
                    <tr key={lot.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-mono-tabular text-xs font-bold text-slate-900">
                          {lot.batchNumber}
                        </div>
                        <div className="font-semibold text-slate-900">{lot.medicationName}</div>
                        <div className="text-xs text-slate-500">{lot.dci}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <div>{lot.distributor}</div>
                        <div className="text-slate-500">
                          {lot.manufacturer} · {lot.citiesAffected}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">{lot.reason}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            lot.controlStatus === 'conforme'
                              ? 'text-emerald-700'
                              : lot.controlStatus === 'sous_surveillance'
                              ? 'text-amber-700'
                              : 'text-red-600'
                          }
                        >
                          {lot.controlStatus === 'conforme'
                            ? 'Conforme'
                            : lot.controlStatus === 'sous_surveillance'
                            ? 'Sous surveillance'
                            : lot.controlStatus === 'rappel_lot'
                            ? 'Rappel de lot'
                            : 'Faux / Suspendu'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateMedStatus(lot, 'conforme')}
                            className="px-2.5 py-1 text-xs border border-slate-200 rounded hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                          >
                            Conforme
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateMedStatus(lot, 'sous_surveillance')}
                            className="px-2.5 py-1 text-xs border border-slate-200 rounded hover:bg-amber-50 text-amber-700 cursor-pointer"
                          >
                            Surveiller
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateMedStatus(lot, 'rappel_lot')}
                            className="px-2.5 py-1 text-xs border border-red-200 rounded hover:bg-red-50 text-red-700 cursor-pointer"
                          >
                            Rappeler
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'epidemics' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateEpidemic}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Déclencher ou mettre à jour une veille épidémique territoriale
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={epDisease}
                onChange={(e) => setEpDisease(e.target.value)}
                placeholder="Maladie / Phénomène sanitaire (ex : Choléra, Paludisme...)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <select
                value={epCategory}
                onChange={(e) => setEpCategory(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Paludisme">Paludisme</option>
                <option value="Infections respiratoires & Asthme">
                  Infections respiratoires &amp; Asthme
                </option>
                <option value="Gastro-entérite & Diarrhées">
                  Gastro-entérite &amp; Diarrhées
                </option>
                <option value="Affections pédiatriques & Fièvres">
                  Affections pédiatriques &amp; Fièvres
                </option>
                <option value="Prévention Vaccinale">Prévention Vaccinale</option>
              </select>
              <select
                value={epLevel}
                onChange={(e) => setEpLevel(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Veille">Veille</option>
                <option value="Vigilance">Vigilance</option>
                <option value="Alerte Épidémique">Alerte Épidémique</option>
                <option value="Riposte Active">Riposte Active</option>
              </select>
              <select
                value={epCity}
                onChange={(e) => {
                  setEpCity(e.target.value);
                  setEpDepartment(e.target.value);
                }}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                {CONGO_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={epDepartment}
                onChange={(e) => setEpDepartment(e.target.value)}
                placeholder="Département"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={0}
                  value={epReported}
                  onChange={(e) => setEpReported(Number(e.target.value))}
                  placeholder="Déclarés"
                  className="h-10 px-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
                <input
                  type="number"
                  min={0}
                  value={epActive}
                  onChange={(e) => setEpActive(Number(e.target.value))}
                  placeholder="Actifs"
                  className="h-10 px-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
                <input
                  type="number"
                  min={0}
                  value={epHospitalized}
                  onChange={(e) => setEpHospitalized(Number(e.target.value))}
                  placeholder="Hosp."
                  className="h-10 px-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <input
                type="text"
                required
                value={epMeasures}
                onChange={(e) => setEpMeasures(e.target.value)}
                placeholder="Mesures de prévention et consigne aux citoyens & médecins..."
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 sm:col-span-2"
              />
              <input
                type="text"
                value={epStocks}
                onChange={(e) => setEpStocks(e.target.value)}
                placeholder="Stocks prioritaires CAMEPS / Officines (SRO, Coartem...)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="submit"
                className="h-10 px-4 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer sm:col-span-3 sm:w-fit"
              >
                Publier l’alerte épidémique nationale
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              <div className="px-6 py-4 border-b border-slate-200">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Suivi des foyers et ripostes sanitaires ({data.epidemicAlerts.length})
                </h3>
              </div>
              {data.epidemicAlerts.map((ep) => (
                <div key={ep.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500">
                        {ep.city} ({ep.department}) · {ep.category} ·{' '}
                        <span
                          className={`font-semibold ${
                            ep.alertLevel === 'Alerte Épidémique' || ep.alertLevel === 'Riposte Active'
                              ? 'text-red-600'
                              : ep.alertLevel === 'Vigilance'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {ep.alertLevel}
                        </span>
                      </p>
                      <h4 className="font-display text-base font-bold text-slate-900 mt-0.5">
                        {ep.diseaseName}
                      </h4>
                    </div>
                    <span className="font-mono-tabular text-xs font-semibold text-slate-800">
                      {ep.activeCases} actifs / {ep.reportedCases} cumulés
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{ep.preventiveMeasures}</p>
                  <p className="text-xs text-emerald-700 font-medium">
                    Stocks prioritaires : {ep.recommendedStockAlert}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateEpidemicStatus(ep, {
                          status: 'active',
                          alertLevel: 'Riposte Active',
                        })
                      }
                      className="px-3 py-1.5 text-xs font-medium border border-red-200 text-red-700 rounded hover:bg-red-50 cursor-pointer"
                    >
                      Riposte active
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateEpidemicStatus(ep, { status: 'contained', alertLevel: 'Veille' })
                      }
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded hover:bg-slate-50 cursor-pointer"
                    >
                      Contenu / Veille
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateEpidemicStatus(ep, { status: 'resolved', activeCases: 0 })}
                      className="px-3 py-1.5 text-xs font-medium border border-emerald-200 text-emerald-700 rounded hover:bg-emerald-50 cursor-pointer"
                    >
                      Foyer clôturé
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
                <PackageX className="w-4 h-4 text-amber-700" />
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Surveillance des ruptures officinales
                </h3>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {data.criticalTopItems.length === 0 ? (
                  <p className="p-5 text-slate-500">Aucune rupture critique signalée.</p>
                ) : (
                  data.criticalTopItems.map((item, idx) => (
                    <div
                      key={`${item.pharmacyName}-${item.medicationName}-${idx}`}
                      className="px-5 py-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{item.medicationName}</p>
                        <p className="text-slate-500 truncate">
                          {item.pharmacyName} · {item.city}
                        </p>
                      </div>
                      <span
                        className={`font-mono-tabular font-semibold whitespace-nowrap ${
                          item.quantity === 0 ? 'text-red-600' : 'text-amber-700'
                        }`}
                      >
                        {item.quantity === 0 ? 'Rupture (0)' : `Bas (${item.quantity})`}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : tab === 'pharmacovigilance' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Signalements de pharmacovigilance & lots suspects ({data.pharmacovigilanceReports.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {data.pharmacovigilanceReports.map((rep) => (
              <div key={rep.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 font-mono-tabular">
                      {rep.ticketCode} · {rep.reporterType} ({rep.reporterName}) · {rep.city}
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                      {rep.medicationName}{' '}
                      {rep.batchNumber ? `— Lot ${rep.batchNumber}` : ''}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      Origine : {rep.pharmacyOrSource || 'Non précisée'} · Gravité :{' '}
                      <strong className="text-amber-800">{rep.severity}</strong>
                    </p>
                    <p className="text-xs sm:text-sm text-slate-700 mt-2">{rep.description}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      rep.status === 'confirmed_recall'
                        ? 'text-red-600'
                        : rep.status === 'under_review'
                        ? 'text-amber-700'
                        : rep.status === 'dismissed'
                        ? 'text-slate-500'
                        : 'text-emerald-700'
                    }`}
                  >
                    {rep.status === 'confirmed_recall'
                      ? 'Rappel confirmé'
                      : rep.status === 'under_review'
                      ? 'En analyse LNCMQ'
                      : rep.status === 'dismissed'
                      ? 'Classé'
                      : 'Nouveau signalement'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={pvNotes[rep.id] ?? ''}
                    onChange={(e) =>
                      setPvNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                    }
                    placeholder="Note d’inspection ou décision DPM..."
                    className="flex-1 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleReviewPv(rep.id, 'under_review')}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                    >
                      Analyser
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewPv(rep.id, 'confirmed_recall')}
                      className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded hover:bg-red-700 cursor-pointer"
                    >
                      Confirmer alerte
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewPv(rep.id, 'dismissed')}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-600 rounded hover:bg-slate-50 cursor-pointer"
                    >
                      Classer
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateHealthCorps}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-700" />
              Agréer une structure ou branche de santé nationale
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={hcBranch}
                onChange={(e) => setHcBranch(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                {HEALTH_BRANCHES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={hcTitle}
                onChange={(e) => setHcTitle(e.target.value)}
                placeholder="Intitulé (ex : Laboratoire Biologie Pointe-Noire)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                required
                value={hcFacility}
                onChange={(e) => setHcFacility(e.target.value)}
                placeholder="Établissement / Centre"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <select
                value={hcCity}
                onChange={(e) => setHcCity(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                {CONGO_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={hcDistrict}
                onChange={(e) => setHcDistrict(e.target.value)}
                placeholder="Quartier / Arrondissement"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="tel"
                required
                value={hcPhone}
                onChange={(e) => setHcPhone(e.target.value)}
                placeholder="Téléphone (+242 ...)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
              <input
                type="text"
                value={hcCategory}
                onChange={(e) => setHcCategory(e.target.value)}
                placeholder="Sous-spécialité (PMI, Biologie, CNTS...)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                value={hcServices}
                onChange={(e) => setHcServices(e.target.value)}
                placeholder="Actes et services assurés..."
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={hc24h}
                    onChange={(e) => setHc24h(e.target.checked)}
                  />
                  Permanence 24h/24
                </label>
                <button
                  type="submit"
                  className="h-10 px-4 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  Agréer
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Branche de santé</th>
                    <th className="py-3 px-4">Structure & Services</th>
                    <th className="py-3 px-4">Ville</th>
                    <th className="py-3 px-4">24h/24</th>
                    <th className="py-3 px-4">Agrément</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {data.healthCorps.map((member) => (
                    <tr key={member.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 text-xs">
                        <div className="font-semibold text-emerald-700">{member.branchName}</div>
                        <div className="text-slate-500">{member.category}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{member.titleOrRole}</div>
                        <div className="text-xs text-slate-500">
                          {member.facilityName} · {member.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {member.city} · {member.district}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleHealthCorps(member, 'available24h', !member.available24h)
                          }
                          className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                            member.available24h
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {member.available24h ? '24h/24' : 'Jour'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleHealthCorps(
                              member,
                              'isVerifiedByMinistry',
                              !member.isVerifiedByMinistry
                            )
                          }
                          className={`px-2.5 py-1 text-xs font-medium rounded border flex items-center gap-1 cursor-pointer ${
                            member.isVerifiedByMinistry
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-amber-700 border-amber-300'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {member.isVerifiedByMinistry ? 'Agréé MSP' : 'Suspendu'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
