import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Building2,
  FileText,
  Phone,
  QrCode,
  ShieldCheck,
  Stethoscope,
  TrendingUp,
  Users,
} from 'lucide-react';
import { cachedApiFetch, formatXaf } from '../lib/api';
import { DiseaseMonthlyStat, HealthInsurer } from '../types';

interface DiseaseStatsResponse {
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
}

interface ObservatoirePortalProps {
  onOpenConsultation: () => void;
  onOpenPrescription: () => void;
  onOpenInsurerSpace: () => void;
  onOpenPharmacistSpace: () => void;
}

export function ObservatoirePortal({
  onOpenConsultation,
  onOpenPrescription,
  onOpenInsurerSpace,
  onOpenPharmacistSpace,
}: ObservatoirePortalProps) {
  const [insurers, setInsurers] = useState<HealthInsurer[]>([]);
  const [stats, setStats] = useState<DiseaseStatsResponse | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedCity, setSelectedCity] = useState<string>('Toutes');
  const [selectedCategory, setSelectedCategory] = useState<string>('Toutes');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedMonth !== 'ALL') params.set('month', selectedMonth);
      if (selectedCity !== 'Toutes') params.set('city', selectedCity);
      if (selectedCategory !== 'Toutes') params.set('category', selectedCategory);

      const [insRes, statsRes] = await Promise.all([
        cachedApiFetch<HealthInsurer[]>('/api/insurers'),
        cachedApiFetch<DiseaseStatsResponse>(`/api/stats/diseases?${params.toString()}`),
      ]);
      setInsurers(insRes.data);
      setStats(statsRes.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les données de santé et assurances.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedCity, selectedCategory]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalCasesDisplayed =
    stats?.totalsByDisease.reduce((sum, d) => sum + d.totalCases, 0) ?? 0;
  const totalPrescriptionsDisplayed =
    stats?.totalsByDisease.reduce((sum, d) => sum + d.totalPrescriptions, 0) ?? 0;
  const maxMonthCases = Math.max(
    1,
    ...(stats?.totalsByMonth.map((m) => m.totalCases) ?? [1])
  );

  return (
    <div className="space-y-12">
      {/* 1. Header Banner */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold text-emerald-700">
              Observatoire Sanitaire & Tiers Payant · République du Congo
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
              Statistiques mensuelles des maladies, assurances santé & circuit ordonnance numérique
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Une plateforme unifiée pour orienter les citoyens, anticiper les besoins en médicaments
              des pharmacies, accélérer la coordination médicale et offrir aux assurances congolaises
              un aperçu vérifié des prescriptions avant délivrance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenInsurerSpace}
              className="px-4 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              Espace Assureurs Santé
            </button>
            <button
              type="button"
              onClick={onOpenPharmacistSpace}
              className="px-4 py-2.5 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Scanner d’ordonnance (Pharmacie)
            </button>
          </div>
        </div>

        {/* Summary KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Cas suivis (période filtrée)</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {totalCasesDisplayed.toLocaleString('fr-FR')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Ordonnances associées</p>
            <p className="font-mono-tabular text-2xl font-bold text-emerald-700 mt-1">
              {totalPrescriptionsDisplayed.toLocaleString('fr-FR')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Assurances & mutuelles actives</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {insurers.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Villes surveillées en continu</p>
            <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
              {stats?.cities.length ?? 5}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {/* 2. Monthly Disease Statistics Explorer */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-emerald-700">
              01. Épidémiologie Mensuelle (Données anonymisées)
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
              Statistiques des maladies par mois et par ville
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Filtrer par mois"
              className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              <option value="ALL">Tous les mois (Juil – Déc 2026)</option>
              {(stats?.months ?? []).map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              aria-label="Filtrer par ville"
              className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              <option value="Toutes">Toutes les villes</option>
              {(stats?.cities ?? []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filtrer par pathologie"
              className="h-10 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              <option value="Toutes">Toutes les pathologies</option>
              {(stats?.categories ?? []).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading || !stats ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
            Chargement des statistiques mensuelles...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Monthly Trend Bars */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-700" />
                  Courbe mensuelle des cas
                </h3>
                <span className="text-xs text-slate-500">{selectedCity}</span>
              </div>

              <div className="space-y-3.5">
                {stats.totalsByMonth.map((m) => {
                  const pct = Math.round((m.totalCases / maxMonthCases) * 100);
                  const isActive = selectedMonth === m.monthKey;
                  return (
                    <button
                      key={m.monthKey}
                      type="button"
                      onClick={() =>
                        setSelectedMonth((prev) => (prev === m.monthKey ? 'ALL' : m.monthKey))
                      }
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'border-emerald-700 bg-emerald-50/50'
                          : 'border-slate-100 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-slate-900">{m.monthLabel}</span>
                        <span className="font-mono-tabular text-slate-600">
                          <strong className="text-slate-900">{m.totalCases}</strong> cas ·{' '}
                          {m.totalConsultations} téléconsult.
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-700 rounded-full"
                          style={{ width: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                Cliquez sur un mois pour isoler le détail par pathologie.
              </p>
            </div>

            {/* Pathology Breakdown Table */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-700" />
                  Répartition par maladie & coût moyen de traitement
                </h3>
                <span className="font-mono-tabular text-xs text-slate-500">
                  {stats.totalsByDisease.length} groupe(s)
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Pathologie</th>
                      <th className="py-3 px-4 text-right">Cas</th>
                      <th className="py-3 px-4 text-right">Ordonnances</th>
                      <th className="py-3 px-4 text-right">Coût moyen</th>
                      <th className="py-3 px-4">Vigilance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {stats.totalsByDisease.map((d) => (
                      <tr key={d.category} className="hover:bg-slate-50">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{d.diseaseName}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{d.preventionTip}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                          {d.totalCases.toLocaleString('fr-FR')}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-700">
                          {d.totalPrescriptions.toLocaleString('fr-FR')}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-emerald-700 font-semibold">
                          {formatXaf(d.avgCostXaf)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold">
                          <span
                            className={
                              d.alertLevel === 'Élevé'
                                ? 'text-red-600'
                                : d.alertLevel === 'Modéré'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }
                          >
                            {d.alertLevel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Congolese Health Insurers Directory */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-emerald-700">
              02. Assurances Santé & Mutuelles Partenaires au Congo
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
              Organismes connectés à l’aperçu d’ordonnance numérique
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenInsurerSpace}
            className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Ouvrir le portail assureur</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {insurers.map((ins) => (
            <article
              key={ins.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-emerald-700">
                      {ins.insurerType} · {ins.city}
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                      {ins.name}
                    </h3>
                  </div>
                  <span className="font-mono-tabular text-sm font-bold text-emerald-700 shrink-0">
                    {ins.coverageRatePercent}%
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{ins.coveredServices}</p>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Plafond annuel pharmacie</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {formatXaf(ins.annualCeilingXaf)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Officines conventionnées</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {ins.partnerPharmaciesCount} officines
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500 truncate pr-2">{ins.address}</span>
                  <a
                    href={`tel:${ins.phone.replace(/\s+/g, '')}`}
                    className="font-mono-tabular font-semibold text-emerald-700 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Phone className="w-3 h-3" />
                    Appeler
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 4. Value Matrix for All 4 Actors */}
      <section className="space-y-5">
        <div>
          <p className="text-xs font-medium text-emerald-700">
            03. Parcours Complet de Soins au Congo
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
            Ce que PharmaGarde Congo apporte à chaque acteur
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <Users className="w-5 h-5 text-emerald-700" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Citoyens & Patients
              </h3>
              <ul className="text-xs text-slate-600 space-y-1.5 leading-relaxed">
                <li>Localisation GPS des pharmacies de garde et prix en FCFA</li>
                <li>Téléconsultation médecin de garde / spécialiste sans déplacement</li>
                <li>Code QR ordonnance RX-CG avec calcul immédiat du reste à charge assurance</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={onOpenConsultation}
              className="w-full h-9 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              Consulter un médecin
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <QrCode className="w-5 h-5 text-emerald-700" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Pharmaciens d’Officine
              </h3>
              <ul className="text-xs text-slate-600 space-y-1.5 leading-relaxed">
                <li>Ligne directe de scan d’ordonnance numérique (RX-CG / QR)</li>
                <li>Vérification automatique de la disponibilité du lot et part assureur</li>
                <li>Tendances mensuelles des pathologies locales pour anticiper CAMEPS / Laborex</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={onOpenPharmacistSpace}
              className="w-full h-9 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Scanner une ordonnance
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <Stethoscope className="w-5 h-5 text-emerald-700" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Médecins & Urgentistes
              </h3>
              <ul className="text-xs text-slate-600 space-y-1.5 leading-relaxed">
                <li>Émission d’ordonnances numériques traçables avec code unique RX-CG</li>
                <li>Transmission simultanée à l’assurance du patient et aux officines</li>
                <li>Suivi épidémiologique par ville (paludisme, bronchiolites, HTA, diabète)</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={onOpenPrescription}
              className="w-full h-9 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Déposer une ordonnance
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Assurances & Mutuelles
              </h3>
              <ul className="text-xs text-slate-600 space-y-1.5 leading-relaxed">
                <li>Premier aperçu des ordonnances dès la prescription médicale</li>
                <li>Pré-approbation ou validation tiers payant avant passage en caisse</li>
                <li>Contrôle anti-fraude par horodatage du scan officinal et suivi mensuel</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={onOpenInsurerSpace}
              className="w-full h-9 text-xs font-semibold border border-emerald-700 bg-emerald-50 text-emerald-800 rounded-lg hover:bg-emerald-100 cursor-pointer"
            >
              Portail Assureur
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
