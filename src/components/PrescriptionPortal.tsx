import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileText, QrCode, Send, Upload } from 'lucide-react';
import { apiFetch, cachedApiFetch, formatXaf } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { HealthInsurer, Pharmacy, Prescription } from '../types';

interface PrescriptionPortalProps {
  initialMedicationsList?: string;
}

export function PrescriptionPortal({ initialMedicationsList = '' }: PrescriptionPortalProps) {
  const { appUser, myPrescriptions, refreshProfile } = useAuth();
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [insurers, setInsurers] = useState<HealthInsurer[]>([]);
  const [pharmacyId, setPharmacyId] = useState<number>(1);
  const [citizenName, setCitizenName] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [deliveryMode, setDeliveryMode] = useState('Retrait au comptoir de garde');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [urgency, setUrgency] = useState('Urgent (garde de nuit)');
  const [pathologyCategory, setPathologyCategory] = useState('Paludisme');
  const [insurerId, setInsurerId] = useState<number | ''>('');
  const [insuranceMemberNumber, setInsuranceMemberNumber] = useState('');
  const [medicationsList, setMedicationsList] = useState(initialMedicationsList);
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
    prescription?: Prescription;
  } | null>(null);

  useEffect(() => {
    if (initialMedicationsList) {
      setMedicationsList(initialMedicationsList);
    }
  }, [initialMedicationsList]);

  useEffect(() => {
    apiFetch<Pharmacy[]>('/api/pharmacies')
      .then((list) => {
        setPharmacies(list);
        const firstDuty = list.find((p) => p.isOnDuty) ?? list[0];
        if (firstDuty) setPharmacyId(firstDuty.id);
      })
      .catch(() => {});
    cachedApiFetch<HealthInsurer[]>('/api/insurers')
      .then((res) => setInsurers(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (appUser) {
      setCitizenName((prev) => prev || appUser.displayName || '');
      setCitizenPhone((prev) => prev || appUser.phone || '');
    }
  }, [appUser]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAttachmentName(file.name);
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          setAttachmentPreviewUrl(typeof reader.result === 'string' ? reader.result : null);
        };
        reader.readAsDataURL(file);
      } else {
        setAttachmentPreviewUrl(null);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const created = await apiFetch<Prescription>('/api/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          pharmacyId,
          citizenName,
          citizenPhone,
          deliveryMode,
          deliveryAddress,
          medicationsList,
          urgency,
          attachmentName,
          pathologyCategory,
          insurerId: insurerId ? Number(insurerId) : null,
          insuranceMemberNumber,
        }),
      });
      const selectedInsurer = insurers.find((i) => i.id === Number(insurerId));
      setMedicationsList('');
      setAttachmentName('');
      setAttachmentPreviewUrl(null);
      setDeliveryAddress('');
      setFeedback({
        type: 'ok',
        text: `Ordonnance transmise à l’officine sous le code scan ${created.rxCode || `#${created.id}`}.${
          selectedInsurer
            ? ` Aperçu envoyé à ${selectedInsurer.shortName} (part estimée couverte : ${formatXaf(
                created.coveredAmountXaf ?? 0
              )}).`
            : ''
        }`,
        prescription: created,
      });
      if (appUser) {
        await refreshProfile();
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de l’envoi.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedPharmacy = pharmacies.find((p) => p.id === pharmacyId);

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-medium text-emerald-700">
          Service Prioritaire · Préparation en officine
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
          Envoyer mon ordonnance en ligne
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-2xl">
          Transmettez votre prescription à une pharmacie de garde avant votre venue. Le pharmacien
          vérifie le stock, prépare vos boîtes et confirme le tarif en FCFA.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Officine destinataire
              </label>
              <select
                value={pharmacyId}
                onChange={(e) => setPharmacyId(Number(e.target.value))}
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                {pharmacies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.city} ({p.district}) {p.isOnDuty ? '· DE GARDE' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nom complet du patient
              </label>
              <input
                type="text"
                required
                value={citizenName}
                onChange={(e) => setCitizenName(e.target.value)}
                placeholder="Ex : Brice Ngoma"
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Numéro de téléphone (+242)
              </label>
              <input
                type="tel"
                required
                value={citizenPhone}
                onChange={(e) => setCitizenPhone(e.target.value)}
                placeholder="+242 06 600 00 00"
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Mode de réception
              </label>
              <select
                value={deliveryMode}
                onChange={(e) => setDeliveryMode(e.target.value)}
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Retrait au comptoir de garde">Retrait au comptoir de garde</option>
                <option value="Livraison à domicile">Livraison à domicile</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Niveau d’urgence
              </label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Urgent (garde de nuit)">Urgent (garde de nuit)</option>
                <option value="Standard (dans la journée)">Standard (dans la journée)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Pathologie / Indication médicale
              </label>
              <select
                value={pathologyCategory}
                onChange={(e) => setPathologyCategory(e.target.value)}
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="Paludisme">Paludisme</option>
                <option value="Infections respiratoires & Asthme">
                  Infections respiratoires & Asthme
                </option>
                <option value="Hypertension & Cardiologie">Hypertension & Cardiologie</option>
                <option value="Affections pédiatriques & Fièvres">
                  Affections pédiatriques & Fièvres
                </option>
                <option value="Diabète & Endocrinologie">Diabète & Endocrinologie</option>
                <option value="Gastro-entérite & Diarrhées">Gastro-entérite & Diarrhées</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Assurance santé / Mutuelle Congo (optionnel)
              </label>
              <select
                value={insurerId}
                onChange={(e) =>
                  setInsurerId(e.target.value ? Number(e.target.value) : '')
                }
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="">Sans assurance (paiement direct)</option>
                {insurers.map((ins) => (
                  <option key={ins.id} value={ins.id}>
                    {ins.shortName} — {ins.coverageRatePercent}% tiers payant
                  </option>
                ))}
              </select>
            </div>
          </div>

          {insurerId !== '' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                N° de carte d’assuré (transmis à l’assureur pour aperçu tiers payant)
              </label>
              <input
                type="text"
                value={insuranceMemberNumber}
                onChange={(e) => setInsuranceMemberNumber(e.target.value)}
                placeholder="Ex : AGC-2026-99412"
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 font-mono-tabular"
              />
            </div>
          )}

          {deliveryMode === 'Livraison à domicile' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Adresse de livraison (quartier, repère)
              </label>
              <input
                type="text"
                required
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Ex : Poto-Poto, rue Mbaka n° 14"
                className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Médicaments et posologies figurant sur l’ordonnance
            </label>
            <textarea
              rows={4}
              required
              value={medicationsList}
              onChange={(e) => setMedicationsList(e.target.value)}
              placeholder="Ex : Augmentin 1 g (1 boîte), Doliprane 1000 mg (2 boîtes), Efferalgan pédiatrique (1 flacon)..."
              className="w-full p-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Photo ou scan de l’ordonnance (optionnel)
            </label>
            <label className="flex items-center justify-between gap-3 px-4 py-3 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer">
              <span className="text-xs text-slate-600 flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-700" />
                {attachmentName || 'Joindre une image JPG, PNG ou un document PDF'}
              </span>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={handleFileChange}
                className="hidden"
              />
              <span className="text-xs font-semibold text-emerald-700">Parcourir</span>
            </label>
            {attachmentPreviewUrl && (
              <div className="mt-3 border border-slate-200 rounded-lg p-2 bg-slate-50">
                <img
                  src={attachmentPreviewUrl}
                  alt="Aperçu du scan de l’ordonnance"
                  className="max-h-40 w-auto rounded object-contain mx-auto"
                />
              </div>
            )}
          </div>

          {feedback && (
            <div
              className={`p-3.5 rounded-lg text-xs font-medium space-y-1.5 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{feedback.text}</span>
              </div>
              {feedback.prescription?.rxCode && (
                <p className="font-mono-tabular text-xs font-semibold text-emerald-900 flex items-center gap-1.5 pl-6">
                  <QrCode className="w-3.5 h-3.5" />
                  Code de vérification officinal : {feedback.prescription.rxCode}
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Transmission en cours...' : 'Transmettre mon ordonnance à la pharmacie'}
          </button>
        </form>

        {/* Right Info & History Column */}
        <div className="lg:col-span-5 space-y-6">
          {selectedPharmacy && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <p className="text-xs font-medium text-emerald-700">
                Officine sélectionnée · {selectedPharmacy.city}
              </p>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {selectedPharmacy.name}
              </h2>
              <p className="text-sm text-slate-600">{selectedPharmacy.address}</p>
              <p className="text-xs text-slate-500 font-mono-tabular">
                {selectedPharmacy.dutyHours} · Tél : {selectedPharmacy.phone}
              </p>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-700" />
              Suivi de mes ordonnances
            </h2>
            {!appUser ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Connectez-vous via « Mon compte » pour consulter en temps réel l’avancement et le
                montant estimé de vos ordonnances.
              </p>
            ) : myPrescriptions.length === 0 ? (
              <p className="text-xs text-slate-500">Aucune ordonnance envoyée avec ce compte.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myPrescriptions.map((rx) => (
                  <div key={rx.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">
                        {rx.pharmacyName || `Officine #${rx.pharmacyId}`}
                        {rx.rxCode ? ` · ${rx.rxCode}` : ''}
                      </span>
                      <span className="font-semibold text-emerald-700">
                        {rx.status === 'ready'
                          ? 'Prête au comptoir'
                          : rx.status === 'preparing'
                          ? 'En préparation'
                          : rx.status === 'completed'
                          ? 'Délivrée'
                          : rx.status === 'rejected'
                          ? 'Refusée'
                          : 'Reçue'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{rx.medicationsList}</p>
                    {rx.estimatedTotalXaf > 0 && (
                      <p className="text-xs font-mono-tabular font-medium text-slate-800">
                        Montant estimé : {formatXaf(rx.estimatedTotalXaf)}
                        {rx.coveredAmountXaf && rx.coveredAmountXaf > 0
                          ? ` · Part assurance : ${formatXaf(rx.coveredAmountXaf)}`
                          : ''}
                      </p>
                    )}
                    {rx.pharmacyNotes && (
                      <p className="text-xs text-emerald-800">{rx.pharmacyNotes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
