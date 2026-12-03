import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Pill,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { apiFetch, cachedApiFetch, clearApiCache, formatXaf } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  ClinicalProtocol,
  Doctor,
  EpidemicAlert,
  MedicationSearchHit,
  MedicalConsultation,
} from '../types';

interface DoctorDashboardData {
  doctor: Doctor;
  consultations: MedicalConsultation[];
  cityInventorySnapshot: MedicationSearchHit[];
  localEpidemics: EpidemicAlert[];
  localDiseaseStats: {
    totalsByDisease: Array<{
      category: string;
      diseaseName: string;
      totalCases: number;
      alertLevel: string;
    }>;
  };
  clinicalProtocols: ClinicalProtocol[];
  metrics: {
    totalConsultations: number;
    pendingCount: number;
    completedCount: number;
    prescriptionsIssuedCount: number;
  };
}

const PATHOLOGY_CATEGORIES = [
  'Paludisme',
  'Infections respiratoires & Asthme',
  'Hypertension & Cardiologie',
  'Affections pédiatriques & Fièvres',
  'Diabète & Endocrinologie',
  'Gastro-entérite & Diarrhées',
];

export function DoctorPortal() {
  const { appUser, firebaseUser, signInWithGoogle, refreshProfile } = useAuth();
  const [doctorsList, setDoctorsList] = useState<Doctor[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(1);
  const [data, setData] = useState<DoctorDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tab, setTab] = useState<'consultations' | 'protocols' | 'vigilance'>('consultations');

  const [drafts, setDrafts] = useState<
    Record<
      number,
      {
        status: string;
        pathologyCategory: string;
        doctorNotes: string;
        prescriptionSummary: string;
      }
    >
  >({});

  // Quick medical pharmacovigilance form
  const [pvMed, setPvMed] = useState('');
  const [pvBatch, setPvBatch] = useState('');
  const [pvSeverity, setPvSeverity] = useState('Modéré');
  const [pvDesc, setPvDesc] = useState('');
  const [pvSubmitting, setPvSubmitting] = useState(false);

  useEffect(() => {
    cachedApiFetch<Doctor[]>('/api/doctors')
      .then((res) => setDoctorsList(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (appUser?.doctorId) {
      setSelectedDoctorId(appUser.doctorId);
    }
  }, [appUser?.doctorId]);

  const isAuthorized = appUser?.role === 'doctor' || appUser?.role === 'admin';

  const loadDashboard = useCallback(async () => {
    if (!isAuthorized) return;
    if (appUser?.role === 'doctor' && !appUser.doctorId) return;
    setLoading(true);
    setError(null);
    try {
      const targetId = appUser?.role === 'admin' ? selectedDoctorId : appUser?.doctorId;
      const res = await apiFetch<DoctorDashboardData>(`/api/doctor/dashboard?doctorId=${targetId}`);
      setData(res);
      setDrafts(
        Object.fromEntries(
          res.consultations.map((c) => [
            c.id,
            {
              status: c.status,
              pathologyCategory: c.pathologyCategory || 'Paludisme',
              doctorNotes: c.doctorNotes || '',
              prescriptionSummary: c.prescriptionSummary || '',
            },
          ])
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du poste médical.');
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, appUser?.role, appUser?.doctorId, selectedDoctorId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSaveConsultation = async (consultationId: number) => {
    const draft = drafts[consultationId];
    if (!draft) return;
    setFeedback(null);
    setError(null);
    try {
      const targetId = appUser?.role === 'admin' ? selectedDoctorId : appUser?.doctorId;
      const updated = await apiFetch<MedicalConsultation>(
        `/api/doctor/consultations/${consultationId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            doctorId: targetId,
            status: draft.status,
            pathologyCategory: draft.pathologyCategory,
            doctorNotes: draft.doctorNotes,
            prescriptionSummary: draft.prescriptionSummary,
          }),
        }
      );
      setFeedback(
        `Consultation mise à jour. Ordonnance ${updated.rxCode || 'numérique'} transmise au patient${
          updated.insurerId ? ' et en aperçu à son assurance santé' : ''
        }.`
      );
      clearApiCache();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  };

  const handleOnboardDoctor = async (docId: number) => {
    setError(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ role: 'doctor', doctorId: docId }),
      });
      await refreshProfile();
      setFeedback('Profil médecin activé sur votre poste.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’activation.');
    }
  };

  const handleApplyProtocolToFirstPending = (protocol: ClinicalProtocol) => {
    if (!data || data.consultations.length === 0) {
      setFeedback(`Protocole copié en référence : ${protocol.firstLinePrescription}`);
      return;
    }
    const target =
      data.consultations.find((c) => c.status === 'pending' || c.status === 'confirmed') ||
      data.consultations[0];
    setDrafts((prev) => ({
      ...prev,
      [target.id]: {
        ...(prev[target.id] ?? {
          status: 'completed',
          pathologyCategory: protocol.pathologyCategory,
          doctorNotes: '',
          prescriptionSummary: '',
        }),
        pathologyCategory: protocol.pathologyCategory,
        doctorNotes:
          prev[target.id]?.doctorNotes ||
          `Protocole ${protocol.ministryReference} appliqué (${protocol.dosageGuidance})`,
        prescriptionSummary: protocol.firstLinePrescription,
        status: 'completed',
      },
    }));
    setTab('consultations');
    setFeedback(
      `Protocole « ${protocol.title} » pré-rempli dans l’ordonnance de ${target.patientName}.`
    );
  };

  const handleSubmitDoctorPv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setPvSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      const created = await apiFetch<{ ticketCode: string }>('/api/pharmacovigilance', {
        method: 'POST',
        body: JSON.stringify({
          reporterType: 'Médecin',
          reporterName: data.doctor.fullName,
          reporterPhone: data.doctor.phone,
          city: data.doctor.city,
          pharmacyOrSource: data.doctor.hospitalOrClinic,
          medicationName: pvMed,
          batchNumber: pvBatch,
          severity: pvSeverity,
          description: pvDesc,
        }),
      });
      setPvMed('');
      setPvBatch('');
      setPvDesc('');
      setFeedback(
        `Signalement médical transmis au Ministère de la Santé (Ticket ${created.ticketCode}).`
      );
      clearApiCache();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’envoi au Ministère.');
    } finally {
      setPvSubmitting(false);
    }
  };

  if (!firebaseUser) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <p className="text-xs font-semibold text-emerald-700">
          Espace Praticien · Médecins de Garde, Généralistes & Spécialistes
        </p>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Poste Médical, Ordonnances RX-CG & Protocoles Congo
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Connectez-vous pour gérer vos téléconsultations et visites à domicile, consulter les
          stocks réels des officines de votre ville avant de prescrire, et émettre vos ordonnances
          numériques vers les patients et assurances.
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
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <div className="flex items-center gap-2 text-amber-700 text-sm font-semibold">
          <ShieldAlert className="w-4 h-4" />
          Activer votre poste médecin
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Votre compte ({appUser.email}) est actuellement en mode <strong>{appUser.role}</strong>.
          Sélectionnez votre fiche praticien pour accéder à l’espace médical :
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(Number(e.target.value))}
            className="flex-1 h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
          >
            {doctorsList.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName} — {d.specialty} ({d.city})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleOnboardDoctor(selectedDoctorId)}
            className="h-10 px-4 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
          >
            Ouvrir mon poste médecin
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-700">
            Corps Médical du Congo · {data?.doctor.hospitalOrClinic || 'Poste Médical'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            {data?.doctor.fullName || 'Espace Médecin & Prescriptions Numériques'}
          </h1>
          {data && (
            <p className="text-xs text-slate-500 mt-1">
              {data.doctor.category} · {data.doctor.specialty} · {data.doctor.city} (
              {data.doctor.dutyHours})
            </p>
          )}
        </div>

        {appUser?.role === 'admin' && doctorsList.length > 0 && (
          <select
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(Number(e.target.value))}
            className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
          >
            {doctorsList.map((d) => (
              <option key={d.id} value={d.id}>
                Supervision : {d.fullName} ({d.city})
              </option>
            ))}
          </select>
        )}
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
            <p className="text-xs text-slate-500">Consultations reçues</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {data.metrics.totalConsultations}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">À prendre en charge</p>
            <p className="font-mono-tabular text-2xl font-bold text-amber-700 mt-1">
              {data.metrics.pendingCount}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Ordonnances RX-CG émises</p>
            <p className="font-mono-tabular text-2xl font-bold text-emerald-700 mt-1">
              {data.metrics.prescriptionsIssuedCount}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Alertes épidémiques ({data.doctor.city})</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {data.localEpidemics.filter((e) => e.status === 'active').length}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('consultations')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'consultations'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Stethoscope className="w-3.5 h-3.5" />
          Téléconsultations &amp; Ordonnances
        </button>
        <button
          type="button"
          onClick={() => setTab('protocols')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'protocols'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Protocoles Congo &amp; Stocks Pharmacie
        </button>
        <button
          type="button"
          onClick={() => setTab('vigilance')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'vigilance'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          Veille locale &amp; Pharmacovigilance
        </button>
      </div>

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Chargement du poste médical...
        </div>
      ) : tab === 'consultations' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              File active des patients &amp; émission d’ordonnance numérique
            </h2>
            <span className="font-mono-tabular text-xs text-slate-500">
              {data.consultations.length} dossier(s)
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {data.consultations.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">
                Aucune téléconsultation assignée à ce praticien pour le moment.
              </p>
            ) : (
              data.consultations.map((c) => {
                const draft = drafts[c.id] ?? {
                  status: c.status,
                  pathologyCategory: c.pathologyCategory || 'Paludisme',
                  doctorNotes: c.doctorNotes || '',
                  prescriptionSummary: c.prescriptionSummary || '',
                };
                return (
                  <div key={c.id} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500 font-mono-tabular">
                          {c.rxCode || c.paymentRef} · {c.city} ({c.district || 'Centre'}) ·{' '}
                          {c.consultationMode} · {c.urgencyLevel}
                        </p>
                        <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                          Patient : {c.patientName} ({c.patientPhone})
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-700 mt-1">
                          <strong>Symptômes :</strong> {c.symptoms}
                        </p>
                        {c.insurerName && (
                          <p className="text-xs text-emerald-700 font-medium mt-1">
                            Assurance : {c.insurerName} · Part couverte estimée{' '}
                            {formatXaf(c.coveredAmountXaf ?? 0)}
                          </p>
                        )}
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-slate-900">
                        {formatXaf(c.feeXaf)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...draft, status: e.target.value },
                          }))
                        }
                        className="md:col-span-2 h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      >
                        <option value="pending">En attente</option>
                        <option value="confirmed">Confirmée</option>
                        <option value="in_progress">En cours</option>
                        <option value="completed">Terminée</option>
                        <option value="cancelled">Annulée</option>
                      </select>

                      <select
                        value={draft.pathologyCategory}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...draft, pathologyCategory: e.target.value },
                          }))
                        }
                        className="md:col-span-3 h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      >
                        {PATHOLOGY_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={draft.doctorNotes}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...draft, doctorNotes: e.target.value },
                          }))
                        }
                        placeholder="Compte-rendu clinique..."
                        className="md:col-span-3 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      />

                      <input
                        type="text"
                        value={draft.prescriptionSummary}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...draft, prescriptionSummary: e.target.value },
                          }))
                        }
                        placeholder="Ordonnance numérique (médicaments & posologie)"
                        className="md:col-span-3 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      />

                      <button
                        type="button"
                        onClick={() => handleSaveConsultation(c.id)}
                        className="md:col-span-1 h-9 px-3 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer flex items-center justify-center gap-1"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        OK
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : tab === 'protocols' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-700" />
              Protocoles Thérapeutiques Nationaux (Ministère de la Santé / PNLP)
            </h2>
            {data.clinicalProtocols.map((prot) => (
              <div
                key={prot.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-700">{prot.ministryReference}</span>
                  <span className="text-slate-500">{prot.pathologyCategory}</span>
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">{prot.title}</h3>
                <p className="text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <strong>1ère intention :</strong> {prot.firstLinePrescription}
                </p>
                <p className="text-xs text-slate-600">{prot.dosageGuidance}</p>
                <p className="text-xs text-amber-800">
                  <strong>Précautions :</strong> {prot.contraindications}
                </p>
                <button
                  type="button"
                  onClick={() => handleApplyProtocolToFirstPending(prot)}
                  className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  Pré-remplir dans une ordonnance active
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <Pill className="w-4 h-4 text-emerald-700" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Stocks disponibles à {data.doctor.city}
              </h2>
            </div>
            <div className="divide-y divide-slate-100 text-xs max-h-[600px] overflow-y-auto">
              {data.cityInventorySnapshot.map((item) => (
                <div
                  key={item.inventoryId}
                  className="px-5 py-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{item.medicationName}</p>
                    <p className="text-slate-500 truncate">
                      {item.pharmacyName} {item.isOnDuty ? '· De garde' : ''}
                    </p>
                  </div>
                  <div className="text-right font-mono-tabular shrink-0">
                    <p className="font-semibold text-emerald-700">{item.quantity} b.</p>
                    <p className="text-slate-500">{formatXaf(item.priceXaf)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Signaler un effet indésirable ou lot suspect au Ministère
            </h2>
            <form onSubmit={handleSubmitDoctorPv} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={pvMed}
                  onChange={(e) => setPvMed(e.target.value)}
                  placeholder="Médicament suspecté"
                  className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                />
                <input
                  type="text"
                  value={pvBatch}
                  onChange={(e) => setPvBatch(e.target.value)}
                  placeholder="Numéro de lot (si connu)"
                  className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <select
                value={pvSeverity}
                onChange={(e) => setPvSeverity(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Faible">Effet indésirable léger</option>
                <option value="Modéré">Effet indésirable modéré</option>
                <option value="Grave / Lot suspect">Effet grave ou suspiscion de faux lot</option>
              </select>
              <textarea
                rows={3}
                required
                value={pvDesc}
                onChange={(e) => setPvDesc(e.target.value)}
                placeholder="Observation clinique anonymisée, évolution et suspicion..."
                className="w-full p-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="submit"
                disabled={pvSubmitting}
                className="h-10 px-4 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
              >
                {pvSubmitting ? 'Transmission...' : 'Transmettre au Ministère (DPM)'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Pathologies & alertes épidémiques à {data.doctor.city}
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {data.localEpidemics.map((ep) => (
                <div key={ep.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{ep.diseaseName}</span>
                    <span className="font-semibold text-amber-700">{ep.alertLevel}</span>
                  </div>
                  <p className="text-slate-600">{ep.preventiveMeasures}</p>
                </div>
              ))}
              {data.localDiseaseStats.totalsByDisease.map((d) => (
                <div
                  key={d.category}
                  className="py-2.5 flex items-center justify-between text-xs"
                >
                  <span className="text-slate-700">{d.diseaseName}</span>
                  <span className="font-mono-tabular font-semibold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {d.totalCases} cas ce mois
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
