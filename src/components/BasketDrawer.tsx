import React, { useEffect, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatXaf } from '../lib/api';
import { BasketItem, CustomerRequest, PaymentRecord } from '../types';
import { useAuth } from '../context/AuthContext';

interface BasketDrawerProps {
  isOpen: boolean;
  items: BasketItem[];
  onClose: () => void;
  onUpdateQty: (pharmacyId: number, medicationId: number, qty: number) => void;
  onRemoveItem: (pharmacyId: number, medicationId: number) => void;
  onClear: () => void;
  onOrderSuccess: (message: string) => void;
}

type PaymentProvider = 'MTN MoMo' | 'Airtel Money' | 'Espèces au comptoir';

export function BasketDrawer({
  isOpen,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClear,
  onOrderSuccess,
}: BasketDrawerProps) {
  const { appUser, refreshProfile } = useAuth();
  const [citizenName, setCitizenName] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [paymentPhone, setPaymentPhone] = useState('');
  const [provider, setProvider] = useState<PaymentProvider>('MTN MoMo');
  const [deliveryMode, setDeliveryMode] = useState('Retrait en pharmacie');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    payment: PaymentRecord;
    pharmacyName: string;
    itemCount: number;
  } | null>(null);

  useEffect(() => {
    if (appUser) {
      setCitizenName((prev) => prev || appUser.displayName || '');
      setCitizenPhone((prev) => prev || appUser.phone || '');
      setPaymentPhone((prev) => prev || appUser.phone || '');
    }
  }, [appUser]);

  if (!isOpen) return null;

  const targetPharmacyId = items[0]?.pharmacyId ?? null;
  const targetPharmacyName = items[0]?.pharmacyName ?? '';
  const totalAmount = items.reduce((sum, item) => sum + item.unitPriceXaf * item.quantity, 0);
  const hasPrescriptionItem = items.some((i) => i.requiresPrescription);

  const handleCloseDrawer = () => {
    setReceipt(null);
    setError(null);
    onClose();
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPharmacyId || items.length === 0) return;

    const effectivePaymentPhone =
      provider === 'Espèces au comptoir' ? citizenPhone : paymentPhone || citizenPhone;
    const digits = effectivePaymentPhone.replace(/\D/g, '');
    if (provider !== 'Espèces au comptoir' && digits.length < 9) {
      setError(
        `Saisissez un numéro ${provider} congolais valide (9 chiffres minimum, ex : +242 06 ...).`
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await apiFetch<{ payment: PaymentRecord; requests: CustomerRequest[] }>(
        '/api/orders/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            pharmacyId: targetPharmacyId,
            citizenName,
            citizenPhone,
            paymentPhone: effectivePaymentPhone,
            provider,
            deliveryMode,
            note,
            items: items.map((it) => ({
              medicationId: it.medicationId,
              medicationName: it.medicationName,
              quantityRequested: it.quantity,
            })),
          }),
        }
      );

      if (appUser) {
        await refreshProfile();
      }
      const count = items.reduce((sum, item) => sum + item.quantity, 0);
      setReceipt({
        payment: response.payment,
        pharmacyName: targetPharmacyName,
        itemCount: count,
      });
      onClear();
      onOrderSuccess(
        `Paiement ${response.payment.provider} enregistré (${response.payment.transactionRef} · ${formatXaf(
          response.payment.amountXaf
        )}) chez ${targetPharmacyName}. En attente de contrôle officinal.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du paiement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/45 flex justify-end">
      <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-slate-200 shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-4 h-4 text-emerald-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              {receipt ? 'Reçu sécurisé Mobile Money' : 'Panier & Paiement Mobile Money'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleCloseDrawer}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {receipt ? (
            <div className="space-y-5">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    {receipt.payment.paymentStatus === 'pending_counter'
                      ? 'Réservation confirmée pour règlement au comptoir'
                      : 'Paiement Mobile Money pré-autorisé sous séquestre'}
                  </span>
                </div>
                <p className="text-xs text-emerald-900 leading-relaxed">
                  Votre commande est transmise au pharmacien de{' '}
                  <strong>{receipt.pharmacyName}</strong>. Les fonds ne sont encaissés qu’après
                  vérification du stock et validation officinale.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                <div className="p-3.5 flex items-center justify-between">
                  <span className="text-slate-500">Référence transaction</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {receipt.payment.transactionRef}
                  </span>
                </div>
                <div className="p-3.5 flex items-center justify-between">
                  <span className="text-slate-500">Opérateur / Mode</span>
                  <span className="font-semibold text-slate-900">{receipt.payment.provider}</span>
                </div>
                <div className="p-3.5 flex items-center justify-between">
                  <span className="text-slate-500">Numéro protégé</span>
                  <span className="font-mono-tabular text-slate-800">
                    {receipt.payment.payerPhoneMasked}
                  </span>
                </div>
                <div className="p-3.5 flex items-center justify-between">
                  <span className="text-slate-500">Articles réservés</span>
                  <span className="font-mono-tabular text-slate-900">
                    {receipt.itemCount} produit(s)
                  </span>
                </div>
                <div className="p-3.5 flex items-center justify-between bg-slate-50">
                  <span className="font-medium text-slate-700">Montant vérifié serveur</span>
                  <span className="font-mono-tabular text-sm font-bold text-emerald-700">
                    {formatXaf(receipt.payment.amountXaf)}
                  </span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Votre numéro Mobile Money est masqué dans les journaux de paiement. En cas
                  d’indisponibilité constatée par le pharmacien, l’autorisation est annulée
                  automatiquement.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCloseDrawer}
                className="w-full h-11 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Fermer le reçu
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">Votre panier est vide</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Sélectionnez des médicaments ou produits de parapharmacie depuis le catalogue ou une
                fiche officine pour réserver et payer en ligne via MTN MoMo ou Airtel Money.
              </p>
            </div>
          ) : (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <p className="text-xs text-slate-500">Officine sélectionnée</p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">{targetPharmacyName}</p>
              </div>

              {hasPrescriptionItem && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
                  Un ou plusieurs produits nécessitent une ordonnance médicale à présenter lors du
                  contrôle officinal.
                </div>
              )}

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {items.map((item) => (
                  <div
                    key={`${item.pharmacyId}-${item.medicationId}`}
                    className="p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {item.medicationName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.dosage} ·{' '}
                        <span className="font-mono-tabular">
                          {formatXaf(item.unitPriceXaf)} / u
                        </span>
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(item.pharmacyId, item.medicationId, item.quantity - 1)
                          }
                          className="w-7 h-7 flex items-center justify-center border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono-tabular text-xs font-semibold w-6 text-center">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(
                              item.pharmacyId,
                              item.medicationId,
                              Math.min(item.maxQuantity, item.quantity + 1)
                            )
                          }
                          className="w-7 h-7 flex items-center justify-center border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-2">
                      <p className="font-mono-tabular text-xs font-semibold text-slate-900">
                        {formatXaf(item.unitPriceXaf * item.quantity)}
                      </p>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.pharmacyId, item.medicationId)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Retirer"
                      >
                        <Trash2 className="w-3.5 h-3.5 ml-auto" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleConfirm} className="space-y-4 pt-1">
                <div className="flex items-center justify-between text-sm font-semibold py-2.5 border-y border-slate-200">
                  <span>Total vérifié à régler</span>
                  <span className="font-mono-tabular text-base text-emerald-700">
                    {formatXaf(totalAmount)}
                  </span>
                </div>

                {/* Payment Method Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-800">
                    Mode de paiement sécurisé
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setProvider('MTN MoMo')}
                      className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                        provider === 'MTN MoMo'
                          ? 'bg-[#FFCC00] border-amber-500 text-slate-950 shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Smartphone className="w-4 h-4 mb-1" />
                      <span className="block text-xs font-bold leading-tight">MTN MoMo</span>
                      <span className="block text-[11px] opacity-80">06 / Instant</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setProvider('Airtel Money')}
                      className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                        provider === 'Airtel Money'
                          ? 'bg-red-600 border-red-700 text-white shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Smartphone className="w-4 h-4 mb-1" />
                      <span className="block text-xs font-bold leading-tight">Airtel Money</span>
                      <span className="block text-[11px] opacity-85">05 / 04</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setProvider('Espèces au comptoir')}
                      className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                        provider === 'Espèces au comptoir'
                          ? 'bg-emerald-700 border-emerald-800 text-white shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Banknote className="w-4 h-4 mb-1" />
                      <span className="block text-xs font-bold leading-tight">Au comptoir</span>
                      <span className="block text-[11px] opacity-85">Espèces</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <input
                    type="text"
                    required
                    value={citizenName}
                    onChange={(e) => setCitizenName(e.target.value)}
                    placeholder="Votre nom complet"
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-700"
                  />
                  <input
                    type="tel"
                    required
                    value={citizenPhone}
                    onChange={(e) => setCitizenPhone(e.target.value)}
                    placeholder="Téléphone de contact (+242 06 ...)"
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-700 font-mono-tabular"
                  />

                  {provider !== 'Espèces au comptoir' && (
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">
                        Numéro {provider} à débiter (masqué après validation)
                      </label>
                      <input
                        type="tel"
                        required
                        value={paymentPhone}
                        onChange={(e) => setPaymentPhone(e.target.value)}
                        placeholder={
                          provider === 'MTN MoMo' ? '+242 06 600 00 00' : '+242 05 500 00 00'
                        }
                        className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-700 font-mono-tabular"
                      />
                    </div>
                  )}

                  <select
                    value={deliveryMode}
                    onChange={(e) => setDeliveryMode(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="Retrait en pharmacie">Retrait au comptoir de garde</option>
                    <option value="Livraison à domicile">Livraison à domicile (coursier)</option>
                  </select>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Quartier ou précision utile pour le pharmacien"
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-start gap-2.5 text-[11px] text-slate-600 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    Séquestre officinal : les montants sont recalculés sur le serveur et validés par
                    le pharmacien avant encaissement. Vos numéros sont masqués.
                  </span>
                </div>

                {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting
                    ? 'Sécurisation en cours...'
                    : provider === 'Espèces au comptoir'
                    ? `Réserver (${formatXaf(totalAmount)})`
                    : `Payer ${formatXaf(totalAmount)} via ${provider}`}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
