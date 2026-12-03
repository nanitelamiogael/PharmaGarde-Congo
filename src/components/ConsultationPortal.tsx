import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Home,
  Lock,
  MessageSquare,
  Phone,
  QrCode,
  Search,
  ShieldCheck,
  Stethoscope,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, cachedApiFetch, clearApiCache, formatXaf, matchesQueryWithAliases } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Doctor, HealthInsurer, MedicalConsultation } from '../types';

export interface DoctorInitialFilter {
  category?: string;
  specialty?: string;
  homeVisitOnly?: boolean;
}

interface ConsultationPortalProps {
  initialFilter?: DoctorInitialFilter | null;
  onTransferPrescription: (medicationsText: string) => void;
  onOpenGuides: () => void;
}

const CATEGORIES = ['Tous', 'Médecin de garde', 'Généraliste', 'Spécialiste'] as const;

export function ConsultationPortal({
  initialFilter,
  onTransferPrescription,
  onOpenGuides,
}: ConsultationPortalProps) {
  const { appUser, myConsultations, refreshProfile } = useAuth();

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('Tous');
  const [selectedCity, setSelectedCity] = useState<string>('Toutes');
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>('Toutes');
  const [onDutyOnly, setOnDutyOnly] = useState<boolean>(false);
  const [homeVisitOnly, setHomeVisitOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Active doctor booking state
  const [activeDoctor, setActiveDoctor] = useState<Doctor | null>(null);
  const [consultationMode, setConsultationMode] = useState<string>('Vidéo HD sécurisée');
  const [urgencyLevel, setUrgencyLevel] = useState<string>('Urgence immédiate (Garde)');
  const [preferredSlot, setPreferredSlot] = useState<string>('Dès que possible (sous 15 min)');
  const [patientName, setPatientName] = useState<string>('');
  const [patientPhone, setPatientPhone] = useState<string>('');
  const [patientCity, setPatientCity] = useState<string>('Brazzaville');
  const [patientDistrict, setPatientDistrict] = useState<string>('');
  const [symptoms, setSymptoms] = useState<string>('');
  const [pathologyCategory, setPathologyCategory] = useState<string>('Paludisme');
  const [insurers, setInsurers] = useState<HealthInsurer[]>([]);
  const [insurerId, setInsurerId] = useState<number | ''>('');
  const [insuranceMemberNumber, setInsuranceMemberNumber] = useState<string>('');
  const [paymentProvider, setPaymentProvider] = useState<string>('MTN MoMo');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [bookingFeedback, setBookingFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
    consultation?: MedicalConsultation;
  } | null>(null);
  const [sessionConsultations, setSessionConsultations] = useState<MedicalConsultation[]>([]);

  useEffect(() => {
    if (initialFilter) {
      setSelectedCategory(initialFilter.category || 'Tous');
      setSelectedSpecialty(initialFilter.specialty || 'Toutes');
      setHomeVisitOnly(Boolean(initialFilter.homeVisitOnly));
      setOnDutyOnly(initialFilter.category === 'Médecin de garde');
    }
  }, [initialFilter]);

  useEffect(() => {
    if (appUser) {
      setPatientName((prev) => prev || appUser.displayName || '');
      setPatientPhone((prev) => prev || appUser.phone || '');
    }
  }, [appUser]);

  const loadDoctors = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await cachedApiFetch<Doctor[]>('/api/doctors', { forceRefresh });
      setDoctors(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du corps médical.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDoctors(false);
    cachedApiFetch<HealthInsurer[]>('/api/insurers')
      .then((res) => setInsurers(res.data))
      .catch(() => {});
  }, [loadDoctors]);

  const cities = useMemo(() => {
    return ['Toutes', ...Array.from(new Set(doctors.map((d) => d.city))).sort()];
  }, [doctors]);

  const specialties = useMemo(() => {
    return ['Toutes', ...Array.from(new Set(doctors.map((d) => d.specialty))).sort()];
  }, [doctors]);

  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      if (selectedCategory !== 'Tous' && doc.category !== selectedCategory) return false;
      if (selectedCity !== 'Toutes' && doc.city !== selectedCity) return false;
      if (selectedSpecialty !== 'Toutes' && doc.specialty !== selectedSpecialty) return false;
      if (onDutyOnly && !doc.isOnDuty) return false;
      if (homeVisitOnly && !doc.homeVisitAvailable) return false;
      if (searchQuery.trim()) {
        const blob = `${doc.fullName} ${doc.category} ${doc.specialty} ${doc.city} ${doc.district} ${doc.hospitalOrClinic} ${doc.bio}`;
        if (!matchesQueryWithAliases(searchQuery, blob)) return false;
      }
      return true;
    });
  }, [doctors, selectedCategory, selectedCity, selectedSpecialty, onDutyOnly, homeVisitOnly, searchQuery]);

  const openBookingForDoctor = (doc: Doctor, defaultMode?: string) => {
    setActiveDoctor(doc);
    setBookingFeedback(null);
    setConsultationMode(defaultMode || 'Vidéo HD sécurisée');
    setUrgencyLevel(
      doc.category === 'Médecin de garde' ? 'Urgence immédiate (Garde)' : 'Rapide (Aujourd’hui)'
    );
    setPreferredSlot(
      doc.isOnDuty ? 'Dès que possible (sous 15 min)' : 'Aujourd’hui · Prochain créneau disponible'
    );
    setPatientCity(doc.city);
  };

  const activeFeeXaf = useMemo(() => {
    if (!activeDoctor) return 0;
    if (consultationMode === 'Médecin à domicile' && activeDoctor.homeVisitAvailable) {
      return activeDoctor.homeVisitFeeXaf || activeDoctor.consultationFeeXaf;
    }
    return activeDoctor.consultationFeeXaf;
  }, [activeDoctor, consultationMode]);

  const handleBookConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoctor) return;
    setSubmitting(true);
    setBookingFeedback(null);
    try {
      const created = await apiFetch<MedicalConsultation>('/api/consultations', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: activeDoctor.id,
          patientName,
          patientPhone,
          city: patientCity,
          district: patientDistrict,
          consultationMode,
          urgencyLevel,
          symptoms,
          preferredSlot,
          paymentProvider,
          pathologyCategory,
          insurerId: insurerId ? Number(insurerId) : null,
          insuranceMemberNumber,
        }),
      });
      const selectedInsurer = insurers.find((i) => i.id === Number(insurerId));
      const enriched: MedicalConsultation = {
        ...created,
        doctorName: activeDoctor.fullName,
        doctorCategory: activeDoctor.category,
        doctorSpecialty: activeDoctor.specialty,
        doctorPhone: activeDoctor.phone,
        hospitalOrClinic: activeDoctor.hospitalOrClinic,
        insurerName: selectedInsurer?.shortName,
      };
      setSessionConsultations((prev) => [enriched, ...prev]);
      setSymptoms('');
      setBookingFeedback({
        type: 'ok',
        text: `Téléconsultation enregistrée (${created.paymentRef}). Code ordonnance numérique à présenter ou scanner en pharmacie : ${created.rxCode || created.paymentRef}${
          selectedInsurer
            ? ` · Aperçu transmis à ${selectedInsurer.shortName} (${selectedInsurer.coverageRatePercent}%).`
            : '.'
        }`,
        consultation: enriched,
      });
      clearApiCache();
      if (appUser) {
        await refreshProfile();
      }
    } catch (err) {
      setBookingFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de la réservation.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const mergedConsultations = useMemo(() => {
    const byId = new Map<number, MedicalConsultation>();
    for (const c of sessionConsultations) byId.set(c.id, c);
    for (const c of myConsultations) byId.set(c.id, c);
    return Array.from(byId.values()).sort((a, b) => b.id - a.id);
  }, [sessionConsultations, myConsultations]);

  const onDutyDoctorsCount = doctors.filter((d) => d.isOnDuty).length;
  const specialistsCount = doctors.filter((d) => d.category === 'Spécialiste').length;
  const homeVisitCount = doctors.filter((d) => d.homeVisitAvailable).length;

  return (
    <div className="space-y-10">
      {/* 1. Split Editorial Teleconsultation Banner */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-emerald-700">
              Téléconsultation Congo · Sans déplacement
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
              Consultez un médecin de garde, généraliste ou spécialiste depuis chez vous
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
              Évitez les déplacements difficiles de nuit ou en cas d’immobilisation : échangez en
              vidéo HD, par appel audio direct ou demandez une visite médicale à domicile à
              Brazzaville, Pointe-Noire, Dolisie et Ouesso, puis transférez directement votre
              ordonnance vers une pharmacie de garde.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <p className="font-display text-2xl font-bold text-slate-900 font-mono-tabular">
                {onDutyDoctorsCount}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Médecins de garde actifs</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold text-slate-900 font-mono-tabular">
                {specialistsCount}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Spécialistes disponibles</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold text-slate-900 font-mono-tabular">
                {homeVisitCount}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Visite à domicile possible</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Médecin de garde');
                setOnDutyOnly(true);
              }}
              className="px-4 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              Médecin de garde (urgence)
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Généraliste');
                setOnDutyOnly(false);
              }}
              className="px-4 py-2.5 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Médecins généralistes
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Spécialiste');
                setOnDutyOnly(false);
              }}
              className="px-4 py-2.5 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Spécialistes
            </button>
            <button
              type="button"
              onClick={onOpenGuides}
              className="px-3.5 py-2.5 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer whitespace-nowrap"
            >
              Hôpitaux d’urgence & Guides santé →
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[260px] bg-gradient-to-br from-emerald-950 to-slate-900 overflow-hidden">
          <img
            src="/src/assets/images/teleconsultation_doctor_congo_1796207802948.jpg"
            alt="Médecin congolais assurant une téléconsultation médicale en ligne"
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="async"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
          <div className="absolute bottom-5 left-6 right-6 text-white space-y-1">
            <p className="text-xs font-semibold text-[#D9F99D]">
              Confidentialité médicale & Séquestre Mobile Money
            </p>
            <p className="text-sm font-medium leading-snug">
              Ordonnance transmise directement vers la pharmacie de garde la plus proche.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Search & Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un médecin, une spécialité (pédiatrie, cardio, paludisme...) ou un quartier"
              className="w-full h-11 pl-10 pr-4 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              aria-label="Filtrer par ville"
              className="h-11 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800"
            >
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c === 'Toutes' ? 'Toutes les villes' : c}
                </option>
              ))}
            </select>

            <select
              value={selectedSpecialty}
              onChange={(e) => setSelectedSpecialty(e.target.value)}
              aria-label="Filtrer par spécialité"
              className="h-11 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800"
            >
              {specialties.map((s) => (
                <option key={s} value={s}>
                  {s === 'Toutes' ? 'Toutes spécialités' : s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnDutyOnly((v) => !v)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                onDutyOnly
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              De garde uniquement
            </button>
            <button
              type="button"
              onClick={() => setHomeVisitOnly((v) => !v)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                homeVisitOnly
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              Visite à domicile
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadDoctors(true)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      )}

      {/* 3. Doctor Directory Grid + Side Booking Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={`${activeDoctor ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Médecins disponibles en téléconsultation
            </h2>
            <span className="font-mono-tabular text-xs text-slate-500">
              {filteredDoctors.length} praticien(s)
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="h-44 bg-white border border-slate-200 rounded-xl p-5" />
              ))}
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
              Aucun médecin ne correspond aux critères sélectionnés. Réinitialisez les filtres pour
              afficher tous les praticiens disponibles.
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 ${
                activeDoctor ? 'md:grid-cols-1' : 'md:grid-cols-2'
              } gap-4`}
            >
              {filteredDoctors.map((doc) => {
                const isSelected = activeDoctor?.id === doc.id;
                return (
                  <article
                    key={doc.id}
                    className={`bg-white border rounded-xl p-5 space-y-4 transition-colors ${
                      isSelected ? 'border-emerald-700 bg-emerald-50/30' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-emerald-700">
                          {doc.category} · {doc.specialty}
                        </p>
                        <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                          {doc.fullName}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {doc.hospitalOrClinic} · {doc.city} ({doc.district})
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                          doc.isOnDuty ? 'text-emerald-700' : 'text-slate-600'
                        }`}
                      >
                        {doc.isOnDuty ? 'De garde' : 'Sur rendez-vous'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{doc.bio}</p>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <p className="text-slate-500">Téléconsultation en ligne</p>
                        <p className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                          {formatXaf(doc.consultationFeeXaf)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Visite à domicile</p>
                        <p className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                          {doc.homeVisitAvailable
                            ? formatXaf(doc.homeVisitFeeXaf)
                            : 'Téléconsultation uniquement'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>{doc.dutyHours}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{doc.experienceYears} ans d’exp.</span>
                      </span>
                      <span>{doc.languages}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openBookingForDoctor(doc, 'Vidéo HD sécurisée')}
                        className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Video className="w-3.5 h-3.5" />
                        Consulter en ligne
                      </button>

                      {doc.homeVisitAvailable && (
                        <button
                          type="button"
                          onClick={() => openBookingForDoctor(doc, 'Médecin à domicile')}
                          className="px-3.5 py-2 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Home className="w-3.5 h-3.5 text-emerald-700" />
                          Visite à domicile
                        </button>
                      )}

                      <a
                        href={`tel:${doc.phone.replace(/\s+/g, '')}`}
                        className="px-3 py-2 text-xs font-medium border border-slate-200 bg-white text-slate-700 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-700" />
                        Appeler
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Teleconsultation Booking Panel */}
        {activeDoctor && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 lg:sticky lg:top-6">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs font-semibold text-emerald-700">
                  {activeDoctor.category} · {activeDoctor.specialty}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                  {activeDoctor.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeDoctor.hospitalOrClinic} · {activeDoctor.city}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoctor(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label="Fermer le formulaire de consultation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBookConsultation} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Mode de prise en charge
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Vidéo HD sécurisée', icon: Video },
                    { label: 'Appel audio direct', icon: Phone },
                    { label: 'Messagerie médicale', icon: MessageSquare },
                    ...(activeDoctor.homeVisitAvailable
                      ? [{ label: 'Médecin à domicile', icon: Home }]
                      : []),
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setConsultationMode(opt.label)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border text-left flex items-center gap-2 cursor-pointer ${
                          consultationMode === opt.label
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Degré d’urgence
                  </label>
                  <select
                    value={urgencyLevel}
                    onChange={(e) => setUrgencyLevel(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="Urgence immédiate (Garde)">Urgence immédiate (Garde)</option>
                    <option value="Rapide (Aujourd’hui)">Rapide (Aujourd’hui)</option>
                    <option value="Rendez-vous programmé">Rendez-vous programmé</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Créneau souhaité
                  </label>
                  <select
                    value={preferredSlot}
                    onChange={(e) => setPreferredSlot(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="Dès que possible (sous 15 min)">
                      Dès que possible (sous 15 min)
                    </option>
                    <option value="Aujourd’hui · Prochain créneau disponible">
                      Aujourd’hui · Prochain créneau
                    </option>
                    <option value="Ce soir (20h00 – 23h00)">Ce soir (20h00 – 23h00)</option>
                    <option value="Demain matin (08h00 – 12h00)">Demain matin (08h00 – 12h00)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nom complet du patient
                  </label>
                  <input
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="Ex : Grâce Moukala"
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Téléphone (+242)
                  </label>
                  <input
                    type="tel"
                    required
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="+242 06 600 00 00"
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ville</label>
                  <input
                    type="text"
                    required
                    value={patientCity}
                    onChange={(e) => setPatientCity(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Quartier / Repère
                  </label>
                  <input
                    type="text"
                    value={patientDistrict}
                    onChange={(e) => setPatientDistrict(e.target.value)}
                    placeholder="Ex : Poto-Poto, rue Mbochi"
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Motif / Pathologie suspectée
                  </label>
                  <select
                    value={pathologyCategory}
                    onChange={(e) => setPathologyCategory(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="Paludisme">Paludisme / Accès fébrile</option>
                    <option value="Infections respiratoires & Asthme">
                      Infections respiratoires & Asthme
                    </option>
                    <option value="Hypertension & Cardiologie">
                      Hypertension & Cardiologie
                    </option>
                    <option value="Affections pédiatriques & Fièvres">
                      Affections pédiatriques & Fièvres
                    </option>
                    <option value="Diabète & Endocrinologie">Diabète & Endocrinologie</option>
                    <option value="Gastro-entérite & Diarrhées">
                      Gastro-entérite & Diarrhées
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assurance santé / Mutuelle (aperçu tiers payant)
                  </label>
                  <select
                    value={insurerId}
                    onChange={(e) =>
                      setInsurerId(e.target.value ? Number(e.target.value) : '')
                    }
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="">Aucune assurance (paiement direct)</option>
                    {insurers.map((ins) => (
                      <option key={ins.id} value={ins.id}>
                        {ins.shortName} ({ins.coverageRatePercent}% couvert)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {insurerId !== '' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    N° de carte d’assuré / matricule mutuelle
                  </label>
                  <input
                    type="text"
                    value={insuranceMemberNumber}
                    onChange={(e) => setInsuranceMemberNumber(e.target.value)}
                    placeholder="Ex : NSIA-CG-482190"
                    className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Symptômes, température, traitements déjà pris
                </label>
                <textarea
                  rows={3}
                  required
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                  placeholder="Décrivez brièvement votre motif de consultation (fièvre, essoufflement, douleur, renouvellement d’ordonnance...)"
                  className="w-full p-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Honoraire de consultation</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {formatXaf(activeFeeXaf)}
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Règlement sécurisé
                  </label>
                  <select
                    value={paymentProvider}
                    onChange={(e) => setPaymentProvider(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="MTN MoMo">MTN MoMo (séquestre protégé)</option>
                    <option value="Airtel Money">Airtel Money (séquestre protégé)</option>
                    <option value="Paiement après consultation">Paiement après consultation</option>
                  </select>
                </div>
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-emerald-700 shrink-0" />
                  Votre numéro est masqué dans le suivi et vos échanges restent confidentiels.
                </p>
              </div>

              {bookingFeedback && (
                <div
                  className={`p-3 rounded-lg text-xs font-medium space-y-1 ${
                    bookingFeedback.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-red-50 text-red-700 border border-red-200'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{bookingFeedback.text}</span>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <CalendarClock className="w-4 h-4" />
                {submitting
                  ? 'Enregistrement en cours...'
                  : `Confirmer la consultation (${formatXaf(activeFeeXaf)})`}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* 4. My Consultations & E-Prescription Bridge to Pharmacies */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-emerald-700" />
              Mes téléconsultations & Ordonnances médicales
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Suivez l’avis du médecin et transférez directement votre prescription vers une pharmacie
              de garde pour préparation sans attente.
            </p>
          </div>
          {!appUser && (
            <span className="text-xs text-slate-500">
              Connectez-vous via « Connexion » pour conserver votre historique sur tous vos appareils.
            </span>
          )}
        </div>

        {mergedConsultations.length === 0 ? (
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
            Aucune téléconsultation enregistrée pour le moment. Sélectionnez un médecin ci-dessus
            pour démarrer une prise en charge à distance ou à domicile.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {mergedConsultations.map((c) => (
              <div key={c.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 font-mono-tabular">
                      {c.paymentRef} · {c.consultationMode} · {c.preferredSlot}
                    </p>
                    <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 mt-0.5">
                      {c.doctorName || `Praticien #${c.doctorId}`}{' '}
                      {c.doctorSpecialty ? `· ${c.doctorSpecialty}` : ''}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Motif : {c.symptoms}
                    </p>
                  </div>

                  <div className="text-right space-y-1">
                    <span
                      className={`text-xs font-semibold ${
                        c.status === 'completed'
                          ? 'text-emerald-700'
                          : c.status === 'confirmed' || c.status === 'in_progress'
                          ? 'text-amber-700'
                          : c.status === 'cancelled'
                          ? 'text-red-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {c.status === 'completed'
                        ? 'Terminée · Ordonnance disponible'
                        : c.status === 'in_progress'
                        ? 'Consultation en cours'
                        : c.status === 'confirmed'
                        ? 'Confirmée par le médecin'
                        : c.status === 'cancelled'
                        ? 'Annulée'
                        : 'En attente de prise en charge'}
                    </span>
                    <p className="text-xs font-mono-tabular text-slate-800 font-medium">
                      {formatXaf(c.feeXaf)} ({c.paymentProvider})
                    </p>
                  </div>
                </div>

                {c.doctorNotes && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <strong>Avis médical :</strong> {c.doctorNotes}
                  </p>
                )}

                {c.rxCode && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-slate-900 flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-emerald-700" />
                      Code scan pharmacie : {c.rxCode}
                    </span>
                    <span className="text-slate-600">
                      {c.insurerId
                        ? `Assureur : aperçu ${
                            c.insuranceStatus === 'validated'
                              ? 'validé'
                              : c.insuranceStatus === 'pre_approved'
                              ? 'pré-approuvé'
                              : c.insuranceStatus === 'rejected'
                              ? 'refusé'
                              : 'transmis'
                          } (${formatXaf(c.coveredAmountXaf ?? 0)} couverts)`
                        : 'Sans tiers payant'}
                    </span>
                  </div>
                )}

                {c.prescriptionSummary && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-emerald-950">
                      <p className="font-semibold flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-emerald-700" />
                        Ordonnance numérique délivrée
                      </p>
                      <p className="mt-1">{c.prescriptionSummary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTransferPrescription(c.prescriptionSummary)}
                      className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Transférer vers une pharmacie</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
