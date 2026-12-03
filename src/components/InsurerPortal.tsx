import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
  X,
} from 'lucide-react';
import { apiFetch, clearApiCache, formatXaf } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  DiseaseMonthlyStat,
  Doctor,
  HealthInsurer,
  InsuranceClaim,
  Pharmacy,
} from '../types';

interface InsurerDashboardResponse {
  insurer: HealthInsurer;
  claims: InsuranceClaim[];
  doctorPreviews: Array<{
    id: number;
    rxCode: string;
    doctorId: number;
    city: string;
    pathologyCategory: string;
    prescriptionSummary: string;
    patientMaskedName: string;
    insuranceStatus: string;
    coveredAmountXaf: number;
    scannedAt: string | null;
    createdAt: string;
    doctorName: string;
    doctorSpecialty: string;
    hospitalOrClinic: string;
  }>;
  diseaseStats: {
    rows: DiseaseMonthlyStat[];
    months: Array<{ key: string; label: string }>;
    cities: string[];
    categories: string[];
    totalsByMonth: Array<{
      monthKey: string;
      monthLabel: string;
      totalCases: number;
      totalConsultations: number;
      totalPrescriptions: number;
    }>;
    totalsByDisease: Array<{
      category: string;
      diseaseName: string;
      totalCases: number;
      totalPrescriptions: number;
      avgCostXaf: number;
      alertLevel: string;
      preventionTip: string;
    }>;
  };
  metrics: {
    totalClaims: number;
    previewCount: number;
    approvedCount: number;
    totalCoveredXaf: number;
    totalCopayXaf: number;
    partnerPharmaciesCount: number;
    partnerDoctorsCount: number;
  };
}

type InsurerTab = 'previews' | 'epidemiology' | 'network';

export function InsurerPortal() {
  const { appUser, firebaseUser, signInWithGoogle, refreshProfile } = useAuth();
  const [insurers, setInsurers] = useState<HealthInsurer[]>([]);
  const [selectedInsurerId, setSelectedInsurerId] = useState<number>(1);
  const [data, setData] = useState<InsurerDashboardResponse | null>(null);
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InsurerTab>('previews');

  // Claim filtering & notes
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [claimSearch, setClaimSearch] = useState<string>('');
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  // Onboarding for signed-in non-insurer user
  const [onboardingInsurerId, setOnboardingInsurerId] = useState<number>(1);
  const [onboardingPhone, setOnboardingPhone] = useState<string>('');

  useEffect(() => {
    Promise.all([
      apiFetch<HealthInsurer[]>('/api/insurers').catch(() => []),
      apiFetch<Pharmacy[]>('/api/pharmacies').catch(() => []),
      apiFetch<Doctor[]>('/api/doctors').catch(() => []),
    ]).then(([insList, pharmList, docList]) => {
      setInsurers(insList);
      setPharmacies(pharmList);
      setDoctors(docList);
      if (appUser?.insurerId) {
        setSelectedInsurerId(appUser.insurerId);
        setOnboardingInsurerId(appUser.insurerId);
      } else if (insList[0]) {
        setSelectedInsurerId(insList[0].id);
        setOnboardingInsurerId(insList[0].id);
      }
    });
  }, [appUser?.insurerId]);

  const loadDashboard = useCallback(async () => {
    if (!appUser || (appUser.role !== 'insurer' && appUser.role !== 'admin')) return;
    setLoading(true);
    setError(null);
    try {
      const targetId = appUser.role === 'admin' ? selectedInsurerId : appUser.insurerId;
      const url = targetId
        ? `/api/insurer/dashboard?insurerId=${targetId}`
        : '/api/insurer/dashboard';
      const res = await apiFetch<InsurerDashboardResponse>(url);
      setData(res);
      const drafts: Record<number, string> = {};
      for (const c of res.claims) {
        drafts[c.id] = c.insurerNote || '';
      }
      setNoteDrafts(drafts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger le portail assureur santé.'
      );
    } finally {
      setLoading(false);
    }
  }, [appUser, selectedInsurerId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleActivateInsurer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          role: 'insurer',
          insurerId: onboardingInsurerId,
          phone: onboardingPhone || appUser?.phone || '',
        }),
      });
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation impossible.');
    }
  };

  const handleReviewClaim = async (
    claimId: number,
    status: 'pre_approved' | 'validated' | 'rejected'
  ) => {
    if (!data) return;
    setReviewingId(claimId);
    setFeedback(null);
    setError(null);
    try {
      await apiFetch(`/api/insurer/claims/${claimId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          insurerId: data.insurer.id,
          status,
          insurerNote:
            noteDrafts[claimId] ||
            (status === 'validated'
              ? 'Prise en charge tiers payant validée pour délivrance en officine.'
              : status === 'pre_approved'
              ? 'Ordonnance médicale pré-approuvée avant passage en pharmacie.'
              : 'Dossier refusé — hors plafond ou produit non couvert.'),
        }),
      });
      setFeedback(
        status === 'validated'
          ? 'Prise en charge tiers payant validée et notifiée à l’officine.'
          : status === 'pre_approved'
          ? 'Ordonnance pré-approuvée : le patient et la pharmacie voient l’accord préalable.'
          : 'Dossier refusé avec notification enregistrée.'
      );
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la décision assureur.');
    } finally {
      setReviewingId(null);
    }
  };

  const filteredClaims = useMemo(() => {
    if (!data) return [];
    const q = claimSearch.trim().toLowerCase();
    return data.claims.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.rxCode.toLowerCase().includes(q) ||
        c.pathologyCategory.toLowerCase().includes(q) ||
        c.medicationsSummary.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.doctorName || '').toLowerCase().includes(q)
      );
    });
  }, [data, statusFilter, claimSearch]);

  if (!firebaseUser) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 bg-white border border-slate-200 rounded-xl overflow-hidden items-stretch">
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center space-y-5">
          <p className="text-xs font-medium text-emerald-700">
            Portail Assurances Santé du Congo · Tiers Payant & Aperçu Ordonnances
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Visualisez en avant-première les ordonnances prescrites par les médecins.
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
            NSIA Santé, AGC, ARC, Ascoma, CAMU et CNSS accèdent à l’aperçu numérique des
            prescriptions dès leur émission médicale, accordent le tiers payant avant le scan en
            pharmacie et suivent l’évolution mensuelle des pathologies au Congo.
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
            src="/src/assets/images/teleconsultation_doctor_congo_1796207802948.jpg"
            alt="Coordination entre médecins prescripteurs, pharmacies et assurances santé du Congo"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>
    );
  }

  if (appUser && appUser.role !== 'insurer' && appUser.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-5">
        <div>
          <p className="text-xs font-medium text-emerald-700">Rattachement Organisme Assureur</p>
          <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
            Activer votre espace Assurance Santé
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Sélectionnez l’organisme d’assurance maladie ou la mutuelle que vous représentez pour
            recevoir l’aperçu des ordonnances et valider les dossiers de tiers payant.
          </p>
        </div>

        <form onSubmit={handleActivateInsurer} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Assurance / Mutuelle rattachée
            </label>
            <select
              value={onboardingInsurerId}
              onChange={(e) => setOnboardingInsurerId(Number(e.target.value))}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            >
              {insurers.map((ins) => (
                <option key={ins.id} value={ins.id}>
                  {ins.name} ({ins.coverageRatePercent}% tiers payant · {ins.city})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Ligne directe médecin-conseil / gestionnaire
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
            Accéder au portail assureur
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
            Espace Assurance Santé · {data?.insurer.insurerType ?? 'Organisme conventionné'} ·{' '}
            {data?.insurer.city ?? 'Congo'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            {data?.insurer.name ?? 'Portail Tiers Payant & Aperçu Ordonnances'}
          </h1>
          {data && (
            <p className="text-xs text-slate-500 mt-1">
              Taux de couverture :{' '}
              <strong className="text-slate-900 font-mono-tabular">
                {data.insurer.coverageRatePercent}%
              </strong>{' '}
              · Plafond annuel :{' '}
              <strong className="text-slate-900 font-mono-tabular">
                {formatXaf(data.insurer.annualCeilingXaf)}
              </strong>{' '}
              · {data.insurer.coveredServices}
            </p>
          )}
        </div>

        {appUser?.role === 'admin' && insurers.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-600 whitespace-nowrap">Assureur supervisé :</label>
            <select
              value={selectedInsurerId}
              onChange={(e) => setSelectedInsurerId(Number(e.target.value))}
              className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-900"
            >
              {insurers.map((ins) => (
                <option key={ins.id} value={ins.id}>
                  {ins.shortName} — {ins.name}
                </option>
              ))}
            </select>
          </div>
        )}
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
            <p className="text-xs text-slate-500">Ordonnances en aperçu</p>
            <p className="font-mono-tabular text-2xl font-semibold text-amber-700 mt-1">
              {data.metrics.previewCount}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              Sur {data.metrics.totalClaims} dossier(s) transmis
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Dossiers validés / pré-accordés</p>
            <p className="font-mono-tabular text-2xl font-semibold text-emerald-700 mt-1">
              {data.metrics.approvedCount}
            </p>
            <p className="text-xs text-slate-500 mt-1">Prêts pour délivrance en pharmacie</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Part prise en charge (FCFA)</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {formatXaf(data.metrics.totalCoveredXaf)}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              Ticket modérateur : {formatXaf(data.metrics.totalCopayXaf)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Officines conventionnées</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {data.metrics.partnerPharmaciesCount}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              {data.metrics.partnerDoctorsCount} médecins prescripteurs
            </p>
          </div>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full lg:w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('previews')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'previews'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Aperçu des Ordonnances & Tiers Payant ({data?.claims.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('epidemiology')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'epidemiology'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          Statistiques Maladies & Coûts Mensuels
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('network')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'network'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          Officines & Médecins Conventionnés
        </button>
      </div>

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Chargement des dossiers de prise en charge...
        </div>
      ) : activeTab === 'previews' ? (
        <div className="space-y-6">
          {/* Claims & Doctor Prescriptions Preview List */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Premier aperçu des ordonnances prescrites & dépôts officinaux
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Les identités patients et numéros de carte sont anonymisés ; vérifiez les
                  médicaments prescrits avant validation du tiers payant en pharmacie.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={claimSearch}
                    onChange={(e) => setClaimSearch(e.target.value)}
                    placeholder="Code RX-CG, pathologie, médecin..."
                    className="h-9 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="ALL">Tous les statuts</option>
                  <option value="preview">En aperçu (nouveau)</option>
                  <option value="pre_approved">Pré-approuvé</option>
                  <option value="validated">Validé tiers payant</option>
                  <option value="rejected">Refusé</option>
                </select>
              </div>
            </div>

            {filteredClaims.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                Aucun dossier correspondant aux filtres sélectionnés.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredClaims.map((claim) => (
                  <div key={claim.id} className="p-5 sm:p-6 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500 font-mono-tabular">
                          <strong className="text-slate-900">{claim.rxCode}</strong> ·{' '}
                          {claim.sourceType} · {claim.city} · Carte{' '}
                          {claim.memberNumberMasked || 'N/A'}
                        </p>
                        <h3 className="font-display text-base font-semibold text-slate-900">
                          {claim.pathologyCategory} — Assuré {claim.patientMaskedName}
                        </h3>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          <strong>Prescription :</strong> {claim.medicationsSummary}
                        </p>
                        <p className="text-xs text-slate-500">
                          {claim.doctorName ? `Prescripteur : ${claim.doctorName}` : ''}
                          {claim.pharmacyName ? ` · Officine : ${claim.pharmacyName}` : ''}
                          {claim.reviewedBy ? ` · Traité par ${claim.reviewedBy}` : ''}
                        </p>
                      </div>

                      <div className="text-left lg:text-right space-y-1 shrink-0">
                        <span
                          className={`inline-block text-xs font-semibold ${
                            claim.status === 'validated'
                              ? 'text-emerald-700'
                              : claim.status === 'pre_approved'
                              ? 'text-sky-700'
                              : claim.status === 'rejected'
                              ? 'text-red-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {claim.status === 'validated'
                            ? 'Tiers payant validé'
                            : claim.status === 'pre_approved'
                            ? 'Pré-approuvé'
                            : claim.status === 'rejected'
                            ? 'Refusé'
                            : 'Aperçu médical reçu'}
                        </span>
                        <p className="font-mono-tabular text-xs text-slate-700">
                          Total : <strong>{formatXaf(claim.totalAmountXaf)}</strong>
                        </p>
                        <p className="font-mono-tabular text-xs text-emerald-700 font-semibold">
                          Part assureur ({claim.coverageRatePercent}%) :{' '}
                          {formatXaf(claim.coveredAmountXaf)}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-slate-500">
                          Reste à charge patient : {formatXaf(claim.patientCopayXaf)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={noteDrafts[claim.id] ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [claim.id]: e.target.value }))
                        }
                        placeholder="Observation médecin-conseil / motif d’accord tiers payant..."
                        className="flex-1 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewingId === claim.id}
                          onClick={() => handleReviewClaim(claim.id, 'pre_approved')}
                          className="h-9 px-3 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700" />
                          Pré-approuver
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === claim.id}
                          onClick={() => handleReviewClaim(claim.id, 'validated')}
                          className="h-9 px-3.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Valider tiers payant
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === claim.id}
                          onClick={() => handleReviewClaim(claim.id, 'rejected')}
                          className="h-9 px-3 text-xs font-medium border border-slate-200 bg-white text-red-700 rounded-lg hover:bg-red-50 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          Refuser
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Direct Doctor Teleconsultations Previews Feed */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-emerald-700" />
                Flux direct des téléconsultations & ordonnances numériques émises
              </h2>
            </div>
            {data.doctorPreviews.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                Aucune téléconsultation associée à cet assureur pour le moment.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.doctorPreviews.map((dp) => (
                  <div
                    key={dp.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <p className="font-mono-tabular text-slate-500">
                        <strong className="text-slate-900">{dp.rxCode}</strong> · {dp.city} ·{' '}
                        {dp.doctorName} ({dp.hospitalOrClinic})
                      </p>
                      <p className="text-slate-800 font-medium">
                        {dp.pathologyCategory} · Assuré {dp.patientMaskedName}
                      </p>
                      <p className="text-slate-600">
                        {dp.prescriptionSummary || 'Consultation enregistrée · Ordonnance en cours de rédaction'}
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0 space-y-1">
                      <p className="font-mono-tabular font-semibold text-emerald-700">
                        Couvert : {formatXaf(dp.coveredAmountXaf)}
                      </p>
                      <p className="text-slate-500">
                        {dp.scannedAt
                          ? `Scannée en pharmacie (${new Date(dp.scannedAt).toLocaleDateString('fr-FR')})`
                          : 'Pas encore scannée au comptoir'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'epidemiology' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Évolution mensuelle des dossiers & pathologies (Congo)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Volume consolidé pour anticiper les réserves de remboursement par période
              </p>
            </div>
            <div className="space-y-3">
              {(() => {
                const maxVal = Math.max(
                  1,
                  ...data.diseaseStats.totalsByMonth.map((m) => m.totalCases)
                );
                return data.diseaseStats.totalsByMonth.map((m) => {
                  const pct = Math.round((m.totalCases / maxVal) * 100);
                  return (
                    <div key={m.monthKey} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-900">{m.monthLabel}</span>
                        <span className="font-mono-tabular text-slate-600">
                          <strong className="text-slate-900">{m.totalCases}</strong> cas ·{' '}
                          {m.totalPrescriptions} ordonnances
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-700 rounded-full"
                          style={{ width: `${Math.max(5, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Pathologies dominantes & coût moyen des ordonnances
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Indicateur de sinistralité par pathologie sur l’ensemble des villes
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {data.diseaseStats.totalsByDisease.map((d) => (
                <div key={d.category} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{d.diseaseName}</p>
                    <p className="text-slate-500 mt-0.5">{d.preventionTip}</p>
                  </div>
                  <div className="text-right font-mono-tabular shrink-0">
                    <p className="font-semibold text-slate-900">{d.totalCases} cas</p>
                    <p className="text-emerald-700">Coût moy. {formatXaf(d.avgCostXaf)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Officines équipées du scanner d’ordonnances ({pharmacies.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {pharmacies.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{p.name}</p>
                    <p className="text-slate-500">
                      {p.city} · {p.district} · {p.dutyHours}
                    </p>
                  </div>
                  <a
                    href={`tel:${p.phone.replace(/\s+/g, '')}`}
                    className="font-mono-tabular text-emerald-700 hover:underline flex items-center gap-1 whitespace-nowrap"
                  >
                    <Phone className="w-3 h-3" />
                    {p.phone}
                  </a>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Médecins prescripteurs connectés ({doctors.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {doctors.map((d) => (
                <div key={d.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{d.fullName}</p>
                    <p className="text-slate-500">
                      {d.category} · {d.specialty} · {d.hospitalOrClinic} ({d.city})
                    </p>
                  </div>
                  <span className="font-mono-tabular font-semibold text-slate-800 whitespace-nowrap">
                    {formatXaf(d.consultationFeeXaf)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
