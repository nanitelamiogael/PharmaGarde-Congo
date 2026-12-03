import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HelpCircle,
  Lock,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { cachedApiFetch, matchesQueryWithAliases } from '../lib/api';
import { HealthFacility, HealthGuide } from '../types';
import { DoctorInitialFilter } from './ConsultationPortal';

interface HealthGuidesPortalProps {
  onConsultSpecialty: (filter: DoctorInitialFilter) => void;
  onOpenPharmacies: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'Comment fonctionne la téléconsultation sans se déplacer ?',
    a: 'Choisissez un médecin de garde, un généraliste ou un spécialiste selon votre besoin, indiquez vos symptômes et votre créneau. Vous êtes mis en relation par vidéo HD sécurisée ou appel téléphonique direct, puis votre ordonnance peut être transférée en un clic vers la pharmacie de garde la plus proche.',
  },
  {
    q: 'Les paiements Mobile Money (MTN MoMo & Airtel Money) sont-ils sécurisés ?',
    a: 'Oui. Vos numéros sont masqués lors de l’enregistrement et les fonds restent protégés sous séquestre jusqu’à la confirmation effective du stock par le pharmacien ou la prise en charge par le médecin.',
  },
  {
    q: 'Que faire si je suis alité ou si un enfant ne peut pas voyager la nuit ?',
    a: 'Filtrez les praticiens avec l’option « Visite à domicile » dans la rubrique Téléconsultation ou appelez un médecin de garde pour une orientation rapide. En cas de détresse vitale, appelez immédiatement le SAMU Congo au 118.',
  },
  {
    q: 'Comment recevoir mes médicaments si je ne peux pas aller à l’officine ?',
    a: 'Lors de l’envoi de votre ordonnance en ligne ou lors du passage en caisse Mobile Money, sélectionnez « Livraison à domicile » et précisez votre quartier et repère d’accès.',
  },
  {
    q: 'Les mutuelles et assurances santé (NSIA, AGC, CNSS) sont-elles acceptées ?',
    a: 'Les officines et cliniques partenaires délivrent des justificatifs détaillés (référence Mobile Money, liste des médicaments en FCFA et nom du praticien) utilisables auprès de votre mutuelle ou employeur.',
  },
];

export function HealthGuidesPortal({
  onConsultSpecialty,
  onOpenPharmacies,
}: HealthGuidesPortalProps) {
  const [guides, setGuides] = useState<HealthGuide[]>([]);
  const [facilities, setFacilities] = useState<HealthFacility[]>([]);
  const [loading, setLoading] = useState(true);

  const [guideCategory, setGuideCategory] = useState<string>('Toutes');
  const [guideSearch, setGuideSearch] = useState<string>('');
  const [facilityCity, setFacilityCity] = useState<string>('Toutes');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  useEffect(() => {
    Promise.all([
      cachedApiFetch<HealthGuide[]>('/api/guides'),
      cachedApiFetch<HealthFacility[]>('/api/facilities'),
    ])
      .then(([gRes, fRes]) => {
        setGuides(gRes.data);
        setFacilities(fRes.data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const guideCategories = useMemo(
    () => ['Toutes', ...Array.from(new Set(guides.map((g) => g.category))).sort()],
    [guides]
  );

  const facilityCities = useMemo(
    () => ['Toutes', ...Array.from(new Set(facilities.map((f) => f.city))).sort()],
    [facilities]
  );

  const filteredGuides = useMemo(() => {
    return guides.filter((g) => {
      if (guideCategory !== 'Toutes' && g.category !== guideCategory) return false;
      if (guideSearch.trim()) {
        const blob = `${g.title} ${g.category} ${g.summary} ${g.guidanceSteps} ${g.recommendedSpecialty}`;
        if (!matchesQueryWithAliases(guideSearch, blob)) return false;
      }
      return true;
    });
  }, [guides, guideCategory, guideSearch]);

  const filteredFacilities = useMemo(() => {
    return facilities.filter((f) => facilityCity === 'Toutes' || f.city === facilityCity);
  }, [facilities, facilityCity]);

  const mapSpecialtyToFilter = (recommendedSpecialty: string): DoctorInitialFilter => {
    const lower = recommendedSpecialty.toLowerCase();
    if (lower.includes('garde')) return { category: 'Médecin de garde' };
    if (lower.includes('général')) return { category: 'Généraliste' };
    return { category: 'Spécialiste', specialty: recommendedSpecialty };
  };

  return (
    <div className="space-y-12">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 p-6 sm:p-10 space-y-4 flex flex-col justify-center">
          <p className="text-xs font-semibold text-emerald-700">
            Informations & Orientation Sanitaire · République du Congo
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Hôpitaux d’urgence, guides santé & conseils pratiques
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
            Retrouvez les gestes de premiers secours adaptés aux pathologies fréquentes au Congo,
            l’annuaire des centres hospitaliers ouverts 24h/24 et toutes les réponses sur le
            paiement sécurisé et la livraison sans déplacement.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onConsultSpecialty({ category: 'Médecin de garde' })}
              className="px-4 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              Consulter un médecin en ligne
            </button>
            <button
              type="button"
              onClick={onOpenPharmacies}
              className="px-4 py-2.5 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Carte des pharmacies de garde
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[240px] bg-gradient-to-br from-slate-900 to-emerald-950 overflow-hidden">
          <img
            src="/src/assets/images/emergency_medical_care_congo_1796207802277.jpg"
            alt="Médecin spécialiste et dossier clinique au Congo"
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="async"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
          <div className="absolute bottom-4 left-5 right-5 text-white">
            <p className="text-xs font-semibold text-[#D9F99D]">Urgence vitale · 24h/24</p>
            <p className="text-sm font-medium mt-0.5">
              SAMU Congo : 118 · Orientation immédiate vers l’hôpital de secteur
            </p>
          </div>
        </div>
      </section>

      {/* Rubrique 01: Health Guides & Prevention */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              01. Guides Santé, Prévention & Premiers Secours
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-1">
              Conduite à tenir & signaux d’alerte
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={guideSearch}
                onChange={(e) => setGuideSearch(e.target.value)}
                placeholder="Rechercher (palu, fièvre, tension...)"
                className="h-9 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <select
              value={guideCategory}
              onChange={(e) => setGuideCategory(e.target.value)}
              className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              {guideCategories.map((c) => (
                <option key={c} value={c}>
                  {c === 'Toutes' ? 'Toutes catégories' : c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-48 bg-white border border-slate-200 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredGuides.map((guide) => (
              <article
                key={guide.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-700">{guide.category}</span>
                    <span className="text-slate-500">
                      Orientation : {guide.recommendedSpecialty}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900">{guide.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {guide.summary}
                  </p>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 space-y-1">
                    <p className="font-semibold text-slate-900">Conduite à tenir</p>
                    <p className="leading-relaxed">{guide.guidanceSteps}</p>
                  </div>

                  <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-amber-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">Signaux d’urgence : </span>
                      {guide.warningSigns}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onConsultSpecialty(mapSpecialtyToFilter(guide.recommendedSpecialty))}
                    className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Consulter un {guide.recommendedSpecialty}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Rubrique 02: Hospitals & Emergency Facilities */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              02. Annuaire des Hôpitaux, Cliniques & Numéros d’Urgence
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-1">
              Structures de référence 24h/24 au Congo
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {facilityCities.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => setFacilityCity(city)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  facilityCity === city
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {city}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFacilities.map((fac) => (
            <div
              key={fac.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-700">{fac.facilityType}</span>
                  <span className="text-slate-500">
                    {fac.isOpen24h ? 'Ouvert 24h/24' : 'Horaires de jour'}
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">{fac.name}</h3>
                <p className="text-xs text-slate-500 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {fac.city} · {fac.district} — {fac.address}
                  </span>
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">{fac.servicesSummary}</p>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                <a
                  href={`tel:${fac.emergencyPhone.replace(/\s+/g, '')}`}
                  className="flex-1 py-2 px-3 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span className="font-mono-tabular">{fac.emergencyPhone}</span>
                </a>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${fac.latitude},${fac.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2 px-3 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>GPS</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Rubrique 03: Insurance, Privacy & FAQ */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            03. Sécurité, Mutuelles & Séquestre
          </p>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Garanties patient sur PharmaGarde Congo
          </h2>
          <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <p>
                <strong>Données médicales protégées :</strong> vos échanges, motifs de consultation et
                ordonnances sont cloisonnés et accessibles uniquement au praticien et à l’officine
                sélectionnée.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <p>
                <strong>Paiement sous séquestre :</strong> en cas d’indisponibilité exceptionnelle d’un
                médicament ou d’annulation, le règlement MTN MoMo ou Airtel Money est intégralement
                remboursé.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-emerald-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Questions fréquentes (FAQ)
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="text-sm font-semibold text-slate-900">{item.q}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
