import { useCallback, useEffect, useMemo, useState } from 'react';
import { Phone, Plus, Search, ShoppingBag, X } from 'lucide-react';
import { motion } from 'motion/react';
import { cachedApiFetch, formatXaf, matchesQueryWithAliases } from '../lib/api';
import { BasketItem, CatalogProduct, MedicationSearchHit } from '../types';

const CATEGORIES = [
  'Tous',
  'Antipaludéen',
  'Antibiotique',
  'Antalgique',
  'Pédiatrie',
  'Cardiologie',
  'Urgence',
  'Parapharmacie & Hygiène',
];

interface CatalogExplorerProps {
  basketCount: number;
  onAddToBasket: (item: BasketItem) => void;
  onOpenBasket: () => void;
}

export function CatalogExplorer({
  basketCount,
  onAddToBasket,
  onOpenBasket,
}: CatalogExplorerProps) {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Tous');
  const [city, setCity] = useState('Toutes');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [sortBy, setSortBy] = useState<'availability' | 'price_asc' | 'name'>('availability');

  const [activeProduct, setActiveProduct] = useState<CatalogProduct | null>(null);
  const [addedNotice, setAddedNotice] = useState<string | null>(null);

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const { data: res } = await cachedApiFetch<CatalogProduct[]>('/api/catalog', {
        forceRefresh,
      });
      setProducts(res);
      setActiveProduct((prev) =>
        prev ? res.find((p) => p.medicationId === prev.medicationId) ?? null : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du catalogue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog(false);
  }, [loadCatalog]);

  const availableCities = useMemo(() => {
    const citySet = new Set<string>();
    for (const p of products) {
      for (const o of p.offers) {
        if (o.city) citySet.add(o.city);
      }
    }
    return ['Toutes', ...Array.from(citySet).sort()];
  }, [products]);

  const visibleProducts = useMemo(() => {
    const mapped = products
      .map((p) => {
        const scopedOffers =
          city === 'Toutes' ? p.offers : p.offers.filter((o) => o.city === city);
        if (city !== 'Toutes' && scopedOffers.length === 0) return null;

        const totalQuantity = scopedOffers.reduce((sum, o) => sum + o.quantity, 0);
        const availableOffers = scopedOffers.filter((o) => o.quantity > 0);
        const prices = scopedOffers.map((o) => o.priceXaf);
        const minPriceXaf = prices.length ? Math.min(...prices) : p.minPriceXaf;
        const maxPriceXaf = prices.length ? Math.max(...prices) : p.maxPriceXaf;

        return {
          ...p,
          offers: scopedOffers,
          totalQuantity,
          availablePharmaciesCount: availableOffers.length,
          onDutyAvailableCount: availableOffers.filter((o) => o.isOnDuty).length,
          minPriceXaf,
          maxPriceXaf,
        };
      })
      .filter((p): p is CatalogProduct => p !== null)
      .filter((p) => {
        if (category !== 'Tous' && p.category !== category) return false;
        if (inStockOnly && p.totalQuantity <= 0) return false;
        if (!search.trim()) return true;
        return matchesQueryWithAliases(
          search,
          `${p.name} ${p.genericName} ${p.category} ${p.description} ${p.form}`
        );
      });

    return mapped.sort((a, b) => {
      if (sortBy === 'price_asc') return a.minPriceXaf - b.minPriceXaf;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return b.onDutyAvailableCount - a.onDutyAvailableCount || b.totalQuantity - a.totalQuantity;
    });
  }, [products, city, category, inStockOnly, search, sortBy]);

  const handleAddOffer = (product: CatalogProduct, offer: MedicationSearchHit) => {
    if (offer.quantity <= 0) return;
    onAddToBasket({
      pharmacyId: offer.pharmacyId,
      pharmacyName: offer.pharmacyName,
      medicationId: product.medicationId,
      medicationName: product.name,
      dosage: product.dosage,
      unitPriceXaf: offer.priceXaf,
      quantity: 1,
      maxQuantity: offer.quantity,
      requiresPrescription: product.requiresPrescription,
    });
    setAddedNotice(`${product.name} ajouté depuis ${offer.pharmacyName}.`);
  };

  return (
    <div className="space-y-8">
      {/* Header & Basket Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">
            Stocks officinaux synchronisés · Tarifs en FCFA · Paiement MTN MoMo & Airtel Money
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            Catalogue des médicaments & parapharmacie
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Comparez les disponibilités en temps réel dans toutes les officines du réseau,
            réservez et réglez en toute sécurité avant de vous déplacer.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenBasket}
          className="px-4 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShoppingBag className="w-4 h-4" />
          Mon panier ({basketCount})
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nom commercial, molécule (DCI) ou besoin..."
              className="w-full h-10 pl-10 pr-3 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-700"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            >
              {availableCities.map((c) => (
                <option key={c} value={c}>
                  Ville : {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'availability' | 'price_asc' | 'name')}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="availability">Dispo & garde</option>
              <option value="price_asc">Prix croissant</option>
              <option value="name">Nom A–Z</option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center">
            <button
              type="button"
              onClick={() => setInStockOnly((v) => !v)}
              className={`w-full h-10 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                inStockOnly
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {inStockOnly ? 'En stock uniquement' : 'Tout afficher'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                category === cat
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {addedNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{addedNotice}</span>
          <button
            type="button"
            onClick={onOpenBasket}
            className="underline font-semibold cursor-pointer"
          >
            Voir le panier
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Product Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((k) => (
            <div key={k} className="h-52 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Aucun produit ne correspond à votre recherche.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleProducts.map((product) => {
            const bestDutyOffer =
              product.offers.find((o) => o.isOnDuty && o.quantity > 0) ??
              product.offers.find((o) => o.quantity > 0);

            return (
              <motion.article
                key={product.medicationId}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5 hover:border-emerald-300 transition-colors"
              >
                <div className="space-y-2">
                  <p className="text-xs text-slate-500">
                    {product.category} · {product.form}
                    {product.requiresPrescription ? ' · Ordonnance' : ''}
                  </p>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {product.name}
                  </h2>
                  <p className="text-xs font-medium text-emerald-800">
                    {product.genericName} · {product.dosage}
                  </p>
                  {product.description && (
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {product.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono-tabular text-base font-bold text-slate-900">
                      {product.minPriceXaf === product.maxPriceXaf
                        ? formatXaf(product.minPriceXaf)
                        : `${formatXaf(product.minPriceXaf)} – ${formatXaf(product.maxPriceXaf)}`}
                    </span>
                    <span className="font-mono-tabular text-xs text-emerald-700 font-medium">
                      {product.availablePharmaciesCount} officine(s) · {product.totalQuantity} u.
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveProduct(product)}
                      className="flex-1 h-9 px-3 text-xs font-semibold border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      Comparer ({product.offers.length})
                    </button>
                    {bestDutyOffer && (
                      <button
                        type="button"
                        onClick={() => handleAddOffer(product, bestDutyOffer)}
                        className="h-9 px-3.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Réserver
                      </button>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Product Detail & Multi-Pharmacy Comparator Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-emerald-700 font-medium">
                  {activeProduct.category} · {activeProduct.manufacturer}
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {activeProduct.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeProduct.genericName} · {activeProduct.dosage} · {activeProduct.form}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {activeProduct.description && (
                <p className="text-sm text-slate-700 leading-relaxed">{activeProduct.description}</p>
              )}

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Pharmacie</th>
                      <th className="py-2.5 px-4">Statut</th>
                      <th className="py-2.5 px-4 text-right">Stock</th>
                      <th className="py-2.5 px-4 text-right">Prix</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {activeProduct.offers.map((offer) => (
                      <tr key={offer.inventoryId} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{offer.pharmacyName}</div>
                          <div className="text-xs text-slate-500">
                            {offer.city} · {offer.district}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span
                            className={
                              offer.isOnDuty
                                ? 'text-emerald-700 font-semibold'
                                : 'text-slate-500'
                            }
                          >
                            {offer.isOnDuty ? 'De garde' : 'Standard'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular">
                          <span
                            className={
                              offer.quantity === 0
                                ? 'text-red-600'
                                : offer.quantity <= 6
                                ? 'text-amber-700 font-medium'
                                : 'text-emerald-700 font-medium'
                            }
                          >
                            {offer.quantity > 0 ? `${offer.quantity} disp.` : 'Rupture'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-medium text-slate-900">
                          {formatXaf(offer.priceXaf)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <a
                              href={`tel:${offer.phone.replace(/\s+/g, '')}`}
                              className="p-1.5 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100"
                              title="Appeler"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              disabled={offer.quantity === 0}
                              onClick={() => handleAddOffer(activeProduct, offer)}
                              className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                            >
                              + Panier
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
