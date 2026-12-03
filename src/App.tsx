/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CitizenFinder } from './components/CitizenFinder';
import type { DoctorInitialFilter } from './components/ConsultationPortal';
import { ActivePortal, BasketItem } from './types';

const ConsultationPortal = lazy(() =>
  import('./components/ConsultationPortal').then((m) => ({ default: m.ConsultationPortal }))
);
const HealthGuidesPortal = lazy(() =>
  import('./components/HealthGuidesPortal').then((m) => ({ default: m.HealthGuidesPortal }))
);
const CatalogExplorer = lazy(() =>
  import('./components/CatalogExplorer').then((m) => ({ default: m.CatalogExplorer }))
);
const PrescriptionPortal = lazy(() =>
  import('./components/PrescriptionPortal').then((m) => ({ default: m.PrescriptionPortal }))
);
const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView }))
);
const PharmacistPortal = lazy(() =>
  import('./components/PharmacistPortal').then((m) => ({ default: m.PharmacistPortal }))
);
const InsurerPortal = lazy(() =>
  import('./components/InsurerPortal').then((m) => ({ default: m.InsurerPortal }))
);
const ObservatoirePortal = lazy(() =>
  import('./components/ObservatoirePortal').then((m) => ({ default: m.ObservatoirePortal }))
);
const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal }))
);
const AccountModal = lazy(() =>
  import('./components/AccountModal').then((m) => ({ default: m.AccountModal }))
);
const BasketDrawer = lazy(() =>
  import('./components/BasketDrawer').then((m) => ({ default: m.BasketDrawer }))
);

function PortalLoadingFallback() {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
      Chargement du module...
    </div>
  );
}

function AppShell() {
  const { appUser, firebaseUser, notifications } = useAuth();
  const [activePortal, setActivePortal] = useState<ActivePortal>('citizen');
  const [proSection, setProSection] = useState<'pharmacist' | 'insurer' | 'admin'>('pharmacist');
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const [doctorFilter, setDoctorFilter] = useState<DoctorInitialFilter | null>(null);
  const [prefilledPrescriptionText, setPrefilledPrescriptionText] = useState<string>('');

  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [basketOpen, setBasketOpen] = useState(false);
  const [globalOrderNotice, setGlobalOrderNotice] = useState<string | null>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const basketCount = basket.reduce((sum, item) => sum + item.quantity, 0);

  const navItems: Array<{ id: ActivePortal; label: string }> = [
    { id: 'citizen', label: 'Accueil' },
    { id: 'consultation', label: 'Téléconsultation' },
    { id: 'catalog', label: 'Catalogue' },
    { id: 'prescription', label: 'Ordonnance' },
    { id: 'pro', label: 'Espace Pro' },
  ];

  const handleNavigate = (portal: ActivePortal) => {
    setActivePortal(portal);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenConsultation = (filter?: DoctorInitialFilter) => {
    setDoctorFilter(filter ?? null);
    handleNavigate('consultation');
  };

  const handleTransferPrescription = (medicationsText: string) => {
    setPrefilledPrescriptionText(medicationsText);
    handleNavigate('prescription');
  };

  const handleAddToBasket = (item: BasketItem) => {
    setGlobalOrderNotice(null);
    setBasket((prev) => {
      // Keep basket scoped cleanly to one target pharmacy per reservation
      const samePharmacy = prev.length === 0 || prev[0].pharmacyId === item.pharmacyId;
      const base = samePharmacy ? prev : [];
      const existingIdx = base.findIndex(
        (b) => b.pharmacyId === item.pharmacyId && b.medicationId === item.medicationId
      );
      if (existingIdx >= 0) {
        return base.map((b, idx) =>
          idx === existingIdx
            ? { ...b, quantity: Math.min(b.maxQuantity, b.quantity + item.quantity) }
            : b
        );
      }
      return [...base, item];
    });
  };

  const handleUpdateBasketQty = (pharmacyId: number, medicationId: number, qty: number) => {
    if (qty <= 0) {
      handleRemoveBasketItem(pharmacyId, medicationId);
      return;
    }
    setBasket((prev) =>
      prev.map((item) =>
        item.pharmacyId === pharmacyId && item.medicationId === medicationId
          ? { ...item, quantity: qty }
          : item
      )
    );
  };

  const handleRemoveBasketItem = (pharmacyId: number, medicationId: number) => {
    setBasket((prev) =>
      prev.filter((item) => !(item.pharmacyId === pharmacyId && item.medicationId === medicationId))
    );
  };

  const accountButtonLabel = firebaseUser
    ? unreadCount > 0
      ? `${appUser?.displayName?.split(' ')[0] || 'Compte'} (${unreadCount})`
      : appUser?.displayName?.split(' ')[0] || 'Mon compte'
    : 'Connexion';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAF9] text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('citizen')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            PharmaGarde Congo
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'consultation') setDoctorFilter(null);
                  handleNavigate(item.id);
                }}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                  activePortal === item.id
                    ? 'text-emerald-700 border-emerald-700'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {accountButtonLabel}
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav className="md:hidden flex items-center gap-4 px-4 py-2.5 border-t border-slate-100 overflow-x-auto text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'consultation') setDoctorFilter(null);
                handleNavigate(item.id);
              }}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 cursor-pointer ${
                activePortal === item.id
                  ? 'text-emerald-700 border-emerald-700 font-semibold'
                  : 'text-slate-600 border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-8 sm:py-10">
        {globalOrderNotice && (
          <div className="mb-6 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-800 flex items-center justify-between">
            <span>{globalOrderNotice}</span>
            <button
              type="button"
              onClick={() => setGlobalOrderNotice(null)}
              className="text-emerald-900 font-semibold cursor-pointer"
            >
              Fermer
            </button>
          </div>
        )}

        {activePortal === 'citizen' && (
          <CitizenFinder
            basketCount={basketCount}
            onAddToBasket={handleAddToBasket}
            onOpenBasket={() => setBasketOpen(true)}
            onNavigate={handleNavigate}
            onOpenConsultation={handleOpenConsultation}
            onOpenInsurerPro={() => {
              setProSection('insurer');
              handleNavigate('pro');
            }}
          />
        )}

        <Suspense fallback={<PortalLoadingFallback />}>
          {activePortal === 'consultation' && (
            <ConsultationPortal
              initialFilter={doctorFilter}
              onTransferPrescription={handleTransferPrescription}
              onOpenGuides={() => handleNavigate('guides')}
            />
          )}

          {activePortal === 'guides' && (
            <HealthGuidesPortal
              onConsultSpecialty={handleOpenConsultation}
              onOpenPharmacies={() => handleNavigate('citizen')}
            />
          )}

          {activePortal === 'observatoire' && (
            <ObservatoirePortal
              onOpenConsultation={() => handleOpenConsultation()}
              onOpenPrescription={() => handleNavigate('prescription')}
              onOpenInsurerSpace={() => {
                setProSection('insurer');
                handleNavigate('pro');
              }}
              onOpenPharmacistSpace={() => {
                setProSection('pharmacist');
                handleNavigate('pro');
              }}
            />
          )}

          {activePortal === 'catalog' && (
            <CatalogExplorer
              basketCount={basketCount}
              onAddToBasket={handleAddToBasket}
              onOpenBasket={() => setBasketOpen(true)}
            />
          )}

          {activePortal === 'prescription' && (
            <PrescriptionPortal initialMedicationsList={prefilledPrescriptionText} />
          )}

          {activePortal === 'calendar' && <CalendarView />}

          {activePortal === 'pro' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setProSection('pharmacist')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      proSection === 'pharmacist'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Espace Pharmacien &amp; Scanner
                  </button>
                  <button
                    type="button"
                    onClick={() => setProSection('insurer')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      proSection === 'insurer'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Assurances Santé (Aperçu Ordonnances)
                  </button>
                  <button
                    type="button"
                    onClick={() => setProSection('admin')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      proSection === 'admin'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Administration &amp; Supervision
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  Scan d’ordonnances officinal, aperçu tiers payant assurances, téléconsultations
                  et supervision nationale
                </p>
              </div>

              {proSection === 'pharmacist' ? (
                <PharmacistPortal />
              ) : proSection === 'insurer' ? (
                <InsurerPortal />
              ) : (
                <AdminPortal />
              )}
            </div>
          )}
        </Suspense>
      </main>

      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-display font-semibold text-slate-800">PharmaGarde Congo</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>pharmagarde.cg · Brazzaville · Pointe-Noire · Dolisie · Nkayi · Ouesso</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('citizen')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Accueil & Carte
            </button>
            <button
              type="button"
              onClick={() => handleOpenConsultation()}
              className="hover:text-slate-900 cursor-pointer"
            >
              Téléconsultation
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('guides')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Hôpitaux & Guides
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('observatoire')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Assurances & Stats maladies
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('calendar')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Calendrier des gardes
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('catalog')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Catalogue produits
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('prescription')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Ordonnance en ligne
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('pro')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Espace Pro
            </button>
            <a
              href="/api/export/html"
              download="pharmagarde-congo.html"
              className="font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Exporter en HTML
            </a>
          </div>
        </div>
      </footer>

      <Suspense fallback={null}>
        {basketOpen && (
          <BasketDrawer
            isOpen={basketOpen}
            items={basket}
            onClose={() => setBasketOpen(false)}
            onUpdateQty={handleUpdateBasketQty}
            onRemoveItem={handleRemoveBasketItem}
            onClear={() => setBasket([])}
            onOrderSuccess={(msg) => setGlobalOrderNotice(msg)}
          />
        )}

        {accountModalOpen && (
          <AccountModal isOpen={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
        )}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
