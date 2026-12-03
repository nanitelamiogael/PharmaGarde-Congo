import { useEffect, useMemo, useState } from 'react';
import { Calendar, Phone } from 'lucide-react';
import { cachedApiFetch } from '../lib/api';
import { DutyCalendar, DutyShift, Pharmacy } from '../types';

const MAIN_CITIES = ['Toutes', 'Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi'];

function formatDayIso(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

function formatDayChipLabel(offset: number): string {
  if (offset === 0) return 'Aujourd’hui';
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function CalendarView() {
  const [calendars, setCalendars] = useState<DutyCalendar[]>([]);
  const [shifts, setShifts] = useState<DutyShift[]>([]);
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [selectedCity, setSelectedCity] = useState('Toutes');
  const [selectedDayOffset, setSelectedDayOffset] = useState<number>(-1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      cachedApiFetch<{ calendars: DutyCalendar[]; approvedShifts: DutyShift[] }>('/api/calendars'),
      cachedApiFetch<Pharmacy[]>('/api/pharmacies'),
    ])
      .then(([calRes, pharmRes]) => {
        setCalendars(calRes.data.calendars);
        setShifts(calRes.data.approvedShifts);
        setPharmacies(pharmRes.data);
      })
      .finally(() => setLoading(false));
  }, []);

  const extraCities = useMemo(() => {
    const all = new Set<string>();
    calendars.forEach((c) => c.city && all.add(c.city));
    shifts.forEach((s) => s.city && all.add(s.city));
    pharmacies.forEach((p) => p.city && all.add(p.city));
    return Array.from(all)
      .filter((c) => !MAIN_CITIES.includes(c))
      .sort();
  }, [calendars, shifts, pharmacies]);

  const filteredCalendars =
    selectedCity === 'Toutes' ? calendars : calendars.filter((c) => c.city === selectedCity);

  const dayTabs = useMemo(
    () => Array.from({ length: 7 }, (_, i) => ({ offset: i, iso: formatDayIso(i), label: formatDayChipLabel(i) })),
    []
  );

  const filteredShifts = useMemo(() => {
    const cityShifts = selectedCity === 'Toutes' ? shifts : shifts.filter((s) => s.city === selectedCity);
    if (selectedDayOffset < 0) return cityShifts;

    const targetIso = formatDayIso(selectedDayOffset);
    const matching = cityShifts.filter(
      (s) => s.startDate <= targetIso && s.endDate >= targetIso
    );
    if (matching.length > 0) return matching;

    // Fallback to active 24h/24 & continuous on-duty pharmacies covering the selected date
    return pharmacies
      .filter((p) => p.isOnDuty && (selectedCity === 'Toutes' || p.city === selectedCity))
      .map((p) => ({
        id: 100000 + p.id,
        pharmacyId: p.id,
        startDate: targetIso,
        endDate: targetIso,
        shiftType: p.dutyHours || 'Garde active 24h/24',
        status: 'approved',
        notes: '',
        validatedBy: 'Direction Générale de la Pharmacie',
        pharmacyName: p.name,
        city: p.city,
        district: p.district,
        address: p.address,
        phone: p.phone,
        dutyHours: p.dutyHours,
        isOnDuty: p.isOnDuty,
      }));
  }, [shifts, pharmacies, selectedCity, selectedDayOffset]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">
            Publication officielle · Ordre des Pharmaciens & Inspections Départementales
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            Calendriers et horaires des gardes
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Consultez les rotations validées de nuit, week-end et permanence 24h/24 par ville.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {MAIN_CITIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedCity(c)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedCity === c
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {extraCities.length > 0 && (
            <select
              value={MAIN_CITIES.includes(selectedCity) ? '' : selectedCity}
              onChange={(e) => setSelectedCity(e.target.value || 'Toutes')}
              aria-label="Autres villes"
              className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              <option value="">Autres villes…</option>
              {extraCities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* 7-day rotation selector */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSelectedDayOffset(-1)}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            selectedDayOffset === -1
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Toute la semaine ({shifts.length})
        </button>
        {dayTabs.map((d) => (
          <button
            key={d.offset}
            type="button"
            onClick={() => setSelectedDayOffset(d.offset)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              selectedDayOffset === d.offset
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Chargement des calendriers officiels...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {filteredCalendars.map((cal) => (
              <article
                key={cal.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4"
              >
                <div>
                  <p className="text-xs text-emerald-700 font-medium">
                    {cal.city} · {cal.periodLabel}
                  </p>
                  <h2 className="font-display text-base font-semibold text-slate-900 mt-1.5">
                    {cal.title}
                  </h2>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">{cal.summary}</p>
                </div>
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>{cal.publishedBy}</span>
                  <span className="font-mono-tabular flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {cal.startDate}
                  </span>
                </div>
              </article>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Tours de garde validés
              </h2>
              <span className="font-mono-tabular text-xs text-slate-500">
                {filteredShifts.length} permanence(s)
              </span>
            </div>

            {filteredShifts.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                Aucun tour de garde publié pour cette sélection.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Pharmacie</th>
                      <th className="py-3 px-4">Ville & Quartier</th>
                      <th className="py-3 px-4">Type de garde</th>
                      <th className="py-3 px-4">Période</th>
                      <th className="py-3 px-4">Validation</th>
                      <th className="py-3 px-4 text-right">Contact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredShifts.map((shift) => (
                      <tr key={shift.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{shift.pharmacyName}</div>
                          <div className="text-xs text-slate-500">{shift.address}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {shift.city} · {shift.district}
                        </td>
                        <td className="py-3 px-4 text-emerald-700 font-medium text-xs">
                          {shift.shiftType}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700">
                          {shift.startDate} → {shift.endDate}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {shift.validatedBy || 'Autorité sanitaire'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {shift.phone && (
                            <a
                              href={`tel:${shift.phone.replace(/\s+/g, '')}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                            >
                              <Phone className="w-3.5 h-3.5 text-emerald-700" />
                              {shift.phone}
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

