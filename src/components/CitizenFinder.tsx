import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  ExternalLink,
  FileText,
  Home,
  Lock,
  MapPin,
  Navigation,
  Phone,
  Pill,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Stethoscope,
  Video,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  apiFetch,
  cachedApiFetch,
  formatXaf,
  haversineKm,
  matchesQueryWithAliases,
} from '../lib/api';
import {
  ActivePortal,
  AppNotification,
  BasketItem,
  CatalogProduct,
  Doctor,
  HealthFacility,
  HealthInsurer,
  MedicationSearchHit,
  Pharmacy,
  RouteInfo,
} from '../types';
import { PharmacyMap } from './PharmacyMap';
import { useAuth } from '../context/AuthContext';
import type { DoctorInitialFilter } from './ConsultationPortal';

const MAIN_CITIES = ['Toutes', 'Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi'];

const CITY_ANCHORS: Record<string, { lat: number; lng: number }> = {
  Brazzaville: { lat: -4.2672, lng: 15.2745 },
  'Pointe-Noire': { lat: -4.7787, lng: 11.8664 },
  Dolisie: { lat: -4.1994, lng: 12.6682 },
  Nkayi: { lat: -4.1831, lng: 13.2852 },
  Ouesso: { lat: 1.6136, lng: 16.0517 },
  Owando: { lat: -0.4819, lng: 15.8999 },
  Oyo: { lat: -1.1603, lng: 15.9708 },
  Madingou: { lat: -4.1536, lng: 13.55 },
  Sibiti: { lat: -3.6819, lng: 13.3499 },
  Impfondo: { lat: 1.6381, lng: 18.0667 },
};

interface CitizenFinderProps {
  basketCount: number;
  onAddToBasket: (item: BasketItem) => void;
  onOpenBasket: () => void;
  onNavigate: (portal: ActivePortal) => void;
  onOpenConsultation: (filter?: DoctorInitialFilter) => void;
  onOpenInsurerPro?: () => void;
}

export function CitizenFinder({
  basketCount,
  onAddToBasket,
  onOpenBasket,
  onNavigate,
  onOpenConsultation,
  onOpenInsurerPro,
}: CitizenFinderProps) {
  const { appUser, refreshProfile } = useAuth();
  const locatorRef = useRef<HTMLElement | null>(null);

  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);
  const [featuredProducts, setFeaturedProducts] = useState<CatalogProduct[]>([]);
  const [doctorsPreview, setDoctorsPreview] = useState<Doctor[]>([]);
  const [facilitiesPreview, setFacilitiesPreview] = useState<HealthFacility[]>([]);
  const [insurersPreview, setInsurersPreview] = useState<HealthInsurer[]>([]);
  const [diseaseSummary, setDiseaseSummary] = useState<
    Array<{
      category: string;
      diseaseName: string;
      totalCases: number;
      avgCostXaf: number;
      alertLevel: string;
    }>
  >([]);
  const [officialNotice, setOfficialNotice] = useState<AppNotification | null>(null);
  const [showEmergencyInfo, setShowEmergencyInfo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'pharmacies' | 'medications'>('pharmacies');
  const [selectedCity, setSelectedCity] = useState<string>('Toutes');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [onDutyOnly, setOnDutyOnly] = useState<boolean>(false);
  const [sortMode, setSortMode] = useState<'nearest' | 'on_duty'>('nearest');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [heroQuery, setHeroQuery] = useState<string>('');
  const [pharmacyStockFilter, setPharmacyStockFilter] = useState<string>('');
  const [expandedCardId, setExpandedCardId] = useState<number | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(10);

  const [medResults, setMedResults] = useState<MedicationSearchHit[]>([]);
  const [medLoading, setMedLoading] = useState(false);

  const [selectedPharmacy, setSelectedPharmacy] = useState<Pharmacy | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>({
    lat: -4.2672,
    lng: 15.2745,
  });
  const [gpsStatus, setGpsStatus] = useState<string>('Position : Centre Brazzaville');
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  // Quick single-item inquiry form
  const [citizenName, setCitizenName] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [requestMedName, setRequestMedName] = useState('');
  const [requestQty, setRequestQty] = useState(1);
  const [requestNote, setRequestNote] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [basketToast, setBasketToast] = useState<string | null>(null);

  useEffect(() => {
    if (appUser) {
      setCitizenName((prev) => prev || appUser.displayName || '');
      setCitizenPhone((prev) => prev || appUser.phone || '');
    }
  }, [appUser]);

  const pickBestPharmacy = useCallback(
    (list: Pharmacy[], anchor: { lat: number; lng: number } | null) => {
      if (list.length === 0) return null;
      const sorted = [...list].sort((a, b) => {
        if (anchor) {
          const distA = haversineKm(anchor.lat, anchor.lng, a.latitude, a.longitude);
          const distB = haversineKm(anchor.lat, anchor.lng, b.latitude, b.longitude);
          const scoreA = distA + (a.isOnDuty ? 0 : 12);
          const scoreB = distB + (b.isOnDuty ? 0 : 12);
          return scoreA - scoreB;
        }
        return Number(b.isOnDuty) - Number(a.isOnDuty);
      });
      return sorted[0] ?? null;
    },
    []
  );

  const loadData = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [pharmRes, catalogRes, noticeRes, doctorsRes, facilitiesRes, insurersRes, statsRes] =
          await Promise.all([
            cachedApiFetch<Pharmacy[]>('/api/pharmacies', { forceRefresh }),
            cachedApiFetch<CatalogProduct[]>('/api/catalog', { forceRefresh }),
            cachedApiFetch<AppNotification | null>('/api/notices/latest', { forceRefresh }).catch(
              () => ({ data: null, syncedAt: Date.now(), fromCache: true })
            ),
            cachedApiFetch<Doctor[]>('/api/doctors', { forceRefresh }).catch(() => ({
              data: [],
              syncedAt: Date.now(),
              fromCache: true,
            })),
            cachedApiFetch<HealthFacility[]>('/api/facilities', { forceRefresh }).catch(() => ({
              data: [],
              syncedAt: Date.now(),
              fromCache: true,
            })),
            cachedApiFetch<HealthInsurer[]>('/api/insurers', { forceRefresh }).catch(() => ({
              data: [],
              syncedAt: Date.now(),
              fromCache: true,
            })),
            cachedApiFetch<{
              totalsByDisease?: Array<{
                category: string;
                diseaseName: string;
                totalCases: number;
                avgCostXaf: number;
                alertLevel: string;
              }>;
            }>('/api/stats/diseases?month=2026-12', { forceRefresh }).catch(() => ({
              data: { totalsByDisease: [] },
              syncedAt: Date.now(),
              fromCache: true,
            })),
          ]);
        const pharmList = pharmRes.data;
        const catalogList = catalogRes.data;
        setPharmacies(pharmList);
        setCatalogProducts(catalogList);
        setFeaturedProducts(catalogList.filter((c) => c.totalQuantity > 0).slice(0, 4));
        setOfficialNotice(noticeRes.data);
        setDoctorsPreview(doctorsRes.data);
        setFacilitiesPreview(facilitiesRes.data.slice(0, 3));
        setInsurersPreview(insurersRes.data.slice(0, 6));
        setDiseaseSummary((statsRes.data.totalsByDisease ?? []).slice(0, 5));
        setSelectedPharmacy((prev) => {
          if (prev) {
            return (
              pharmList.find((p) => p.id === prev.id) ?? pickBestPharmacy(pharmList, userLocation)
            );
          }
          return pickBestPharmacy(pharmList, userLocation);
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur de chargement des pharmacies.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [pickBestPharmacy, userLocation]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Compute instant client-side medication matches across cached pharmacy inventories with alias support
  useEffect(() => {
    if (viewMode !== 'medications') return;
    const medIdFilter = selectedProductId ? Number(selectedProductId) : null;
    const hits: MedicationSearchHit[] = [];

    for (const p of pharmacies) {
      if (selectedCity !== 'Toutes' && p.city !== selectedCity) continue;
      if (selectedDistrict && p.district !== selectedDistrict) continue;
      if (onDutyOnly && !p.isOnDuty) continue;

      for (const item of p.inventory) {
        if (medIdFilter && item.medicationId !== medIdFilter) continue;
        if (searchQuery.trim()) {
          const blob = `${item.medicationName} ${item.genericName} ${item.category} ${p.name} ${p.district} ${p.city}`;
          if (!matchesQueryWithAliases(searchQuery, blob)) continue;
        }
        hits.push({
          inventoryId: item.id,
          quantity: item.quantity,
          priceXaf: item.priceXaf,
          status: item.status,
          updatedAt: item.updatedAt,
          medicationId: item.medicationId,
          medicationName: item.medicationName,
          genericName: item.genericName,
          category: item.category,
          dosage: item.dosage,
          form: item.form,
          manufacturer: item.manufacturer,
          description: item.description,
          requiresPrescription: item.requiresPrescription,
          pharmacyId: p.id,
          pharmacyName: p.name,
          city: p.city,
          district: p.district,
          address: p.address,
          phone: p.phone,
          latitude: p.latitude,
          longitude: p.longitude,
          isOnDuty: p.isOnDuty,
          dutyHours: p.dutyHours,
        });
      }
    }

    hits.sort((a, b) => {
      if (a.isOnDuty !== b.isOnDuty) return a.isOnDuty ? -1 : 1;
      if ((a.quantity > 0) !== (b.quantity > 0)) return a.quantity > 0 ? -1 : 1;
      return a.priceXaf - b.priceXaf;
    });

    setMedResults(hits);
    setMedLoading(false);
  }, [
    viewMode,
    searchQuery,
    selectedCity,
    selectedDistrict,
    selectedProductId,
    onDutyOnly,
    pharmacies,
  ]);

  const extraCities = useMemo(() => {
    const all = Array.from(new Set(pharmacies.map((p) => p.city)));
    return all.filter((c) => !MAIN_CITIES.includes(c)).sort();
  }, [pharmacies]);

  const availableDistricts = useMemo(() => {
    const set = new Set<string>();
    for (const p of pharmacies) {
      if (selectedCity === 'Toutes' || p.city === selectedCity) {
        if (p.district) set.add(p.district);
      }
    }
    return Array.from(set).sort();
  }, [pharmacies, selectedCity]);

  const filteredPharmacies = useMemo(() => {
    const medIdFilter = selectedProductId ? Number(selectedProductId) : null;
    return pharmacies
      .filter((p) => {
        if (selectedCity !== 'Toutes' && p.city !== selectedCity) return false;
        if (selectedDistrict && p.district !== selectedDistrict) return false;
        if (onDutyOnly && !p.isOnDuty) return false;
        if (medIdFilter) {
          const hasProduct = p.inventory.some(
            (i) => i.medicationId === medIdFilter && i.quantity > 0
          );
          if (!hasProduct) return false;
        }
        if (!searchQuery.trim()) return true;
        const pharmacyText = `${p.name} ${p.district} ${p.address} ${p.city}`;
        if (matchesQueryWithAliases(searchQuery, pharmacyText)) return true;
        return p.inventory.some((i) =>
          matchesQueryWithAliases(
            searchQuery,
            `${i.medicationName} ${i.genericName} ${i.category}`
          )
        );
      })
      .sort((a, b) => {
        if (sortMode === 'on_duty' && a.isOnDuty !== b.isOnDuty) {
          return a.isOnDuty ? -1 : 1;
        }
        if (userLocation) {
          const distA = haversineKm(userLocation.lat, userLocation.lng, a.latitude, a.longitude);
          const distB = haversineKm(userLocation.lat, userLocation.lng, b.latitude, b.longitude);
          if (Math.abs(distA - distB) > 1.5) return distA - distB;
          if (a.isOnDuty !== b.isOnDuty) return a.isOnDuty ? -1 : 1;
          return distA - distB;
        }
        return Number(b.isOnDuty) - Number(a.isOnDuty);
      });
  }, [
    pharmacies,
    selectedCity,
    selectedDistrict,
    selectedProductId,
    onDutyOnly,
    searchQuery,
    userLocation,
    sortMode,
  ]);

  const visiblePharmacies = useMemo(
    () => filteredPharmacies.slice(0, visibleLimit),
    [filteredPharmacies, visibleLimit]
  );

  const filteredSelectedInventory = useMemo(() => {
    if (!selectedPharmacy) return [];
    if (!pharmacyStockFilter.trim()) return selectedPharmacy.inventory;
    return selectedPharmacy.inventory.filter((i) =>
      matchesQueryWithAliases(
        pharmacyStockFilter,
        `${i.medicationName} ${i.genericName} ${i.category}`
      )
    );
  }, [selectedPharmacy, pharmacyStockFilter]);

  const scrollToLocator = () => {
    locatorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(heroQuery);
    setVisibleLimit(10);
    if (heroQuery.trim()) {
      setViewMode('medications');
    } else {
      setViewMode('pharmacies');
    }
    scrollToLocator();
  };

  const handleCitySelect = (city: string) => {
    setSelectedCity(city);
    setSelectedDistrict('');
    setVisibleLimit(10);
    setRouteInfo(null);
    const nextAnchor =
      city !== 'Toutes' && CITY_ANCHORS[city] ? CITY_ANCHORS[city] : CITY_ANCHORS.Brazzaville;
    setUserLocation(nextAnchor);
    setGpsStatus(city === 'Toutes' ? 'Position : Centre Brazzaville' : `Position : ${city}`);

    const cityList =
      city === 'Toutes' ? pharmacies : pharmacies.filter((p) => p.city === city);
    const target = pickBestPharmacy(cityList, nextAnchor);
    if (target) {
      setSelectedPharmacy(target);
      setPharmacyStockFilter('');
    }
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Géolocalisation non prise en charge.');
      return;
    }
    setGpsStatus('Détection GPS en cours...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setGpsStatus('Position GPS en direct');
        const best = pickBestPharmacy(filteredPharmacies, coords);
        if (best) setSelectedPharmacy(best);
      },
      () => {
        const fallback = CITY_ANCHORS[selectedCity] ?? CITY_ANCHORS.Brazzaville;
        setUserLocation(fallback);
        setGpsStatus('Centré sur la ville active');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const handleComputeRoute = async (target: Pharmacy) => {
    setSelectedPharmacy(target);
    const origin = userLocation ?? CITY_ANCHORS[target.city] ?? CITY_ANCHORS.Brazzaville;
    setRouteLoading(true);
    try {
      const params = new URLSearchParams({
        fromLat: String(origin.lat),
        fromLng: String(origin.lng),
        toLat: String(target.latitude),
        toLng: String(target.longitude),
      });
      const data = await apiFetch<RouteInfo>(`/api/route?${params.toString()}`);
      setRouteInfo(data);
    } catch {
      setRouteInfo(null);
    } finally {
      setRouteLoading(false);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPharmacy) return;
    setRequestSubmitting(true);
    setRequestFeedback(null);
    try {
      const matchedInv = selectedPharmacy.inventory.find(
        (i) => i.medicationName.toLowerCase() === requestMedName.trim().toLowerCase()
      );
      await apiFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          pharmacyId: selectedPharmacy.id,
          medicationId: matchedInv?.medicationId ?? null,
          citizenName,
          citizenPhone,
          medicationName: requestMedName,
          quantityRequested: requestQty,
          unitPriceXaf: matchedInv?.priceXaf ?? 0,
          note: requestNote,
        }),
      });
      setRequestFeedback({
        type: 'ok',
        text: `Demande transmise à ${selectedPharmacy.name}. La pharmacie a été notifiée en temps réel.`,
      });
      setRequestMedName('');
      setRequestNote('');
      setRequestQty(1);
      if (appUser) {
        await refreshProfile();
      }
    } catch (err) {
      setRequestFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de l’envoi.',
      });
    } finally {
      setRequestSubmitting(false);
    }
  };

  const onDutyCount = pharmacies.filter((p) => p.isOnDuty).length;
  const totalAvailableLots = pharmacies.reduce(
    (sum, p) => sum + p.inventory.filter((i) => i.quantity > 0).length,
    0
  );
  const citiesCovered = new Set(pharmacies.map((p) => p.city)).size;

  return (
    <div className="space-y-12">
      {/* 1. Full-Bleed Editorial Homepage Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[440px] flex items-center"
      >
        <img
          src="/src/assets/images/pharmacist_dispensary_care_1796140408705.jpg"
          alt="Équipe officinale PharmaGarde Congo"
          referrerPolicy="no-referrer"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-900/82 to-slate-900/40" />

        <div className="relative z-10 max-w-3xl px-6 sm:px-12 py-12 space-y-6 text-white w-full">
          <p className="text-xs font-semibold tracking-wide text-[#D9F99D]">
            Service continu 24h/24 · Réseau officinal de la République du Congo
          </p>

          <h1
            className="font-display font-extrabold tracking-tight leading-[1.08]"
            style={{ fontSize: 'clamp(2.2rem, 4vw, 3.4rem)', textWrap: 'balance' }}
          >
            Votre santé, accompagnée avec soin partout au Congo
          </h1>

          <p className="text-slate-200 text-[15px] sm:text-base leading-relaxed max-w-xl">
            Localisez immédiatement une pharmacie de garde, vérifiez les stocks réels en FCFA,
            réglez par MTN MoMo ou Airtel Money sous séquestre et tracez votre itinéraire GPS.
          </p>

          {/* Direct Homepage Search Box */}
          <form
            onSubmit={handleHeroSearchSubmit}
            className="bg-white/95 p-1.5 rounded-xl flex flex-col sm:flex-row gap-2 max-w-2xl shadow-lg"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="Rechercher un médicament (Coartem, Doliprane...) ou un quartier"
                className="w-full h-11 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-500 bg-transparent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-11 px-5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Vérifier les stocks
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setOnDutyOnly(true);
                setViewMode('pharmacies');
                scrollToLocator();
              }}
              className="px-5 py-3 text-sm font-semibold bg-[#D9F99D] text-slate-950 rounded-lg hover:bg-[#BEF264] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <span>Trouver une garde maintenant</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('prescription')}
              className="px-5 py-3 text-sm font-semibold border border-white/45 bg-white/10 text-white rounded-lg hover:bg-white/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              Envoyer mon ordonnance
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 pt-1 text-xs sm:text-sm text-slate-100 max-w-xl">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#D9F99D] shrink-0" />
              <span>Pharmacien de garde vérifié</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#D9F99D] shrink-0" />
              <span>Paiement MTN MoMo & Airtel Money</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#D9F99D] shrink-0" />
              <span>Ordonnance préparée en 30 min</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#D9F99D] shrink-0" />
              <span>Itinéraire GPS & appel direct</span>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. Interactive 4-Column Proof & Quick-Jump Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <button
          type="button"
          onClick={() => {
            setOnDutyOnly(true);
            setViewMode('pharmacies');
            scrollToLocator();
          }}
          className="text-left border-t-2 border-emerald-700 pt-4 hover:bg-white/70 rounded-b-lg p-2 -m-2 transition-colors cursor-pointer"
        >
          <p className="font-display font-bold text-3xl text-slate-900 tabular-nums">
            {onDutyCount}
          </p>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-snug">
            officines de garde actives cette nuit sur le territoire
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('catalog')}
          className="text-left border-t-2 border-emerald-700 pt-4 hover:bg-white/70 rounded-b-lg p-2 -m-2 transition-colors cursor-pointer"
        >
          <p className="font-display font-bold text-3xl text-slate-900 tabular-nums">
            {totalAvailableLots}+
          </p>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-snug">
            lots de médicaments et parapharmacie en stock réel
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('prescription')}
          className="text-left border-t-2 border-emerald-700 pt-4 hover:bg-white/70 rounded-b-lg p-2 -m-2 transition-colors cursor-pointer"
        >
          <p className="font-display font-bold text-3xl text-slate-900 tabular-nums">30 min</p>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-snug">
            pour préparer votre ordonnance au comptoir de garde
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            handleCitySelect('Toutes');
            setOnDutyOnly(false);
            scrollToLocator();
          }}
          className="text-left border-t-2 border-emerald-700 pt-4 hover:bg-white/70 rounded-b-lg p-2 -m-2 transition-colors cursor-pointer"
        >
          <p className="font-display font-bold text-3xl text-slate-900 tabular-nums">
            {citiesCovered} villes
          </p>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-snug">
            couvertes en direct avec géolocalisation OpenStreetMap
          </p>
        </button>
      </section>

      {/* 2b. Official Direction Notice & SAMU 118 Utility Strip */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-9 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-emerald-700">
              Information officielle · Direction de la Pharmacie
            </p>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              {officialNotice?.title || 'Permanence nocturne et continuité des gardes au Congo'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {officialNotice?.message ||
                'Avant de vous déplacer de nuit, confirmez l’horaire de garde par appel direct ou vérifiez la disponibilité du traitement en stock réel.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 text-slate-800 hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Actualisation...' : 'Actualiser les gardes'}
          </button>
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-red-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                Urgences médicales
              </p>
              <p className="font-display text-lg font-bold text-slate-900 mt-0.5 font-mono-tabular">
                SAMU Congo · 118
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowEmergencyInfo((v) => !v)}
              className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap cursor-pointer"
            >
              {showEmergencyInfo ? 'Masquer' : 'Numéros utiles'}
            </button>
          </div>
          {showEmergencyInfo ? (
            <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-2">
              <p>
                SAMU / Secours :{' '}
                <a href="tel:118" className="font-mono-tabular font-semibold text-slate-900">
                  118
                </a>
              </p>
              <p>
                CHU Brazzaville :{' '}
                <a
                  href="tel:+242066684100"
                  className="font-mono-tabular font-semibold text-slate-900"
                >
                  +242 06 668 41 00
                </a>
              </p>
            </div>
          ) : (
            <a
              href="tel:118"
              className="w-full py-2 px-3 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 text-center"
            >
              Appeler le 118
            </a>
          )}
        </div>
      </section>

      {/* 3. Interactive Locator, Map & Live Stocks Section */}
      <section ref={locatorRef} id="carte-officines" className="space-y-6 scroll-mt-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleLimit(10);
                }}
                placeholder="Filtrer par produit (Coartem, palu, asthme...), pharmacie ou quartier"
                className="w-full h-11 pl-10 pr-4 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'pharmacies' ? 'medications' : 'pharmacies')}
                className="h-11 px-4 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap flex items-center gap-2 cursor-pointer"
              >
                <Pill className="w-4 h-4 text-emerald-700" />
                {viewMode === 'pharmacies' ? 'Comparer par médicament' : 'Vue Carte & Officines'}
              </button>

              <button
                type="button"
                onClick={handleUseBrowserGps}
                className="h-11 px-3.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Crosshair className="w-4 h-4 text-emerald-700" />
                <span>{gpsStatus}</span>
              </button>

              <button
                type="button"
                onClick={onOpenBasket}
                className="h-11 px-4 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                Panier ({basketCount})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {MAIN_CITIES.map((city) => (
                  <button
                    key={city}
                    type="button"
                    onClick={() => handleCitySelect(city)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCity === city
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {city}
                  </button>
                ))}
              </div>

              {extraCities.length > 0 && (
                <select
                  value={MAIN_CITIES.includes(selectedCity) ? '' : selectedCity}
                  onChange={(e) => {
                    if (e.target.value) handleCitySelect(e.target.value);
                  }}
                  aria-label="Autres villes du Congo"
                  className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800"
                >
                  <option value="">Autres villes…</option>
                  {extraCities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={selectedDistrict}
                onChange={(e) => {
                  setSelectedDistrict(e.target.value);
                  setVisibleLimit(10);
                }}
                aria-label="Filtrer par arrondissement"
                className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800"
              >
                <option value="">Tous les arrondissements</option>
                {availableDistricts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={selectedProductId}
                onChange={(e) => {
                  setSelectedProductId(e.target.value);
                  setVisibleLimit(10);
                }}
                aria-label="Filtrer par produit disponible"
                className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800 max-w-[220px]"
              >
                <option value="">Tous les produits disponibles</option>
                {catalogProducts.map((prod) => (
                  <option key={prod.medicationId} value={String(prod.medicationId)}>
                    {prod.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSortMode('nearest')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    sortMode === 'nearest'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Plus proches
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('on_duty')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    sortMode === 'on_duty'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  De garde d’abord
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setOnDutyOnly((v) => !v);
                  setVisibleLimit(10);
                }}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                  onDutyOnly
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                De garde uniquement
              </button>
            </div>
          </div>
        </div>

        {basketToast && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-800 flex flex-wrap items-center justify-between gap-2">
            <span>{basketToast}</span>
            <button
              type="button"
              onClick={onOpenBasket}
              className="px-3 py-1.5 bg-emerald-700 text-white rounded-md font-semibold hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              Régler par Mobile Money ({basketCount})
            </button>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800 flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadData(true)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        )}

        {viewMode === 'medications' ? (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Disponibilité des médicaments en temps réel
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Vérifiez les quantités, tarifs en FCFA et réservez par Mobile Money avant de vous déplacer.
                </p>
              </div>
              <span className="font-mono-tabular text-xs text-slate-600">
                {medResults.length} résultat(s)
              </span>
            </div>

            {medLoading ? (
              <div className="p-8 text-sm text-slate-500">Recherche des stocks en cours...</div>
            ) : medResults.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                Aucun médicament ne correspond à « {searchQuery} » dans cette ville.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Médicament</th>
                      <th className="py-3 px-4">Pharmacie</th>
                      <th className="py-3 px-4">Garde</th>
                      <th className="py-3 px-4 text-right">Stock</th>
                      <th className="py-3 px-4 text-right">Prix</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {medResults.map((hit) => {
                      const matchedPharmacy = pharmacies.find((p) => p.id === hit.pharmacyId);
                      const dist = userLocation
                        ? haversineKm(userLocation.lat, userLocation.lng, hit.latitude, hit.longitude)
                        : null;
                      return (
                        <tr key={hit.inventoryId} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{hit.medicationName}</div>
                            <div className="text-xs text-slate-500">
                              {hit.genericName} · {hit.dosage}
                              {hit.requiresPrescription ? ' · Ordonnance' : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{hit.pharmacyName}</div>
                            <div className="text-xs text-slate-500">
                              {hit.city} · {hit.district}
                              {dist !== null ? ` · ${dist.toFixed(1)} km` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs font-medium ${
                                hit.isOnDuty ? 'text-emerald-700' : 'text-slate-600'
                              }`}
                            >
                              {hit.isOnDuty ? 'De garde' : 'Horaire standard'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular">
                            <span
                              className={
                                hit.status === 'out_of_stock'
                                  ? 'text-red-600 font-medium'
                                  : hit.status === 'low'
                                  ? 'text-amber-700 font-medium'
                                  : 'text-emerald-700 font-medium'
                              }
                            >
                              {hit.quantity > 0 ? `${hit.quantity} boîtes` : 'Rupture'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-slate-900">
                            {formatXaf(hit.priceXaf)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <a
                                href={`tel:${hit.phone.replace(/\s+/g, '')}`}
                                className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                              >
                                Appeler
                              </a>
                              <button
                                type="button"
                                disabled={hit.quantity <= 0}
                                onClick={() => {
                                  onAddToBasket({
                                    pharmacyId: hit.pharmacyId,
                                    pharmacyName: hit.pharmacyName,
                                    medicationId: hit.medicationId,
                                    medicationName: hit.medicationName,
                                    dosage: hit.dosage,
                                    unitPriceXaf: hit.priceXaf,
                                    quantity: 1,
                                    maxQuantity: hit.quantity,
                                    requiresPrescription: hit.requiresPrescription,
                                  });
                                  setBasketToast(
                                    `${hit.medicationName} ajouté au panier (${hit.pharmacyName}).`
                                  );
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 whitespace-nowrap disabled:opacity-40 cursor-pointer"
                              >
                                + Panier
                              </button>
                              {matchedPharmacy && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setViewMode('pharmacies');
                                    handleComputeRoute(matchedPharmacy);
                                  }}
                                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 text-slate-800 rounded-md hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                                >
                                  Itinéraire
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Synchronized Left Pharmacy Directory */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Officines à proximité
                </h2>
                <span className="font-mono-tabular text-xs text-slate-500">
                  {filteredPharmacies.length} affichée(s)
                </span>
              </div>

              {loading ? (
                <div className="p-6 space-y-4">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-24 bg-slate-100 rounded-lg" />
                  ))}
                </div>
              ) : filteredPharmacies.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Aucune pharmacie trouvée avec ces filtres.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[880px] overflow-y-auto">
                  {visiblePharmacies.map((pharmacy) => {
                    const isSelected = selectedPharmacy?.id === pharmacy.id;
                    const isExpanded = expandedCardId === pharmacy.id;
                    const distKm = userLocation
                      ? haversineKm(
                          userLocation.lat,
                          userLocation.lng,
                          pharmacy.latitude,
                          pharmacy.longitude
                        )
                      : null;
                    const availableItems = pharmacy.inventory.filter((i) => i.quantity > 0);
                    const availableCount = availableItems.length;

                    return (
                      <div
                        key={pharmacy.id}
                        onClick={() => {
                          setSelectedPharmacy(pharmacy);
                          setPharmacyStockFilter('');
                          setRouteInfo(null);
                        }}
                        className={`p-5 cursor-pointer transition-colors ${
                          isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-500">
                              {pharmacy.city} · {pharmacy.district}
                              {distKm !== null ? ` · ${distKm.toFixed(1)} km` : ''}
                            </p>
                            <h3 className="font-display font-semibold text-slate-900 mt-0.5 truncate">
                              {pharmacy.name}
                            </h3>
                          </div>
                          <span
                            className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                              pharmacy.isOnDuty ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {pharmacy.isOnDuty ? 'De garde' : 'Ouverte'}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 mt-1.5">{pharmacy.address}</p>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{pharmacy.dutyHours}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{availableCount} produits</span>
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCardId(isExpanded ? null : pharmacy.id);
                            }}
                            className="text-xs font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{isExpanded ? 'Masquer produits' : 'Voir produits & prix'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {isExpanded && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-3 pt-3 border-t border-slate-100 space-y-1.5"
                          >
                            {availableItems.slice(0, 6).map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-slate-700 truncate">
                                  {item.medicationName}
                                </span>
                                <span className="font-mono-tabular text-slate-900 font-medium whitespace-nowrap">
                                  {formatXaf(item.priceXaf)} · {item.quantity} u.
                                </span>
                              </div>
                            ))}
                            {availableItems.length > 6 && (
                              <p className="text-[11px] text-slate-500">
                                + {availableItems.length - 6} autre(s) produit(s) dans la fiche
                                détaillée
                              </p>
                            )}
                          </div>
                        )}

                        <div className="mt-3.5 flex items-center gap-2">
                          <a
                            href={`tel:${pharmacy.phone.replace(/\s+/g, '')}`}
                            onClick={(e) => e.stopPropagation()}
                            className="px-3 py-1.5 text-xs font-medium border border-slate-200 bg-white rounded-lg text-slate-800 hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-700" />
                            Appeler
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleComputeRoute(pharmacy);
                            }}
                            className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Itinéraire GPS
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {filteredPharmacies.length > visibleLimit && (
                    <div className="p-4 text-center bg-slate-50">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((n) => n + 10)}
                        className="px-4 py-2 text-xs font-semibold border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
                      >
                        Afficher plus ({filteredPharmacies.length - visibleLimit} restante(s))
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Map + Synchronized Pharmacy Details */}
            <div className="lg:col-span-7 space-y-6">
              <PharmacyMap
                pharmacies={filteredPharmacies}
                selectedPharmacy={selectedPharmacy}
                userLocation={userLocation}
                routeInfo={routeInfo}
                onSelectPharmacy={(p) => {
                  setSelectedPharmacy(p);
                  setPharmacyStockFilter('');
                  setRouteInfo(null);
                }}
              />

              {selectedPharmacy && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                  <div className="flex flex-col sm:flex-row gap-5 pb-5 border-b border-slate-200">
                    <div className="w-full sm:w-32 h-28 rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                      <img
                        src={
                          selectedPharmacy.imageUrl ||
                          '/src/assets/images/hero_pharmacy_congo_1796140409409.jpg'
                        }
                        alt={selectedPharmacy.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-emerald-700">
                            {selectedPharmacy.city} · {selectedPharmacy.district} ·{' '}
                            {selectedPharmacy.isOnDuty ? 'Garde active' : 'Service standard'}
                          </p>
                          <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                            {selectedPharmacy.name}
                          </h2>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>{selectedPharmacy.address}</span>
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular">
                        Tél : {selectedPharmacy.phone} · {selectedPharmacy.dutyHours}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <a
                          href={`tel:${selectedPharmacy.phone.replace(/\s+/g, '')}`}
                          className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-900 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5 text-emerald-700" />
                          Appeler
                        </a>
                        <button
                          type="button"
                          onClick={() => handleComputeRoute(selectedPharmacy)}
                          disabled={routeLoading}
                          className="px-3.5 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          {routeLoading ? 'Calcul...' : 'Tracer itinéraire'}
                        </button>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${selectedPharmacy.latitude},${selectedPharmacy.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                        >
                          GPS Externe
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>

                  {routeInfo && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Itinéraire estimé vers {selectedPharmacy.name}
                        </span>
                        <span className="font-mono-tabular text-xs font-medium text-emerald-700">
                          {(routeInfo.distanceMeters / 1000).toFixed(2)} km ·{' '}
                          {Math.max(1, Math.round(routeInfo.durationSeconds / 60))} min en voiture
                        </span>
                      </div>
                      {routeInfo.steps.length > 0 && (
                        <ol className="text-xs text-slate-600 space-y-1 list-decimal list-inside">
                          {routeInfo.steps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}

                  {/* Real-time Pharmacy Inventory with local filter */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-slate-900">
                        Produits disponibles en temps réel ({filteredSelectedInventory.length})
                      </h3>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={pharmacyStockFilter}
                          onChange={(e) => setPharmacyStockFilter(e.target.value)}
                          placeholder="Filtrer dans cette officine..."
                          className="h-8 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50"
                        />
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="py-2.5 px-3.5">Produit / DCI</th>
                            <th className="py-2.5 px-3.5">Catégorie</th>
                            <th className="py-2.5 px-3.5 text-right">Stock</th>
                            <th className="py-2.5 px-3.5 text-right">Tarif</th>
                            <th className="py-2.5 px-3.5 text-right">Réserver</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                          {filteredSelectedInventory.map((item) => (
                            <tr key={item.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3.5">
                                <div className="font-medium text-slate-900">
                                  {item.medicationName}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {item.genericName} · {item.dosage}
                                </div>
                              </td>
                              <td className="py-2.5 px-3.5 text-xs text-slate-600">
                                {item.category}
                              </td>
                              <td className="py-2.5 px-3.5 text-right font-mono-tabular">
                                <span
                                  className={
                                    item.quantity === 0
                                      ? 'text-red-600 font-medium'
                                      : item.quantity <= 6
                                      ? 'text-amber-700 font-medium'
                                      : 'text-emerald-700 font-medium'
                                  }
                                >
                                  {item.quantity === 0 ? 'Rupture' : `${item.quantity} disp.`}
                                </span>
                              </td>
                              <td className="py-2.5 px-3.5 text-right font-mono-tabular text-slate-900">
                                {formatXaf(item.priceXaf)}
                              </td>
                              <td className="py-2.5 px-3.5 text-right">
                                <button
                                  type="button"
                                  disabled={item.quantity === 0}
                                  onClick={() => {
                                    onAddToBasket({
                                      pharmacyId: selectedPharmacy.id,
                                      pharmacyName: selectedPharmacy.name,
                                      medicationId: item.medicationId,
                                      medicationName: item.medicationName,
                                      dosage: item.dosage,
                                      unitPriceXaf: item.priceXaf,
                                      quantity: 1,
                                      maxQuantity: item.quantity,
                                      requiresPrescription: item.requiresPrescription,
                                    });
                                    setBasketToast(`${item.medicationName} ajouté au panier.`);
                                  }}
                                  className="px-2.5 py-1 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <Plus className="w-3 h-3" />
                                  Panier
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Citizen Quick Request Form */}
                  <form
                    onSubmit={handleSubmitRequest}
                    className="pt-5 border-t border-slate-200 space-y-4"
                  >
                    <div>
                      <h3 className="font-display text-sm font-semibold text-slate-900">
                        Demande rapide de disponibilité à {selectedPharmacy.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Pour un produit spécifique hors liste ou une question urgente au comptoir de
                        garde.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={citizenName}
                        onChange={(e) => setCitizenName(e.target.value)}
                        placeholder="Votre nom complet"
                        className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-700"
                      />
                      <input
                        type="tel"
                        required
                        value={citizenPhone}
                        onChange={(e) => setCitizenPhone(e.target.value)}
                        placeholder="Téléphone (+242 06 ...)"
                        className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-700 font-mono-tabular"
                      />
                      <input
                        type="text"
                        required
                        value={requestMedName}
                        onChange={(e) => setRequestMedName(e.target.value)}
                        placeholder="Médicament recherché (ex : Coartem 80/480 mg)"
                        className="h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-700"
                      />
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-slate-600 whitespace-nowrap">Quantité :</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={requestQty}
                          onChange={(e) => setRequestQty(Number(e.target.value) || 1)}
                          className="h-10 w-24 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={requestNote}
                        onChange={(e) => setRequestNote(e.target.value)}
                        placeholder="Précision (ex : ordonnance disponible, arrivée dans 15 min)"
                        className="flex-1 h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-700"
                      />
                      <button
                        type="submit"
                        disabled={requestSubmitting}
                        className="h-10 px-5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {requestSubmitting ? 'Envoi...' : 'Envoyer la demande'}
                      </button>
                    </div>

                    {requestFeedback && (
                      <p
                        className={`text-xs font-medium ${
                          requestFeedback.type === 'ok' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {requestFeedback.text}
                      </p>
                    )}
                  </form>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 4. Asymmetric Visual Showcase Bento: Live Catalog & Mobile Money / Ordonnances */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-emerald-700">
              Services essentiels · pharmagarde.cg
            </p>
            <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
              Parcours citoyen rapide & paiement sécurisé
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('catalog')}
            className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span>Voir tout le catalogue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Bento Feature (7 cols): Medication Shelves Photo + Live Featured Products */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="relative h-52 bg-slate-900 overflow-hidden">
              <img
                src="/src/assets/images/medication_stock_shelves_1796140409618.jpg"
                alt="Rayons de médicaments et parapharmacie vérifiés en officine"
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
              <div className="absolute bottom-4 left-6 right-6 text-white">
                <p className="text-xs font-medium text-[#D9F99D]">
                  01. Stocks vérifiés en Francs CFA
                </p>
                <h3 className="font-display text-lg sm:text-xl font-bold mt-0.5">
                  Produits essentiels disponibles dès maintenant
                </h3>
              </div>
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
              <div className="divide-y divide-slate-100">
                {featuredProducts.map((product) => {
                  const bestOffer =
                    product.offers.find((o) => o.isOnDuty && o.quantity > 0) ??
                    product.offers.find((o) => o.quantity > 0);
                  return (
                    <div
                      key={product.medicationId}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {product.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {product.category} · {product.availablePharmaciesCount} officine(s) ·{' '}
                          <span className="font-mono-tabular">{product.totalQuantity} u.</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono-tabular text-sm font-semibold text-slate-900">
                          {formatXaf(product.minPriceXaf)}
                        </span>
                        {bestOffer && (
                          <button
                            type="button"
                            onClick={() => {
                              onAddToBasket({
                                pharmacyId: bestOffer.pharmacyId,
                                pharmacyName: bestOffer.pharmacyName,
                                medicationId: product.medicationId,
                                medicationName: product.name,
                                dosage: product.dosage,
                                unitPriceXaf: bestOffer.priceXaf,
                                quantity: 1,
                                maxQuantity: bestOffer.quantity,
                                requiresPrescription: product.requiresPrescription,
                              });
                              setBasketToast(
                                `${product.name} ajouté depuis ${bestOffer.pharmacyName}.`
                              );
                            }}
                            className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                          >
                            + Panier
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  Comparateur multi-officines & filtres par molécule
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('catalog')}
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  Ouvrir le catalogue complet
                </button>
              </div>
            </div>
          </div>

          {/* Right Bento Feature (5 cols): Pharmacy Interior Photo + Mobile Money & Prescription */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="relative h-52 bg-slate-900 overflow-hidden">
              <img
                src="/src/assets/images/hero_pharmacy_congo_1796140409409.jpg"
                alt="Comptoir d’accueil d’une pharmacie moderne au Congo"
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
              <div className="absolute bottom-4 left-6 right-6 text-white">
                <p className="text-xs font-medium text-[#D9F99D]">
                  02. Ordonnance & Paiement Mobile Money
                </p>
                <h3 className="font-display text-lg sm:text-xl font-bold mt-0.5">
                  MTN MoMo, Airtel Money & Retrait express
                </h3>
              </div>
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
              <div className="space-y-4 text-xs sm:text-sm">
                <div className="flex items-start gap-3">
                  <Smartphone className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900">
                      Paiement protégé sous séquestre officinal
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Vos numéros sont masqués et l’encaissement n’est validé qu’après vérification
                      du stock par le pharmacien.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <FileText className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900">
                      Ordonnance préparée avant votre arrivée
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Transmettez votre prescription en ligne et recevez le tarif estimatif ainsi
                      que l’heure de mise à disposition.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onNavigate('prescription')}
                  className="flex-1 h-10 px-4 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                >
                  Déposer une ordonnance
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('calendar')}
                  className="h-10 px-4 text-xs font-semibold border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  Calendrier des gardes
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Teleconsultation & Emergency Hospitals / Health Guides Showcase */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 03. Online Medical Consultation (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="relative h-56 bg-gradient-to-br from-emerald-950 to-slate-900 overflow-hidden">
            <img
              src="/src/assets/images/teleconsultation_doctor_congo_1796207802948.jpg"
              alt="Téléconsultation médicale à distance au Congo"
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
            <div className="absolute bottom-4 left-6 right-6 text-white">
              <p className="text-xs font-medium text-[#D9F99D]">
                03. Consultation médicale à distance & Visites à domicile
              </p>
              <h3 className="font-display text-lg sm:text-xl font-bold mt-0.5">
                Parlez à un médecin sans vous déplacer
              </h3>
            </div>
          </div>

          <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Impossibilité de vous déplacer la nuit, patient alité ou besoin d’un avis spécialisé ?
              Consultez en vidéo HD, par appel direct ou demandez un médecin à domicile avec
              transmission immédiate d’ordonnance vers une pharmacie de garde.
            </p>

            <div className="divide-y divide-slate-100">
              {doctorsPreview.slice(0, 3).map((doc) => (
                <div
                  key={doc.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{doc.fullName}</p>
                    <p className="text-xs text-slate-500">
                      {doc.category} · {doc.specialty} · {doc.city}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-emerald-700 whitespace-nowrap">
                    {formatXaf(doc.consultationFeeXaf)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onOpenConsultation({ category: 'Médecin de garde' })}
                className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5" />
                Médecin de garde
              </button>
              <button
                type="button"
                onClick={() => onOpenConsultation({ category: 'Généraliste' })}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Stethoscope className="w-3.5 h-3.5 text-emerald-700" />
                Généraliste
              </button>
              <button
                type="button"
                onClick={() => onOpenConsultation({ category: 'Spécialiste' })}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Spécialistes
              </button>
              <button
                type="button"
                onClick={() => onOpenConsultation({ homeVisitOnly: true })}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Home className="w-3.5 h-3.5 text-emerald-700" />
                À domicile
              </button>
            </div>
          </div>
        </div>

        {/* 04. Emergency Hospitals, Health Guides & Practical Advice (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="relative h-56 bg-gradient-to-br from-slate-900 to-emerald-950 overflow-hidden">
            <img
              src="/src/assets/images/emergency_medical_care_congo_1796207802277.jpg"
              alt="Hôpitaux d’urgence et guides santé au Congo"
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
            <div className="absolute bottom-4 left-6 right-6 text-white">
              <p className="text-xs font-medium text-[#D9F99D]">
                04. Hôpitaux, Guides Santé & Prévention
              </p>
              <h3 className="font-display text-lg sm:text-xl font-bold mt-0.5">
                Urgences 24h/24 & Conseils médicaux
              </h3>
            </div>
          </div>

          <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              {facilitiesPreview.map((fac) => (
                <div
                  key={fac.id}
                  className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span className="truncate">{fac.name}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {fac.city} · {fac.district}
                    </p>
                  </div>
                  <a
                    href={`tel:${fac.emergencyPhone.replace(/\s+/g, '')}`}
                    className="font-mono-tabular text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    {fac.emergencyPhone}
                  </a>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('guides')}
                className="flex-1 h-10 px-4 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Guides & Hôpitaux
              </button>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="h-10 px-4 text-xs font-semibold border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                Calendrier des gardes
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Health Insurers Preview, Pharmacy Rx Scanner & Monthly Disease Statistics */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5" />
              05. Assurances Santé Congo &amp; Scan d’Ordonnances
            </p>
            <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">
              Aperçu immédiat pour les assureurs &amp; scan en pharmacie
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Dès qu’un médecin prescrit une ordonnance numérique (code RX-CG), la mutuelle
              partenaire reçoit un premier aperçu anonymisé et les pharmacies scannent le code
              pour calculer le reste à charge en FCFA.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {insurersPreview.map((ins) => (
              <div
                key={ins.id}
                className="p-3 border border-slate-200 rounded-lg bg-slate-50/70 space-y-0.5"
              >
                <p className="text-xs font-bold text-slate-900 truncate">{ins.shortName}</p>
                <p className="font-mono-tabular text-xs font-semibold text-emerald-700">
                  {ins.coverageRatePercent}% couvert
                </p>
                <p className="text-[11px] text-slate-500 truncate">{ins.city}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('observatoire')}
              className="px-4 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              Assurances &amp; Statistiques Santé
            </button>
            <button
              type="button"
              onClick={() => (onOpenInsurerPro ? onOpenInsurerPro() : onNavigate('pro'))}
              className="px-4 py-2.5 text-xs font-semibold border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Portail Assureurs
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              06. Statistiques Mensuelles des Maladies (Décembre 2026)
            </p>
            <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">
              Suivi épidémiologique par pathologie et par ville
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Données consolidées et anonymisées pour orienter les citoyens, guider le stock des
              pharmacies de garde et éclairer les médecins et mutuelles santé.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {diseaseSummary.map((d) => (
              <div
                key={d.category}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{d.diseaseName}</p>
                  <p className="text-[11px] text-slate-500">
                    Vigilance : {d.alertLevel} · Coût moyen {formatXaf(d.avgCostXaf)}
                  </p>
                </div>
                <span className="font-mono-tabular font-semibold text-emerald-700 whitespace-nowrap">
                  {d.totalCases.toLocaleString('fr-FR')} cas
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <span className="text-xs text-slate-500">
              Brazzaville · Pointe-Noire · Dolisie · Nkayi · Ouesso
            </span>
            <button
              type="button"
              onClick={() => onNavigate('observatoire')}
              className="px-4 py-2.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Voir les courbes par mois
            </button>
          </div>
        </div>
      </section>

      {/* 7. Professional Pharmacy, Insurer & Data Protection Callout */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            07. Espace Pro (Pharmaciens, Assureurs, Médecins) &amp; Sécurité des données
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Vous gérez une officine ou une assurance santé au Congo ?
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Scannez les ordonnances numériques, pré-validez les prises en charge tiers payant,
            contrôlez les paiements Mobile Money, pilotez vos stocks et anticipez vos
            approvisionnements CAMEPS / Laborex en temps réel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('pro')}
            className="px-5 py-3 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <span>Accéder à l’Espace Pro</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
