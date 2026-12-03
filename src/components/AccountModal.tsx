import React, { useEffect, useState } from 'react';
import { Bell, Lock, LogOut, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatXaf } from '../lib/api';
import { HealthInsurer, Pharmacy } from '../types';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AccountModal({ isOpen, onClose }: AccountModalProps) {
  const {
    firebaseUser,
    appUser,
    notifications,
    myRequests,
    myPayments,
    myConsultations,
    authError,
    signInWithGoogle,
    logout,
    refreshProfile,
    markNotificationRead,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('citizen');
  const [pharmacyId, setPharmacyId] = useState<number>(1);
  const [insurerId, setInsurerId] = useState<number>(1);
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [insurers, setInsurers] = useState<HealthInsurer[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pushSupported, setPushSupported] = useState(false);

  useEffect(() => {
    setPushSupported(typeof window !== 'undefined' && 'Notification' in window);
  }, []);

  useEffect(() => {
    if (isOpen) {
      apiFetch<Pharmacy[]>('/api/pharmacies')
        .then(setPharmacies)
        .catch(() => {});
      apiFetch<HealthInsurer[]>('/api/insurers')
        .then(setInsurers)
        .catch(() => {});
    }
  }, [isOpen]);

  useEffect(() => {
    if (appUser) {
      setDisplayName(appUser.displayName || '');
      setPhone(appUser.phone || '');
      setRole(appUser.role || 'citizen');
      setPharmacyId(appUser.pharmacyId || 1);
      setInsurerId(appUser.insurerId || 1);
    }
  }, [appUser]);

  if (!isOpen) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          phone,
          role,
          pharmacyId: role === 'pharmacist' || role === 'admin' ? pharmacyId : null,
          insurerId: role === 'insurer' || role === 'admin' ? insurerId : null,
        }),
      });
      await refreshProfile();
      setStatusMsg('Profil enregistré.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearPhone = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ phone: '' }),
      });
      setPhone('');
      await refreshProfile();
      setStatusMsg('Numéro de téléphone effacé de votre profil.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePush = async () => {
    if (!pushSupported) return;
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('PharmaGarde Congo', {
        body: 'Les alertes de pharmacies de garde et réponses de stocks sont activées.',
      });
      setStatusMsg('Notifications navigateur activées.');
    } else {
      setStatusMsg('Autorisation de notification refusée.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[88vh] overflow-y-auto shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Compte, Paiements & Confidentialité
            </h2>
            <p className="text-xs text-slate-500">
              Authentification sécurisée · Protection des données personnelles · Alertes temps réel
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {authError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">
              {authError}
            </div>
          )}

          {!firebaseUser ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Connectez-vous avec Google pour suivre vos paiements Mobile Money, vos réservations
                de médicaments ou accéder à l’espace Pharmacien / Administrateur.
              </p>
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                Continuer avec Google
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {appUser?.displayName || firebaseUser.email}
                  </p>
                  <p className="text-xs text-slate-500">
                    {firebaseUser.email} · Rôle actuel :{' '}
                    <span className="font-semibold text-emerald-700">{appUser?.role}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {pushSupported && (
                    <button
                      type="button"
                      onClick={handleEnablePush}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5 text-emerald-700" />
                      Alertes Push
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Déconnexion
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Paramètres du profil & rôle
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Nom complet</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Téléphone (+242)</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+242 06 ..."
                      className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Profil actif</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                    >
                      <option value="citizen">Citoyen</option>
                      <option value="pharmacist">Pharmacien</option>
                      <option value="insurer">Assureur Santé / Mutuelle</option>
                      {appUser?.role === 'admin' && (
                        <option value="admin">Administrateur</option>
                      )}
                    </select>
                  </div>
                  {(role === 'pharmacist' || role === 'admin') && (
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Officine liée</label>
                      <select
                        value={pharmacyId}
                        onChange={(e) => setPharmacyId(Number(e.target.value))}
                        className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                      >
                        {pharmacies.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.city})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {(role === 'insurer' || role === 'admin') && insurers.length > 0 && (
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Assureur santé lié</label>
                      <select
                        value={insurerId}
                        onChange={(e) => setInsurerId(Number(e.target.value))}
                        className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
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
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-emerald-700 font-medium">{statusMsg}</span>
                  <div className="flex items-center gap-2">
                    {phone && (
                      <button
                        type="button"
                        onClick={handleClearPhone}
                        disabled={saving}
                        className="px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Effacer mon numéro
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                    >
                      {saving ? 'Enregistrement...' : 'Enregistrer le profil'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Privacy & Data Security Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                    Protection des données personnelles
                  </p>
                  <p className="leading-relaxed">
                    Vos numéros Mobile Money sont masqués lors des transactions, vos ordonnances ne
                    sont accessibles qu’à l’officine destinataire et les accès professionnels sont
                    strictement cloisonnés par pharmacie.
                  </p>
                </div>
              </div>

              {/* My Mobile Money Payments */}
              {myPayments.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Mes paiements Mobile Money & achats ({myPayments.length})
                  </h3>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {myPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            <span className="font-mono-tabular">{pay.transactionRef}</span> ·{' '}
                            {pay.provider} · {pay.pharmacyName || `Officine #${pay.pharmacyId}`}
                          </p>
                          <p className="text-slate-500 font-mono-tabular mt-0.5">
                            Compte : {pay.payerPhoneMasked} ·{' '}
                            <span className="font-semibold text-slate-900">
                              {formatXaf(pay.amountXaf)}
                            </span>
                          </p>
                          {pay.pharmacyControlNote && (
                            <p className="text-slate-600 mt-1">{pay.pharmacyControlNote}</p>
                          )}
                        </div>
                        <span
                          className={`font-semibold whitespace-nowrap ${
                            pay.paymentStatus === 'captured'
                              ? 'text-emerald-700'
                              : pay.paymentStatus === 'refunded'
                              ? 'text-red-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {pay.paymentStatus === 'captured'
                            ? 'Validé & Encaissé'
                            : pay.paymentStatus === 'refunded'
                            ? 'Remboursé'
                            : pay.paymentStatus === 'pending_counter'
                            ? 'Au comptoir'
                            : 'En contrôle officinal'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* My Teleconsultations */}
              {myConsultations.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Mes téléconsultations médicales ({myConsultations.length})
                  </h3>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {myConsultations.map((c) => (
                      <div key={c.id} className="p-3.5 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {c.doctorName || `Praticien #${c.doctorId}`} · {c.consultationMode}
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {c.status === 'completed'
                              ? 'Terminée'
                              : c.status === 'confirmed'
                              ? 'Confirmée'
                              : c.status === 'in_progress'
                              ? 'En cours'
                              : c.status === 'cancelled'
                              ? 'Annulée'
                              : 'En attente'}
                          </span>
                        </div>
                        <p className="text-slate-500 font-mono-tabular">
                          {c.paymentRef}
                          {c.rxCode ? ` · Code scan ${c.rxCode}` : ''} · {formatXaf(c.feeXaf)} (
                          {c.paymentProvider})
                        </p>
                        {c.prescriptionSummary && (
                          <p className="text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-2 mt-1">
                            Ordonnance : {c.prescriptionSummary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* My citizen requests */}
              {myRequests.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Mes demandes de médicaments ({myRequests.length})
                  </h3>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {myRequests.map((req) => (
                      <div key={req.id} className="p-3 text-xs flex items-center justify-between gap-3">
                        <div>
                          <span className="font-semibold text-slate-900">{req.medicationName}</span>{' '}
                          · {req.quantityRequested} unité(s)
                          {req.pharmacyReply && (
                            <p className="text-emerald-700 mt-0.5">{req.pharmacyReply}</p>
                          )}
                        </div>
                        <span className="font-medium text-slate-700">{req.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Notifications */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Notifications récentes ({notifications.filter((n) => !n.isRead).length} non lue(s))
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">Aucune notification.</p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3 text-xs flex items-start justify-between gap-3 ${
                          n.isRead ? 'bg-white' : 'bg-emerald-50/50'
                        }`}
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{n.title}</p>
                          <p className="text-slate-600 mt-0.5">{n.message}</p>
                        </div>
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(n.id)}
                            className="text-emerald-700 font-medium hover:underline whitespace-nowrap cursor-pointer"
                          >
                            Marquer lu
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
