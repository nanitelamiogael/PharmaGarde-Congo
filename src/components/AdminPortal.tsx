import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarCheck,
  Check,
  Megaphone,
  ShieldAlert,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, clearApiCache, formatXaf } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  AppUser,
  CustomerRequest,
  Doctor,
  DutyCalendar,
  DutyShift,
  HealthInsurer,
  InsuranceClaim,
  MedicalConsultation,
  Pharmacy,
} from '../types';

interface AdminOverview {
  pharmacies: Pharmacy[];
  shifts: DutyShift[];
  calendars: DutyCalendar[];
  users: AppUser[];
  recentRequests: CustomerRequest[];
  insurers?: HealthInsurer[];
  recentClaims?: InsuranceClaim[];
  metrics: {
    totalPharmacies: number;
    verifiedPharmacies: number;
    onDutyPharmacies: number;
    pendingShifts: number;
    publishedCalendars: number;
    totalStockEntries: number;
    totalUsers: number;
    totalInsurers?: number;
    totalClaims?: number;
  };
}

export function AdminPortal() {
  const { appUser, firebaseUser, signInWithGoogle } = useAuth();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tab, setTab] = useState<
    'shifts' | 'pharmacies' | 'calendars' | 'consultations' | 'supervision'
  >('shifts');
  const [consultations, setConsultations] = useState<MedicalConsultation[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [consultDrafts, setConsultDrafts] = useState<
    Record<number, { status: string; doctorNotes: string; prescriptionSummary: string }>
  >({});

  // New doctor form
  const [dName, setDName] = useState('');
  const [dCategory, setDCategory] = useState('Médecin de garde');
  const [dSpecialty, setDSpecialty] = useState('Médecine d’urgence & Garde');
  const [dCity, setDCity] = useState('Brazzaville');
  const [dDistrict, setDDistrict] = useState('');
  const [dHospital, setDHospital] = useState('');
  const [dPhone, setDPhone] = useState('+242 06 ');
  const [dFee, setDFee] = useState(10000);
  const [dHomeFee, setDHomeFee] = useState(20000);
  const [dHomeVisit, setDHomeVisit] = useState(true);

  // New pharmacy form
  const [pName, setPName] = useState('');
  const [pCity, setPCity] = useState('Brazzaville');
  const [pDistrict, setPDistrict] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pPhone, setPPhone] = useState('+242 06 ');
  const [pLat, setPLat] = useState(-4.265);
  const [pLng, setPLng] = useState(15.278);

  // New calendar form
  const [cTitle, setCTitle] = useState('');
  const [cCity, setCCity] = useState('Brazzaville');
  const [cPeriod, setCPeriod] = useState('08 Déc – 14 Déc 2026');
  const [cStart, setCStart] = useState('2026-12-08');
  const [cEnd, setCEnd] = useState('2026-12-14');
  const [cSummary, setCSummary] = useState('');

  // Official public notice form
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [sendingNotice, setSendingNotice] = useState(false);

  const loadOverview = useCallback(async () => {
    if (appUser?.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const [res, consultRes, docRes] = await Promise.all([
        apiFetch<AdminOverview>('/api/admin/overview'),
        apiFetch<{ consultations?: MedicalConsultation[] } | MedicalConsultation[]>(
          '/api/admin/consultations'
        ).catch(() => []),
        apiFetch<Doctor[]>('/api/doctors').catch(() => []),
      ]);
      const consultList = Array.isArray(consultRes)
        ? consultRes
        : consultRes.consultations || [];
      setOverview(res);
      setConsultations(consultList);
      setDoctors(docRes);
      setConsultDrafts(
        Object.fromEntries(
          consultList.map((c) => [
            c.id,
            {
              status: c.status,
              doctorNotes: c.doctorNotes || '',
              prescriptionSummary: c.prescriptionSummary || '',
            },
          ])
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [appUser?.role]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleValidateShift = async (shiftId: number, status: 'approved' | 'rejected') => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/shifts/${shiftId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback(
        status === 'approved'
          ? 'Tour de garde validé et officine activée en garde sur la carte.'
          : 'Déclaration de garde refusée.'
      );
      clearApiCache();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de validation.');
    }
  };

  const handleTogglePharmacy = async (
    pharmacy: Pharmacy,
    field: 'isOnDuty' | 'isVerified',
    value: boolean
  ) => {
    try {
      await apiFetch(`/api/admin/pharmacies/${pharmacy.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value }),
      });
      setFeedback(`Statut de ${pharmacy.name} mis à jour.`);
      clearApiCache();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  };

  const handleCreatePharmacy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/pharmacies', {
        method: 'POST',
        body: JSON.stringify({
          name: pName,
          city: pCity,
          district: pDistrict,
          address: pAddress,
          phone: pPhone,
          latitude: pLat,
          longitude: pLng,
          isOnDuty: false,
          dutyHours: '07h30 - 20h00',
        }),
      });
      setPName('');
      setPDistrict('');
      setPAddress('');
      setFeedback('Nouvelle pharmacie ajoutée et vérifiée.');
      clearApiCache();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de création.');
    }
  };

  const handlePublishCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/calendars', {
        method: 'POST',
        body: JSON.stringify({
          title: cTitle,
          city: cCity,
          periodLabel: cPeriod,
          startDate: cStart,
          endDate: cEnd,
          summary: cSummary,
        }),
      });
      setCTitle('');
      setCSummary('');
      setFeedback('Calendrier officiel publié et notifié aux citoyens.');
      clearApiCache();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de publication.');
    }
  };

  const handleSendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingNotice(true);
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/api/admin/notices', {
        method: 'POST',
        body: JSON.stringify({
          title: noticeTitle,
          message: noticeMessage,
        }),
      });
      setNoticeTitle('');
      setNoticeMessage('');
      clearApiCache();
      setFeedback('Alerte sanitaire officielle publiée sur la page d’accueil.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la publication de l’alerte.');
    } finally {
      setSendingNotice(false);
    }
  };

  const handleUpdateUserRole = async (
    userId: number,
    role: string,
    pharmacyId: number | null,
    insurerId: number | null = null
  ) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role, pharmacyId, insurerId }),
      });
      setFeedback('Rôle utilisateur mis à jour.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    }
  };

  const handleSaveConsultation = async (consultationId: number) => {
    const draft = consultDrafts[consultationId];
    if (!draft) return;
    setFeedback(null);
    setError(null);
    try {
      await apiFetch(`/api/admin/consultations/${consultationId}`, {
        method: 'PATCH',
        body: JSON.stringify(draft),
      });
      setFeedback('Téléconsultation mise à jour et patient notifié.');
      clearApiCache();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    }
  };

  const handleToggleDoctor = async (
    doctor: Doctor,
    field: 'isOnDuty' | 'isAvailableOnline',
    value: boolean
  ) => {
    try {
      await apiFetch(`/api/admin/doctors/${doctor.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value }),
      });
      setFeedback(`Disponibilité de ${doctor.fullName} mise à jour.`);
      clearApiCache();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour du praticien.');
    }
  };

  const handleCreateDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/doctors', {
        method: 'POST',
        body: JSON.stringify({
          fullName: dName,
          category: dCategory,
          specialty: dSpecialty,
          city: dCity,
          district: dDistrict,
          hospitalOrClinic: dHospital,
          phone: dPhone,
          consultationFeeXaf: dFee,
          homeVisitAvailable: dHomeVisit,
          homeVisitFeeXaf: dHomeVisit ? dHomeFee : 0,
          isOnDuty: dCategory === 'Médecin de garde',
        }),
      });
      setDName('');
      setDDistrict('');
      setDHospital('');
      setFeedback('Nouveau médecin ajouté au répertoire de téléconsultation.');
      clearApiCache();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de création du médecin.');
    }
  };

  if (!firebaseUser) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-4">
        <p className="text-xs font-medium text-emerald-700">Administration Nationale</p>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Supervision & Validation Sanitaire
        </h1>
        <p className="text-sm text-slate-600">
          Connectez-vous avec votre compte administrateur autorisé pour gérer les officines,
          valider les gardes et publier les calendriers officiels.
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          className="px-5 py-2.5 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          Se connecter avec Google
        </button>
      </div>
    );
  }

  if (appUser && appUser.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-3">
        <div className="flex items-center gap-2 text-amber-700 text-sm font-semibold">
          <ShieldAlert className="w-4 h-4" />
          Accès réservé à l’administration
        </div>
        <p className="text-sm text-slate-600">
          Votre compte ({appUser.email}) dispose actuellement du rôle <strong>{appUser.role}</strong>.
          Contactez l’administrateur de la plateforme pour obtenir des droits de supervision.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-medium text-emerald-700">
          Direction & Ordre des Pharmaciens · Supervision Nationale
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
          Administration de la plateforme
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

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Pharmacies enregistrées</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {overview.metrics.totalPharmacies}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              {overview.metrics.verifiedPharmacies} vérifiée(s)
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Officines de garde</p>
            <p className="font-mono-tabular text-2xl font-semibold text-emerald-700 mt-1">
              {overview.metrics.onDutyPharmacies}
            </p>
            <p className="text-xs text-slate-500 mt-1">Actives sur la carte publique</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Gardes à valider</p>
            <p className="font-mono-tabular text-2xl font-semibold text-amber-700 mt-1">
              {overview.metrics.pendingShifts}
            </p>
            <p className="text-xs text-slate-500 mt-1">Déclarations en attente</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Calendriers & comptes</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {overview.metrics.publishedCalendars} / {overview.metrics.totalUsers}
            </p>
            <p className="text-xs text-slate-500 mt-1">Calendriers publiés · Utilisateurs</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('shifts')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'shifts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CalendarCheck className="w-3.5 h-3.5" />
          Valider les gardes ({overview?.metrics.pendingShifts ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('pharmacies')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'pharmacies'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          Gérer les pharmacies
        </button>
        <button
          type="button"
          onClick={() => setTab('calendars')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'calendars'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Publier les calendriers
        </button>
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
          Téléconsultations & Médecins ({consultations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('supervision')}
          className={`px-4 py-2 text-xs font-medium rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'supervision'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Comptes & Activité
        </button>
      </div>

      {loading || !overview ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Chargement des données de supervision...
        </div>
      ) : tab === 'shifts' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Validation des déclarations de garde
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {overview.shifts.map((shift) => (
              <div
                key={shift.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-slate-500">
                    {shift.city} · {shift.district} ·{' '}
                    <span className="font-mono-tabular">
                      {shift.startDate} → {shift.endDate}
                    </span>
                  </p>
                  <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                    {shift.pharmacyName} — {shift.shiftType}
                  </h3>
                  {shift.notes && <p className="text-xs text-slate-600 mt-1">{shift.notes}</p>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {shift.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleValidateShift(shift.id, 'approved')}
                        className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Valider
                      </button>
                      <button
                        type="button"
                        onClick={() => handleValidateShift(shift.id, 'rejected')}
                        className="px-3.5 py-2 text-xs font-semibold border border-slate-200 bg-white text-red-700 rounded-lg hover:bg-red-50 flex items-center gap-1.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Refuser
                      </button>
                    </>
                  ) : (
                    <span
                      className={`text-xs font-semibold ${
                        shift.status === 'approved' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {shift.status === 'approved' ? 'Validée' : 'Refusée'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'pharmacies' ? (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Répertoire national des pharmacies
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Officine</th>
                    <th className="py-3 px-4">Ville & Quartier</th>
                    <th className="py-3 px-4">Téléphone</th>
                    <th className="py-3 px-4">Garde</th>
                    <th className="py-3 px-4">Agrément</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {overview.pharmacies.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500">{p.address}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {p.city} · {p.district}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700">{p.phone}</td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleTogglePharmacy(p, 'isOnDuty', !p.isOnDuty)}
                          className={`px-3 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                            p.isOnDuty
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {p.isOnDuty ? 'De garde' : 'Standard'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleTogglePharmacy(p, 'isVerified', !p.isVerified)}
                          className={`px-3 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                            p.isVerified
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-amber-700 border-amber-300'
                          }`}
                        >
                          {p.isVerified ? 'Vérifiée' : 'À vérifier'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleCreatePharmacy}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              Enregistrer une nouvelle pharmacie agréée
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                placeholder="Nom de la pharmacie"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <select
                value={pCity}
                onChange={(e) => setPCity(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Brazzaville">Brazzaville</option>
                <option value="Pointe-Noire">Pointe-Noire</option>
                <option value="Dolisie">Dolisie</option>
                <option value="Nkayi">Nkayi</option>
                <option value="Ouesso">Ouesso</option>
                <option value="Owando">Owando</option>
                <option value="Oyo">Oyo</option>
                <option value="Madingou">Madingou</option>
                <option value="Sibiti">Sibiti</option>
                <option value="Impfondo">Impfondo</option>
              </select>
              <input
                type="text"
                required
                value={pDistrict}
                onChange={(e) => setPDistrict(e.target.value)}
                placeholder="Quartier (ex : Talangaï)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                required
                value={pAddress}
                onChange={(e) => setPAddress(e.target.value)}
                placeholder="Adresse complète"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 sm:col-span-2"
              />
              <input
                type="tel"
                required
                value={pPhone}
                onChange={(e) => setPPhone(e.target.value)}
                placeholder="Téléphone (+242 ...)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
              <input
                type="number"
                step="0.0001"
                value={pLat}
                onChange={(e) => setPLat(Number(e.target.value))}
                placeholder="Latitude"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
              <input
                type="number"
                step="0.0001"
                value={pLng}
                onChange={(e) => setPLng(Number(e.target.value))}
                placeholder="Longitude"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
              <button
                type="submit"
                className="h-10 px-4 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                Ajouter la pharmacie
              </button>
            </div>
          </form>
        </div>
      ) : tab === 'calendars' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleSendNotice}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-emerald-700" />
                Alerte Sanitaire Officielle
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Diffuser un communiqué d’urgence ou de permanence directement sur la bannière d’accueil citoyenne.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <input
                type="text"
                required
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                placeholder="Titre (ex : Permanence renforcée ce week-end)"
                className="lg:col-span-4 h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                required
                value={noticeMessage}
                onChange={(e) => setNoticeMessage(e.target.value)}
                placeholder="Message officiel affiché aux citoyens sur tout le territoire..."
                className="lg:col-span-6 h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="submit"
                disabled={sendingNotice}
                className="lg:col-span-2 h-10 px-4 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                {sendingNotice ? 'Diffusion…' : 'Diffuser l’alerte'}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handlePublishCalendar}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
            >
              <h2 className="font-display text-base font-semibold text-slate-900">
                Publier un calendrier officiel
              </h2>
              <input
                type="text"
                required
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="Titre (ex : Gardes Brazzaville Semaine 2)"
                className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={cCity}
                  onChange={(e) => setCCity(e.target.value)}
                  className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="Brazzaville">Brazzaville</option>
                  <option value="Pointe-Noire">Pointe-Noire</option>
                  <option value="Dolisie">Dolisie</option>
                  <option value="Nkayi">Nkayi</option>
                  <option value="Ouesso">Ouesso</option>
                  <option value="Owando">Owando</option>
                  <option value="Oyo">Oyo</option>
                  <option value="Madingou">Madingou</option>
                  <option value="Sibiti">Sibiti</option>
                  <option value="Impfondo">Impfondo</option>
                </select>
                <input
                  type="text"
                  required
                  value={cPeriod}
                  onChange={(e) => setCPeriod(e.target.value)}
                  placeholder="Période affichée"
                  className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                />
                <input
                  type="date"
                  required
                  value={cStart}
                  onChange={(e) => setCStart(e.target.value)}
                  className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
                <input
                  type="date"
                  required
                  value={cEnd}
                  onChange={(e) => setCEnd(e.target.value)}
                  className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <textarea
                rows={3}
                value={cSummary}
                onChange={(e) => setCSummary(e.target.value)}
                placeholder="Secteurs couverts et instructions aux citoyens..."
                className="w-full p-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="submit"
                className="w-full h-10 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                Publier le calendrier
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {overview.calendars.map((cal) => (
                <div key={cal.id} className="p-5 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-emerald-700 font-medium">
                      {cal.city} · {cal.periodLabel}
                    </p>
                    <h3 className="font-display text-sm font-semibold text-slate-900 mt-0.5">
                      {cal.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">{cal.summary}</p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                    {cal.isPublished ? 'Publié' : 'Brouillon'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : tab === 'consultations' ? (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Suivi des téléconsultations & délivrance d’ordonnances
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {consultations.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">Aucune consultation enregistrée.</p>
              ) : (
                consultations.map((c) => {
                  const draft = consultDrafts[c.id] ?? {
                    status: c.status,
                    doctorNotes: c.doctorNotes || '',
                    prescriptionSummary: c.prescriptionSummary || '',
                  };
                  return (
                    <div key={c.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs text-slate-500 font-mono-tabular">
                            {c.paymentRef} · {c.city} ({c.district || 'Centre'}) · {c.consultationMode}
                          </p>
                          <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 mt-0.5">
                            Patient : {c.patientName} ({c.patientPhone}) → {c.doctorName}
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Motif ({c.urgencyLevel}) : {c.symptoms}
                          </p>
                        </div>
                        <span className="font-mono-tabular text-xs font-semibold text-slate-900">
                          {formatXaf(c.feeXaf)} · {c.paymentProvider}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setConsultDrafts((prev) => ({
                              ...prev,
                              [c.id]: { ...draft, status: e.target.value },
                            }))
                          }
                          className="md:col-span-3 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                        >
                          <option value="pending">En attente</option>
                          <option value="confirmed">Confirmée</option>
                          <option value="in_progress">En cours</option>
                          <option value="completed">Terminée</option>
                          <option value="cancelled">Annulée</option>
                        </select>
                        <input
                          type="text"
                          value={draft.doctorNotes}
                          onChange={(e) =>
                            setConsultDrafts((prev) => ({
                              ...prev,
                              [c.id]: { ...draft, doctorNotes: e.target.value },
                            }))
                          }
                          placeholder="Avis clinique du médecin..."
                          className="md:col-span-4 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                        />
                        <input
                          type="text"
                          value={draft.prescriptionSummary}
                          onChange={(e) =>
                            setConsultDrafts((prev) => ({
                              ...prev,
                              [c.id]: { ...draft, prescriptionSummary: e.target.value },
                            }))
                          }
                          placeholder="Ordonnance numérique (médicaments & posologie)"
                          className="md:col-span-4 h-9 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveConsultation(c.id)}
                          className="md:col-span-1 h-9 px-3 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
                        >
                          Sauver
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Corps médical & Permanences de téléconsultation ({doctors.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Praticien</th>
                    <th className="py-3 px-4">Catégorie & Spécialité</th>
                    <th className="py-3 px-4">Ville</th>
                    <th className="py-3 px-4 text-right">Tarif</th>
                    <th className="py-3 px-4">Garde</th>
                    <th className="py-3 px-4">En ligne</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {doctors.map((doc) => (
                    <tr key={doc.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{doc.fullName}</div>
                        <div className="text-xs text-slate-500">{doc.hospitalOrClinic}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {doc.category} · {doc.specialty}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{doc.city}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-900">
                        {formatXaf(doc.consultationFeeXaf)}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleToggleDoctor(doc, 'isOnDuty', !doc.isOnDuty)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                            doc.isOnDuty
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {doc.isOnDuty ? 'De garde' : 'Standard'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleDoctor(doc, 'isAvailableOnline', !doc.isAvailableOnline)
                          }
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                            doc.isAvailableOnline
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {doc.isAvailableOnline ? 'Actif' : 'Hors ligne'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleCreateDoctor}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              Ajouter un médecin au service de téléconsultation
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={dName}
                onChange={(e) => setDName(e.target.value)}
                placeholder="Nom complet (ex : Dr. Sylvain Moungondo)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <select
                value={dCategory}
                onChange={(e) => setDCategory(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Médecin de garde">Médecin de garde</option>
                <option value="Généraliste">Généraliste</option>
                <option value="Spécialiste">Spécialiste</option>
              </select>
              <input
                type="text"
                required
                value={dSpecialty}
                onChange={(e) => setDSpecialty(e.target.value)}
                placeholder="Spécialité (Pédiatrie, Cardiologie...)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <select
                value={dCity}
                onChange={(e) => setDCity(e.target.value)}
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Brazzaville">Brazzaville</option>
                <option value="Pointe-Noire">Pointe-Noire</option>
                <option value="Dolisie">Dolisie</option>
                <option value="Ouesso">Ouesso</option>
                <option value="Nkayi">Nkayi</option>
              </select>
              <input
                type="text"
                required
                value={dDistrict}
                onChange={(e) => setDDistrict(e.target.value)}
                placeholder="Quartier"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="text"
                required
                value={dHospital}
                onChange={(e) => setDHospital(e.target.value)}
                placeholder="Clinique ou Hôpital"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="tel"
                required
                value={dPhone}
                onChange={(e) => setDPhone(e.target.value)}
                placeholder="Téléphone (+242 ...)"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
              <input
                type="number"
                min={2000}
                step={500}
                value={dFee}
                onChange={(e) => setDFee(Number(e.target.value))}
                placeholder="Tarif téléconsultation FCFA"
                className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dHomeVisit}
                    onChange={(e) => setDHomeVisit(e.target.checked)}
                  />
                  Visite domicile
                </label>
                {dHomeVisit && (
                  <input
                    type="number"
                    min={5000}
                    step={500}
                    value={dHomeFee}
                    onChange={(e) => setDHomeFee(Number(e.target.value))}
                    className="h-10 w-28 px-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                  />
                )}
              </div>
            </div>
            <button
              type="submit"
              className="h-10 px-5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              Enregistrer le médecin
            </button>
          </form>
        </div>
      ) : (
        /* Users, Insurers & Recent Activity Supervision */
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Comptes utilisateurs &amp; rôles
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {overview.users.map((u) => (
                  <div
                    key={u.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900">{u.displayName}</div>
                      <div className="text-xs text-slate-500">
                        {u.email} {u.phone ? `· ${u.phone}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleUpdateUserRole(
                            u.id,
                            e.target.value,
                            u.pharmacyId,
                            u.insurerId ?? (e.target.value === 'insurer' ? 1 : null)
                          )
                        }
                        className="h-8 px-2.5 text-xs border border-slate-200 rounded-md bg-white"
                      >
                        <option value="citizen">Citoyen</option>
                        <option value="pharmacist">Pharmacien</option>
                        <option value="insurer">Assureur Santé</option>
                        <option value="admin">Administrateur</option>
                      </select>
                      {u.role === 'insurer' && overview.insurers && (
                        <select
                          value={u.insurerId || 1}
                          onChange={(e) =>
                            handleUpdateUserRole(
                              u.id,
                              u.role,
                              u.pharmacyId,
                              Number(e.target.value)
                            )
                          }
                          className="h-8 px-2 text-xs border border-slate-200 rounded-md bg-white"
                        >
                          {overview.insurers.map((ins) => (
                            <option key={ins.id} value={ins.id}>
                              {ins.shortName}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Flux récent des demandes clients
                </h2>
              </div>
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {overview.recentRequests.map((r) => (
                  <div key={r.id} className="p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-900">{r.medicationName}</span>
                      <span className="text-slate-500">{r.status}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {r.pharmacyName} ({r.city}) · {r.citizenName}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {overview.recentClaims && overview.recentClaims.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Supervision nationale tiers payant &amp; assurances ({overview.insurers?.length ?? 0}{' '}
                  assureurs)
                </h2>
                <span className="font-mono-tabular text-xs text-slate-500">
                  {overview.recentClaims.length} dossier(s) récents
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {overview.recentClaims.slice(0, 6).map((cl) => (
                  <div
                    key={cl.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-mono-tabular font-semibold text-slate-900">
                        {cl.rxCode} · {cl.pathologyCategory} · {cl.city}
                      </p>
                      <p className="text-slate-600 mt-0.5">{cl.medicationsSummary}</p>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <p className="font-semibold text-emerald-700">
                        {formatXaf(cl.coveredAmountXaf)} ({cl.coverageRatePercent}%)
                      </p>
                      <p className="text-slate-500">{cl.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
