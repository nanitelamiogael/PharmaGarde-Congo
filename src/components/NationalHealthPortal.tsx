import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Baby,
  BookOpen,
  Calculator,
  CheckCircle2,
  FileWarning,
  HeartPulse,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
  Syringe,
  Users,
} from 'lucide-react';
import { apiFetch, cachedApiFetch, formatXaf, matchesQueryWithAliases } from '../lib/api';
import {
  ClinicalProtocol,
  EpidemicAlert,
  HealthCorpsMember,
  HealthInsurer,
  MedicationControl,
} from '../types';
import type { DoctorInitialFilter } from './ConsultationPortal';

interface PublicMinistryPayload {
  medicationControls: MedicationControl[];
  epidemicAlerts: EpidemicAlert[];
  healthCorps: HealthCorpsMember[];
  clinicalProtocols: ClinicalProtocol[];
  pharmacovigilanceSummary: Array<{
    id: number;
    ticketCode: string;
    reporterType: string;
    city: string;
    medicationName: string;
    batchNumber: string;
    severity: string;
    status: string;
    ministryActionNote: string;
    createdAt: string;
  }>;
}

interface NationalHealthPortalProps {
  initialTab?: 'controls' | 'epidemics' | 'corps' | 'tools';
  onOpenConsultation: (filter?: DoctorInitialFilter) => void;
  onOpenObservatoire: () => void;
  onOpenMinistryPro: () => void;
  onOpenDoctorPro: () => void;
}

const PRECAUTION_TOPICS: Record<
  string,
  { title: string; avoid: string; safeGuidance: string; urgentReferral: string }
> = {
  grossesse: {
    title: 'Grossesse & Allaitement',
    avoid:
      'Éviter l’automédication par AINS (ibuprofène, diclofénac) après le 5e mois, aspirine forte dose et tétracyclines.',
    safeGuidance:
      'Privilégier le paracétamol aux doses usuelles et le suivi prénatal (TPI paludisme + fer/acide folique) prescrit par une sage-femme ou un médecin.',
    urgentReferral: 'Fièvre persistante, saignements, céphalées sévères ou baisse des mouvements fœtaux.',
  },
  hta: {
    title: 'Hypertension artérielle & Cœur',
    avoid:
      'Éviter les anti-inflammatoires prolongés, décongestionnants nasaux vasoconstricteurs et compléments salés/effervescents.',
    safeGuidance:
      'Maintenir la prise quotidienne régulière (ex : Amlor 5 mg) sans interrompre brutalement, réduire le sel et contrôler la tension 2 fois/semaine.',
    urgentReferral: 'Tension >= 180/110 mmHg, douleur thoracique, trouble brutal de la parole ou faiblesse d’un bras.',
  },
  asthme: {
    title: 'Asthme & Voies respiratoires',
    avoid:
      'Contre-indication absolue aux bêta-bloquants et prudence avec l’aspirine/AINS chez l’asthmatique sensible.',
    safeGuidance:
      'Toujours garder l’inhalateur de secours (Ventoline 100 µg) à portée et rincer la bouche après corticoïdes inhalés.',
    urgentReferral: 'Difficulté à parler en phrases complètes, lèvres bleutées ou absence d’amélioration après 6 bouffées.',
  },
  nourrisson: {
    title: 'Nourrisson & Enfant (< 5 ans)',
    avoid:
      'Jamais de sirops antitussifs adultes, d’aspirine chez l’enfant fébrile ni d’antibiotiques sans diagnostic médical.',
    safeGuidance:
      'Calculer le paracétamol uniquement selon le poids (15 mg/kg par prise) et démarrer le SRO dès la 1ère diarrhée liquide.',
    urgentReferral: 'Refus de boire, léthargie, convulsions, respiration rapide ou fontanelle creusée.',
  },
  diabete: {
    title: 'Diabète & Chaîne du froid',
    avoid:
      'Ne jamais congeler les stylos d’insuline neufs et ne pas sauter un repas après une injection sans contrôle glycémique.',
    safeGuidance:
      'Conserver l’insuline non ouverte au réfrigérateur (2°C à 8°C) et inspecter les pieds chaque jour.',
    urgentReferral: 'Sueurs froides, tremblements, confusion (hypoglycémie) ou vomissements persistants.',
  },
};

const PEV_VACCINATION_SCHEDULE = [
  { age: 'À la naissance', vaccines: 'BCG (Tuberculose) + Polio oral dose 0 + Hépatite B naissance' },
  { age: '6 semaines', vaccines: 'Penta 1 (DTC-HepB-Hib) + Pneumo 1 + Rotavirus 1 + Polio 1' },
  { age: '10 semaines', vaccines: 'Penta 2 + Pneumo 2 + Rotavirus 2 + Polio 2' },
  { age: '14 semaines', vaccines: 'Penta 3 + Pneumo 3 + Polio injectable (VPI)' },
  { age: '9 mois', vaccines: 'Rougeole-Rubéole (VAR 1) + Fièvre Jaune + Vitamine A' },
  { age: '15 mois & Femme enceinte', vaccines: 'Rappel VAR 2 · Vaccination antitétanique (VAT) & suivi PMI' },
];

export function NationalHealthPortal({
  initialTab = 'controls',
  onOpenConsultation,
  onOpenObservatoire,
  onOpenMinistryPro,
  onOpenDoctorPro,
}: NationalHealthPortalProps) {
  const [data, setData] = useState<PublicMinistryPayload | null>(null);
  const [insurers, setInsurers] = useState<HealthInsurer[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'controls' | 'epidemics' | 'corps' | 'tools'>(initialTab);

  // Batch & medication control filters
  const [lotQuery, setLotQuery] = useState('');
  const [lotStatusFilter, setLotStatusFilter] = useState('ALL');

  // Pharmacovigilance form
  const [pvReporterType, setPvReporterType] = useState('Citoyen');
  const [pvName, setPvName] = useState('');
  const [pvPhone, setPvPhone] = useState('+242 06 ');
  const [pvCity, setPvCity] = useState('Brazzaville');
  const [pvSource, setPvSource] = useState('');
  const [pvMed, setPvMed] = useState('');
  const [pvBatch, setPvBatch] = useState('');
  const [pvSeverity, setPvSeverity] = useState('Modéré');
  const [pvDesc, setPvDesc] = useState('');
  const [pvSubmitting, setPvSubmitting] = useState(false);
  const [pvTicket, setPvTicket] = useState<string | null>(null);
  const [pvError, setPvError] = useState<string | null>(null);

  // Epidemic filters
  const [epCityFilter, setEpCityFilter] = useState('Toutes');

  // Health corps filters
  const [corpsBranchFilter, setCorpsBranchFilter] = useState('Toutes');
  const [corpsCityFilter, setCorpsCityFilter] = useState('Toutes');
  const [corps24hOnly, setCorps24hOnly] = useState(false);
  const [corpsQuery, setCorpsQuery] = useState('');

  // Patient practical tools state
  const [childWeightKg, setChildWeightKg] = useState<number>(14);
  const [simInsurerId, setSimInsurerId] = useState<number>(1);
  const [simAmountXaf, setSimAmountXaf] = useState<number>(18000);
  const [precautionKey, setPrecautionKey] = useState<string>('grossesse');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [minRes, insRes] = await Promise.all([
        cachedApiFetch<PublicMinistryPayload>('/api/ministry/public'),
        cachedApiFetch<HealthInsurer[]>('/api/insurers'),
      ]);
      setData(minRes.data);
      setInsurers(insRes.data);
      if (insRes.data.length > 0) {
        setSimInsurerId((prev) => prev || insRes.data[0].id);
      }
    } catch {
      // handled cleanly via empty fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredControls = useMemo(() => {
    if (!data) return [];
    return data.medicationControls.filter((c) => {
      if (lotStatusFilter !== 'ALL' && c.controlStatus !== lotStatusFilter) return false;
      if (lotQuery.trim()) {
        const blob = `${c.batchNumber} ${c.medicationName} ${c.dci} ${c.manufacturer} ${c.distributor} ${c.citiesAffected}`;
        if (!matchesQueryWithAliases(lotQuery, blob)) return false;
      }
      return true;
    });
  }, [data, lotQuery, lotStatusFilter]);

  const filteredEpidemics = useMemo(() => {
    if (!data) return [];
    return data.epidemicAlerts.filter(
      (e) => epCityFilter === 'Toutes' || e.city === epCityFilter
    );
  }, [data, epCityFilter]);

  const corpsBranches = useMemo(() => {
    if (!data) return ['Toutes'];
    return ['Toutes', ...Array.from(new Set(data.healthCorps.map((h) => h.branchName)))];
  }, [data]);

  const filteredCorps = useMemo(() => {
    if (!data) return [];
    return data.healthCorps.filter((h) => {
      if (corpsBranchFilter !== 'Toutes' && h.branchName !== corpsBranchFilter) return false;
      if (corpsCityFilter !== 'Toutes' && h.city !== corpsCityFilter) return false;
      if (corps24hOnly && !h.available24h) return false;
      if (corpsQuery.trim()) {
        const blob = `${h.branchName} ${h.category} ${h.titleOrRole} ${h.facilityName} ${h.servicesOffered} ${h.city}`;
        if (!matchesQueryWithAliases(corpsQuery, blob)) return false;
      }
      return true;
    });
  }, [data, corpsBranchFilter, corpsCityFilter, corps24hOnly, corpsQuery]);

  const handleSubmitPv = async (e: React.FormEvent) => {
    e.preventDefault();
    setPvSubmitting(true);
    setPvError(null);
    setPvTicket(null);
    try {
      const created = await apiFetch<{ ticketCode: string }>('/api/pharmacovigilance', {
        method: 'POST',
        body: JSON.stringify({
          reporterType: pvReporterType,
          reporterName: pvName,
          reporterPhone: pvPhone,
          city: pvCity,
          pharmacyOrSource: pvSource,
          medicationName: pvMed,
          batchNumber: pvBatch,
          severity: pvSeverity,
          description: pvDesc,
        }),
      });
      setPvTicket(created.ticketCode);
      setPvMed('');
      setPvBatch('');
      setPvDesc('');
      await loadAll();
    } catch (err) {
      setPvError(err instanceof Error ? err.message : 'Erreur lors du signalement.');
    } finally {
      setPvSubmitting(false);
    }
  };

  // Pediatric dosage math (15 mg/kg per dose, max 4 doses/24h = 60 mg/kg/j, capped at 1000 mg/dose)
  const paracetamolDoseMg = Math.min(1000, Math.round(childWeightKg * 15));
  const paracetamolMaxDayMg = Math.min(4000, Math.round(childWeightKg * 60));
  const sroDailyMl = Math.round(childWeightKg * 75);

  const selectedSimInsurer =
    insurers.find((i) => i.id === simInsurerId) || insurers[0] || null;
  const simCovered = selectedSimInsurer
    ? Math.round((simAmountXaf * selectedSimInsurer.coverageRatePercent) / 100)
    : 0;
  const simCopay = Math.max(0, simAmountXaf - simCovered);

  const activeRecallsCount =
    data?.medicationControls.filter(
      (c) => c.controlStatus === 'rappel_lot' || c.controlStatus === 'faux_suspect'
    ).length ?? 0;
  const activeEpidemicsCount =
    data?.epidemicAlerts.filter((e) => e.status === 'active').length ?? 0;

  return (
    <div className="space-y-10">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold text-emerald-700">
              Ministère de la Santé · Contrôle Médicaments, Épidémies &amp; Tous Corps de Santé
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
              Portail National de Santé Publique, Vigilance &amp; Services Utiles
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Vérifiez l’authenticité d’un lot de médicament, consultez les alertes épidémiques par
              département, joignez toutes les branches de la santé (médecins, sages-femmes,
              laboratoires, CNTS, dentistes) et accédez aux calculateurs pratiques pour les familles.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenMinistryPro}
              className="px-4 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              Console Ministère (DPM / DGLM)
            </button>
            <button
              type="button"
              onClick={onOpenDoctorPro}
              className="px-4 py-2.5 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Espace Médecin
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Lots inspectés LNCMQ</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {data?.medicationControls.length ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Rappels &amp; alertes lots</p>
            <p className="font-mono-tabular text-2xl font-bold text-red-600 mt-1">
              {activeRecallsCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Zones épidémiques suivies</p>
            <p className="font-mono-tabular text-2xl font-bold text-amber-700 mt-1">
              {activeEpidemicsCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Structures &amp; Corps agréés</p>
            <p className="font-mono-tabular text-2xl font-bold text-emerald-700 mt-1">
              {data?.healthCorps.length ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('controls')}
          className={`px-4 py-2 text-xs font-semibold rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'controls'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
          Contrôle Médicaments &amp; Lots
        </button>
        <button
          type="button"
          onClick={() => setTab('epidemics')}
          className={`px-4 py-2 text-xs font-semibold rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'epidemics'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-3.5 h-3.5 text-amber-700" />
          Veille Épidémique
        </button>
        <button
          type="button"
          onClick={() => setTab('corps')}
          className={`px-4 py-2 text-xs font-semibold rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'corps'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5 text-emerald-700" />
          Tous les Corps de Santé
        </button>
        <button
          type="button"
          onClick={() => setTab('tools')}
          className={`px-4 py-2 text-xs font-semibold rounded-md flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            tab === 'tools'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Calculator className="w-3.5 h-3.5 text-emerald-700" />
          Outils &amp; Aides Patients
        </button>
      </div>

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Chargement des registres sanitaires nationaux...
        </div>
      ) : tab === 'controls' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Batch Verification List */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 space-y-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Vérifier un lot de médicament (DPM / LNCMQ)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saisissez un nom de médicament ou un numéro de lot (ex : LOT-CG-2026-841,
                  LOT-X24-RET, LOT-ILLICIT-09).
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={lotQuery}
                    onChange={(e) => setLotQuery(e.target.value)}
                    placeholder="Rechercher par N° de lot, médicament ou fabricant..."
                    className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>
                <select
                  value={lotStatusFilter}
                  onChange={(e) => setLotStatusFilter(e.target.value)}
                  className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="ALL">Tous statuts</option>
                  <option value="conforme">Conformes</option>
                  <option value="sous_surveillance">Sous surveillance</option>
                  <option value="rappel_lot">Rappels de lots</option>
                  <option value="faux_suspect">Faux / Illicites</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {filteredControls.map((lot) => (
                <div key={lot.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-mono-tabular text-xs font-bold text-slate-500">
                        {lot.batchNumber} · {lot.distributor}
                      </p>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {lot.medicationName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        DCI : {lot.dci} · {lot.manufacturer} · {lot.citiesAffected}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold whitespace-nowrap ${
                        lot.controlStatus === 'conforme'
                          ? 'text-emerald-700'
                          : lot.controlStatus === 'sous_surveillance'
                          ? 'text-amber-700'
                          : 'text-red-600'
                      }`}
                    >
                      {lot.controlStatus === 'conforme'
                        ? 'Conforme · Certifié'
                        : lot.controlStatus === 'sous_surveillance'
                        ? 'Sous surveillance'
                        : lot.controlStatus === 'rappel_lot'
                        ? 'Rappel immédiat'
                        : 'Alerte contrefaçon'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{lot.reason}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Citizen & Pro Pharmacovigilance Form */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                <FileWarning className="w-3.5 h-3.5" />
                Pharmacovigilance &amp; Lutte contre les faux médicaments
              </p>
              <h2 className="font-display text-lg font-bold text-slate-900 mt-1">
                Signaler un produit suspect ou effet indésirable
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Citoyens, pharmaciens, médecins et infirmiers : transmettez un signalement direct à
                la Direction de la Pharmacie (votre identité reste masquée dans le registre public).
              </p>
            </div>

            {pvTicket && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-800">
                Signalement transmis au Ministère de la Santé. Référence de suivi :{' '}
                <strong className="font-mono-tabular">{pvTicket}</strong>.
              </div>
            )}
            {pvError && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">
                {pvError}
              </div>
            )}

            <form onSubmit={handleSubmitPv} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={pvReporterType}
                  onChange={(e) => setPvReporterType(e.target.value)}
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="Citoyen">Citoyen / Patient</option>
                  <option value="Pharmacien">Pharmacien</option>
                  <option value="Médecin">Médecin</option>
                  <option value="Infirmier / Sage-femme">Infirmier / Sage-femme</option>
                </select>
                <select
                  value={pvCity}
                  onChange={(e) => setPvCity(e.target.value)}
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="Brazzaville">Brazzaville</option>
                  <option value="Pointe-Noire">Pointe-Noire</option>
                  <option value="Dolisie">Dolisie</option>
                  <option value="Nkayi">Nkayi</option>
                  <option value="Ouesso">Ouesso</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={pvName}
                  onChange={(e) => setPvName(e.target.value)}
                  placeholder="Votre nom"
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
                <input
                  type="tel"
                  value={pvPhone}
                  onChange={(e) => setPvPhone(e.target.value)}
                  placeholder="Téléphone (+242...)"
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={pvMed}
                  onChange={(e) => setPvMed(e.target.value)}
                  placeholder="Médicament concerné"
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
                <input
                  type="text"
                  value={pvBatch}
                  onChange={(e) => setPvBatch(e.target.value)}
                  placeholder="N° de lot (si lisible)"
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={pvSource}
                  onChange={(e) => setPvSource(e.target.value)}
                  placeholder="Lieu / Pharmacie / Marché"
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
                <select
                  value={pvSeverity}
                  onChange={(e) => setPvSeverity(e.target.value)}
                  className="h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="Faible">Gêne légère</option>
                  <option value="Modéré">Effet modéré</option>
                  <option value="Grave / Lot suspect">Grave ou lot contrefait</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={pvDesc}
                onChange={(e) => setPvDesc(e.target.value)}
                placeholder="Décrivez l’anomalie d’emballage, la réaction observée ou l’origine suspecte..."
                className="w-full p-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="submit"
                disabled={pvSubmitting}
                className="w-full h-10 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
              >
                {pvSubmitting ? 'Envoi sécurisé...' : 'Transmettre au Ministère de la Santé'}
              </button>
            </form>

            {data.pharmacovigilanceSummary.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <p className="text-xs font-semibold text-slate-900">
                  Derniers retours de pharmacovigilance
                </p>
                {data.pharmacovigilanceSummary.slice(0, 3).map((s) => (
                  <div key={s.id} className="text-xs text-slate-600 flex justify-between gap-2">
                    <span className="truncate">
                      <strong className="font-mono-tabular text-slate-900">{s.ticketCode}</strong> ·{' '}
                      {s.medicationName} ({s.city})
                    </span>
                    <span className="text-emerald-700 font-semibold whitespace-nowrap">
                      {s.status === 'confirmed_recall'
                        ? 'Rappel actif'
                        : s.status === 'under_review'
                        ? 'En analyse'
                        : 'Reçu'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'epidemics' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Bulletin de Surveillance Épidémiologique &amp; Riposte (DGLM)
              </h2>
              <p className="text-xs text-slate-500">
                Alertes sanitaires territoriales et recommandations d’approvisionnement officinal
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={epCityFilter}
                onChange={(e) => setEpCityFilter(e.target.value)}
                className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white"
              >
                <option value="Toutes">Toutes les villes</option>
                {Array.from(new Set(data.epidemicAlerts.map((e) => e.city))).map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onOpenObservatoire}
                className="h-9 px-3.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Voir les courbes mensuelles
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredEpidemics.map((ep) => (
              <article
                key={ep.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      {ep.city} · {ep.department}
                    </span>
                    <span
                      className={`font-bold ${
                        ep.alertLevel === 'Alerte Épidémique' || ep.alertLevel === 'Riposte Active'
                          ? 'text-red-600'
                          : ep.alertLevel === 'Vigilance'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {ep.alertLevel}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900">{ep.diseaseName}</h3>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular text-slate-600">
                    <span>
                      <strong className="text-slate-900">{ep.activeCases}</strong> cas actifs
                    </span>
                    <span>
                      <strong className="text-slate-900">{ep.reportedCases}</strong> déclarés
                    </span>
                    <span>
                      <strong className="text-slate-900">{ep.hospitalizedCases}</strong> hospitalisés
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {ep.preventiveMeasures}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-emerald-700 font-medium">
                    Stocks conseillés : {ep.recommendedStockAlert}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenConsultation({ city: ep.city })}
                    className="font-semibold text-slate-900 hover:underline cursor-pointer"
                  >
                    Médecin à {ep.city} →
                  </button>
                </div>
              </article>
            ))}
          </div>

          {/* National Protocols Preview for Healthcare Professionals */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-700" />
                Protocoles Nationaux de Prise en Charge (Aide aux Médecins &amp; Infirmiers)
              </h3>
              <button
                type="button"
                onClick={onOpenDoctorPro}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Ouvrir le poste médecin →
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.clinicalProtocols.map((prot) => (
                <div key={prot.id} className="p-4 border border-slate-200 rounded-lg bg-slate-50/70 space-y-1.5">
                  <p className="text-[11px] font-semibold text-emerald-700">{prot.ministryReference}</p>
                  <h4 className="text-sm font-bold text-slate-900">{prot.title}</h4>
                  <p className="text-xs text-slate-700">{prot.firstLinePrescription}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : tab === 'corps' ? (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={corpsQuery}
                  onChange={(e) => setCorpsQuery(e.target.value)}
                  placeholder="Rechercher un laboratoire, sage-femme, CNTS, dentiste, infirmier..."
                  className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>
              <select
                value={corpsBranchFilter}
                onChange={(e) => setCorpsBranchFilter(e.target.value)}
                className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50"
              >
                {corpsBranches.map((b) => (
                  <option key={b} value={b}>
                    {b === 'Toutes' ? 'Toutes les branches de santé' : b}
                  </option>
                ))}
              </select>
              <select
                value={corpsCityFilter}
                onChange={(e) => setCorpsCityFilter(e.target.value)}
                className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Toutes">Toutes les villes</option>
                {Array.from(new Set(data.healthCorps.map((h) => h.city))).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setCorps24hOnly((v) => !v)}
                className={`h-10 px-3.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                  corps24hOnly
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Permanence 24h/24
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCorps.map((member) => (
              <article
                key={member.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-700">{member.branchName}</span>
                    <span className="text-slate-500">
                      {member.available24h ? '24h/24' : 'Jour'}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {member.titleOrRole}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {member.facilityName} · {member.city} ({member.district})
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">{member.servicesOffered}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    Agréé MSP
                  </span>
                  <a
                    href={`tel:${member.phone.replace(/\s+/g, '')}`}
                    className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 font-mono-tabular whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {member.phone}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : (
        /* Tab 4: Practical Patient & Family Health Tools */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Tool 1: Pediatric Dosage & SRO Calculator */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
              <Baby className="w-4 h-4" />
              Calculateur Pédiatrique Fièvre &amp; Déshydratation
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Repères de dosage selon le poids de l’enfant
            </h2>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-slate-700">Poids de l’enfant (kg)</label>
                <span className="font-mono-tabular font-bold text-emerald-700 text-base">
                  {childWeightKg} kg
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={45}
                value={childWeightKg}
                onChange={(e) => setChildWeightKg(Number(e.target.value))}
                className="w-full accent-emerald-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50 space-y-1">
                <p className="text-slate-500">Paracétamol (15 mg/kg/prise)</p>
                <p className="font-mono-tabular text-lg font-bold text-slate-900">
                  {paracetamolDoseMg} mg toutes les 6h
                </p>
                <p className="text-slate-500">
                  Max 24h : <strong className="font-mono-tabular">{paracetamolMaxDayMg} mg</strong>
                </p>
              </div>
              <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50 space-y-1">
                <p className="text-slate-500">Réhydratation SRO (diarrhée)</p>
                <p className="font-mono-tabular text-lg font-bold text-emerald-700">
                  {sroDailyMl} ml / 24h
                </p>
                <p className="text-slate-500">Par petites gorgées régulières</p>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Repère indicatif conforme aux abaques pédiatriques : demandez toujours confirmation
              à un pharmacien ou à un médecin en cas de fièvre supérieure à 48h ou chez le
              nourrisson de moins de 3 mois.
            </p>
            <button
              type="button"
              onClick={() => onOpenConsultation({ specialty: 'Pédiatrie' })}
              className="px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer flex items-center gap-1.5"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              Consulter un pédiatre en ligne
            </button>
          </div>

          {/* Tool 2: Insurance Tiers Payant Simulator */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
              <Calculator className="w-4 h-4" />
              Simulateur Assurance Santé Congo (FCFA)
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Estimez votre reste à charge avant d’aller en pharmacie
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  Organisme assureur
                </label>
                <select
                  value={simInsurerId}
                  onChange={(e) => setSimInsurerId(Number(e.target.value))}
                  className="w-full h-10 px-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                >
                  {insurers.map((ins) => (
                    <option key={ins.id} value={ins.id}>
                      {ins.shortName} ({ins.coverageRatePercent}%)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  Montant ordonnance (FCFA)
                </label>
                <input
                  type="number"
                  min={500}
                  step={500}
                  value={simAmountXaf}
                  onChange={(e) => setSimAmountXaf(Math.max(0, Number(e.target.value)))}
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-3.5 border border-emerald-200 rounded-lg bg-emerald-50/70">
                <p className="text-slate-600">
                  Part couverte ({selectedSimInsurer?.shortName || 'Assurance'})
                </p>
                <p className="font-mono-tabular text-lg font-bold text-emerald-700 mt-0.5">
                  {formatXaf(simCovered)}
                </p>
              </div>
              <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50">
                <p className="text-slate-600">Reste à charge patient</p>
                <p className="font-mono-tabular text-lg font-bold text-slate-900 mt-0.5">
                  {formatXaf(simCopay)}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Applicable dans les {selectedSimInsurer?.partnerPharmaciesCount ?? 18} officines
              partenaires sur présentation du code ordonnance RX-CG.
            </p>
          </div>

          {/* Tool 3: Clinical Precautions Checker */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
              <HeartPulse className="w-4 h-4" />
              Vérificateur de Précautions Médicamenteuses
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(PRECAUTION_TOPICS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPrecautionKey(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                    precautionKey === key
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 border border-red-200 rounded-lg bg-red-50/60 text-red-900">
                <strong>À éviter sans avis médical :</strong> {PRECAUTION_TOPICS[precautionKey].avoid}
              </div>
              <div className="p-3.5 border border-emerald-200 rounded-lg bg-emerald-50/60 text-emerald-950">
                <strong>Conduite sûre :</strong> {PRECAUTION_TOPICS[precautionKey].safeGuidance}
              </div>
              <div className="p-3.5 border border-amber-200 rounded-lg bg-amber-50/60 text-amber-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Consulter en urgence si :</strong>{' '}
                  {PRECAUTION_TOPICS[precautionKey].urgentReferral}
                </span>
              </div>
            </div>
          </div>

          {/* Tool 4: PEV Vaccination Calendar */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
              <Syringe className="w-4 h-4" />
              Calendrier Vaccinal Officiel PEV · République du Congo
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Rendez-vous essentiels de vaccination gratuite en CSI
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {PEV_VACCINATION_SCHEDULE.map((row) => (
                <div key={row.age} className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                  <span className="font-semibold text-slate-900 whitespace-nowrap">{row.age}</span>
                  <span className="text-slate-600 sm:text-right">{row.vaccines}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
