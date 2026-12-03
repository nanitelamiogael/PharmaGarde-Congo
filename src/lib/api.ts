import { auth } from './firebase';

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    } catch {
      // Proceed without token if unavailable
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Erreur HTTP ${response.status}`);
  }
  return data as T;
}

export function formatXaf(amount: number): string {
  return `${amount.toLocaleString('fr-FR')} FCFA`;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function normText(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const PRODUCT_ALIASES: Array<{ keywords: string[]; targets: string[] }> = [
  {
    keywords: ['palu', 'paludisme', 'malaria', 'fievre palu', 'artemether', 'quinine'],
    targets: ['coartem', 'artesunate', 'quinine', 'test rapide paludisme', 'tdr'],
  },
  {
    keywords: ['fievre', 'douleur', 'mal de tete', 'cephalee', 'paracetamol'],
    targets: ['doliprane', 'efferalgan', 'ibuprofene', 'paracetamol'],
  },
  {
    keywords: ['antibio', 'infection', 'angine', 'otite', 'bronchite'],
    targets: ['augmentin', 'amoxicilline', 'azithromycine', 'ciprofloxacine', 'flagyl'],
  },
  {
    keywords: ['asthme', 'respiration', 'essoufflement', 'crise asthme', 'bronchospasme'],
    targets: ['ventoline', 'salbutamol', 'oxygene'],
  },
  {
    keywords: ['diarrhee', 'deshydratation', 'gastro', 'vomissement'],
    targets: ['sro', 'rehydratation', 'flagyl', 'metronidazole'],
  },
  {
    keywords: ['diabete', 'glycemie', 'sucre'],
    targets: ['insuline', 'lantus', 'metformine'],
  },
  {
    keywords: ['tension', 'hypertension', 'hta', 'coeur', 'pression'],
    targets: ['amlor', 'amlodipine', 'tensiometre'],
  },
  {
    keywords: ['estomac', 'gastrite', 'ulcere', 'brulure', 'reflux'],
    targets: ['omeprazole', 'spasfon'],
  },
  {
    keywords: ['plaie', 'desinfectant', 'pansement', 'blessure'],
    targets: ['betadine', 'compresses', 'gel hydroalcoolique'],
  },
];

export function matchesQueryWithAliases(query: string, searchableText: string): boolean {
  const nq = normText(query.trim());
  if (!nq) return true;
  const target = normText(searchableText);
  if (target.includes(nq)) return true;

  for (const group of PRODUCT_ALIASES) {
    const queryMatchesAlias = group.keywords.some((kw) => nq.includes(kw) || kw.includes(nq));
    if (queryMatchesAlias && group.targets.some((t) => target.includes(t))) {
      return true;
    }
  }
  return false;
}

interface CacheEntry<T> {
  data: T;
  syncedAt: number;
}

const MEMORY_CACHE = new Map<string, CacheEntry<unknown>>();
const STORAGE_PREFIX = 'pg_cg_cache_v1:';

function readStoredCache<T>(key: string): CacheEntry<T> | null {
  const mem = MEMORY_CACHE.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (parsed && parsed.data !== undefined && typeof parsed.syncedAt === 'number') {
      MEMORY_CACHE.set(key, parsed);
      return parsed;
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
  return null;
}

function writeStoredCache<T>(key: string, entry: CacheEntry<T>): void {
  MEMORY_CACHE.set(key, entry);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearApiCache(): void {
  MEMORY_CACHE.clear();
  if (typeof window === 'undefined') return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

export async function cachedApiFetch<T>(
  url: string,
  options: { ttlMs?: number; forceRefresh?: boolean } = {}
): Promise<{ data: T; syncedAt: number; fromCache: boolean }> {
  const ttlMs = options.ttlMs ?? 30_000;
  const cached = readStoredCache<T>(url);

  if (!options.forceRefresh && cached && Date.now() - cached.syncedAt < ttlMs) {
    return { data: cached.data, syncedAt: cached.syncedAt, fromCache: true };
  }

  try {
    const fresh = await apiFetch<T>(url);
    const entry: CacheEntry<T> = { data: fresh, syncedAt: Date.now() };
    writeStoredCache(url, entry);
    return { data: fresh, syncedAt: entry.syncedAt, fromCache: false };
  } catch (error) {
    if (cached) {
      return { data: cached.data, syncedAt: cached.syncedAt, fromCache: true };
    }
    throw error;
  }
}

