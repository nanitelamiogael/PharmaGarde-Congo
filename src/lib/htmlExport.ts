export interface ExportPharmacyItem {
  id: number;
  name: string;
  city: string;
  district: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  isOnDuty: boolean;
  dutyHours: string;
  inventory: Array<{
    medicationName: string;
    genericName: string;
    category: string;
    quantity: number;
    priceXaf: number;
    requiresPrescription: boolean;
  }>;
}

export interface ExportCatalogItem {
  medicationId: number;
  name: string;
  genericName: string;
  category: string;
  dosage: string;
  form: string;
  requiresPrescription: boolean;
  minPriceXaf: number;
  maxPriceXaf: number;
  totalQuantity: number;
  availablePharmaciesCount: number;
  onDutyAvailableCount: number;
}

export interface ExportCalendarData {
  calendars: Array<{
    title: string;
    city: string;
    periodLabel: string;
    startDate: string;
    endDate: string;
    summary: string;
  }>;
  approvedShifts: Array<{
    pharmacyName: string;
    city: string;
    district: string;
    address: string;
    phone: string;
    shiftType: string;
    startDate: string;
    endDate: string;
  }>;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export interface ExportOfficialNotice {
  title: string;
  message: string;
}

export function buildStandaloneHtmlExport(params: {
  pharmacies: ExportPharmacyItem[];
  catalog: ExportCatalogItem[];
  calendarsData: ExportCalendarData;
  generatedAtIso: string;
  officialNotice?: ExportOfficialNotice | null;
}): string {
  const { pharmacies, catalog, calendarsData, generatedAtIso, officialNotice } = params;

  const onDutyCount = pharmacies.filter((p) => p.isOnDuty).length;
  const totalUnits = pharmacies.reduce(
    (sum, p) => sum + p.inventory.reduce((s, item) => s + item.quantity, 0),
    0
  );
  const cities = Array.from(new Set(pharmacies.map((p) => p.city)));
  const districts = Array.from(new Set(pharmacies.map((p) => p.district).filter(Boolean))).sort();
  const generatedLabel = new Date(generatedAtIso).toLocaleString('fr-FR', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const payload = {
    pharmacies: pharmacies.map((p) => ({
      id: p.id,
      name: p.name,
      city: p.city,
      district: p.district,
      address: p.address,
      phone: p.phone,
      latitude: p.latitude,
      longitude: p.longitude,
      isOnDuty: p.isOnDuty,
      dutyHours: p.dutyHours,
      inventory: p.inventory.map((i) => ({
        medicationName: i.medicationName,
        genericName: i.genericName,
        category: i.category,
        quantity: i.quantity,
        priceXaf: i.priceXaf,
        requiresPrescription: i.requiresPrescription,
      })),
    })),
    catalog: catalog.map((c) => ({
      medicationId: c.medicationId,
      name: c.name,
      genericName: c.genericName,
      category: c.category,
      dosage: c.dosage,
      form: c.form,
      requiresPrescription: c.requiresPrescription,
      minPriceXaf: c.minPriceXaf,
      maxPriceXaf: c.maxPriceXaf,
      totalQuantity: c.totalQuantity,
      availablePharmaciesCount: c.availablePharmaciesCount,
      onDutyAvailableCount: c.onDutyAvailableCount,
    })),
    calendars: calendarsData.calendars,
    approvedShifts: calendarsData.approvedShifts,
  };

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PharmaGarde Congo — Export HTML Officiel</title>
  <meta name="description" content="Export HTML autonome du réseau PharmaGarde Congo : pharmacies de garde, disponibilité des médicaments en FCFA et calendriers officiels." />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #F8FAF9;
      --surface: #FFFFFF;
      --ink: #0F172A;
      --muted: #475569;
      --subtle: #64748B;
      --border: #E2E8F0;
      --emerald: #047857;
      --emerald-dark: #065F46;
      --emerald-soft: #ECFDF5;
      --lime: #D9F95F;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    h1, h2, h3, .font-display {
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      letter-spacing: -0.02em;
      margin: 0;
    }
    .font-mono {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
      font-variant-numeric: tabular-nums;
    }
    a { color: inherit; text-decoration: none; }
    .container { max-width: 1200px; margin: 0 auto; padding: 0 24px; }

    header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .topbar {
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
    }
    .brand { font-size: 18px; font-weight: 800; color: var(--ink); white-space: nowrap; }
    .nav { display: flex; gap: 24px; align-items: center; }
    .nav button {
      background: none;
      border: none;
      border-bottom: 2px solid transparent;
      padding: 6px 0;
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      color: var(--muted);
      cursor: pointer;
    }
    .nav button.active {
      color: var(--emerald);
      border-bottom-color: var(--emerald);
    }
    .top-cta {
      background: var(--emerald);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      padding: 9px 14px;
      border-radius: 8px;
      white-space: nowrap;
    }

    main { padding: 32px 0 56px; }
    .hero {
      background: linear-gradient(125deg, #091714 0%, #0D2D24 58%, #047857 100%);
      color: #fff;
      border-radius: 16px;
      padding: 40px 36px;
      margin-bottom: 28px;
    }
    .hero-eyebrow {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: var(--lime);
      margin-bottom: 14px;
    }
    .hero h1 {
      font-size: clamp(28px, 4vw, 44px);
      line-height: 1.06;
      font-weight: 800;
      text-transform: uppercase;
      max-width: 660px;
    }
    .hero p {
      color: rgba(241, 245, 249, 0.9);
      max-width: 600px;
      margin: 14px 0 24px;
      font-size: 15px;
    }
    .hero-search {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      background: rgba(255, 255, 255, 0.96);
      padding: 8px;
      border-radius: 12px;
      max-width: 720px;
    }
    .hero-search input {
      flex: 1 1 260px;
      border: none;
      outline: none;
      padding: 10px 12px;
      font: inherit;
      font-size: 14px;
      color: var(--ink);
      background: transparent;
    }
    .hero-search select {
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
      font: inherit;
      font-size: 13px;
      color: var(--ink);
      background: #F8FAFC;
    }
    .hero-search button {
      background: var(--emerald);
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 10px 18px;
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }

    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 20px;
      margin-bottom: 28px;
    }
    .metric {
      border-top: 2px solid var(--emerald);
      padding-top: 12px;
    }
    .metric-val {
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-size: 32px;
      font-weight: 800;
      color: var(--ink);
      line-height: 1.1;
    }
    .metric-lbl { font-size: 13px; color: var(--muted); margin-top: 6px; }

    .toolbar {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 20px;
    }
    .city-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
    .city-tab {
      border: 1px solid var(--border);
      background: #F8FAFC;
      color: var(--muted);
      border-radius: 8px;
      padding: 7px 12px;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .city-tab.active {
      background: var(--emerald);
      border-color: var(--emerald);
      color: #fff;
    }
    .toggle-btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      border-radius: 8px;
      padding: 8px 14px;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .toggle-btn.active {
      background: var(--emerald-soft);
      border-color: var(--emerald);
      color: var(--emerald-dark);
    }

    .grid-cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 16px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 14px;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }
    .card-meta { font-size: 11px; color: var(--subtle); font-weight: 600; }
    .card-title { font-size: 16px; font-weight: 700; margin-top: 2px; }
    .card-address { font-size: 13px; color: var(--muted); margin-top: 4px; }
    .status-text { font-size: 11px; font-weight: 700; white-space: nowrap; }
    .status-duty { color: var(--emerald); }
    .status-open { color: var(--subtle); }
    .mini-stock {
      border-top: 1px solid #F1F5F9;
      padding-top: 10px;
      font-size: 12px;
      color: var(--muted);
    }
    .mini-stock-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 3px 0;
    }
    .card-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding-top: 6px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-outline { border: 1px solid var(--border); background: #fff; color: var(--ink); }
    .btn-primary { border: 1px solid var(--emerald); background: var(--emerald); color: #fff; }

    .table-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow-x: auto;
    }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th {
      text-align: left;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--subtle);
      background: #F8FAFC;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
    }
    td { padding: 12px 16px; border-bottom: 1px solid #F1F5F9; vertical-align: top; }
    tr:last-child td { border-bottom: none; }

    .hidden { display: none !important; }
    footer {
      border-top: 1px solid var(--border);
      background: var(--surface);
      padding: 24px 0;
      font-size: 12px;
      color: var(--subtle);
    }
    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
    }
    @media (max-width: 720px) {
      .nav { gap: 14px; }
      .top-cta { display: none; }
      .hero { padding: 28px 20px; }
    }
  </style>
</head>
<body>
  <header>
    <div class="container topbar">
      <div class="brand font-display">PharmaGarde Congo</div>
      <nav class="nav" aria-label="Navigation principale">
        <button type="button" class="active" data-section="pharmacies">Accueil &amp; Garde</button>
        <button type="button" data-section="catalog">Catalogue</button>
        <button type="button" data-section="calendars">Calendrier</button>
      </nav>
      <a class="top-cta" href="https://pharmagarde.cg/" target="_blank" rel="noreferrer">Ouvrir pharmagarde.cg</a>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <div class="hero-eyebrow">+ EXPORT HTML AUTONOME · RÉSEAU NATIONAL CONGO</div>
      <h1>Votre santé, accompagnée avec soin</h1>
      <p>
        Annuaire complet des officines de garde sur tout le territoire congolais, stocks vérifiés en FCFA, appels directs et itinéraires GPS.
      </p>
      <div class="hero-search">
        <input id="searchInput" type="search" placeholder="Rechercher un médicament (Coartem, palu, fièvre...) ou une officine" />
        <select id="citySelect" aria-label="Choisir une ville">
          <option value="Toutes">Toutes les villes</option>
          ${cities.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
        </select>
        <button id="clearSearchBtn" type="button">Réinitialiser</button>
      </div>
    </section>

    ${
      officialNotice
        ? `<section style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:14px 18px;margin-bottom:24px;font-size:13px;color:#78350F;">
      <div style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#92400E;margin-bottom:4px;">Information officielle · Direction de la Pharmacie</div>
      <strong>${escapeHtml(officialNotice.title)}</strong> — ${escapeHtml(officialNotice.message)}
    </section>`
        : ''
    }

    <section class="metrics" aria-label="Indicateurs du réseau">
      <div class="metric">
        <div class="metric-val">${onDutyCount}</div>
        <div class="metric-lbl">officines de garde actives sur ${pharmacies.length} pharmacies</div>
      </div>
      <div class="metric">
        <div class="metric-val">${totalUnits.toLocaleString('fr-FR')}</div>
        <div class="metric-lbl">unités disponibles dans les stocks exportés</div>
      </div>
      <div class="metric">
        <div class="metric-val">${catalog.length}</div>
        <div class="metric-lbl">références pharmaceutiques tarifiées en FCFA</div>
      </div>
      <div class="metric">
        <div class="metric-val">${cities.length} villes</div>
        <div class="metric-lbl">${escapeHtml(cities.join(' · '))}</div>
      </div>
    </section>

    <section id="sec-pharmacies">
      <div class="toolbar">
        <div class="city-tabs" id="cityTabs">
          <button type="button" class="city-tab active" data-city="Toutes">Toutes</button>
          ${cities
            .map(
              (c) =>
                `<button type="button" class="city-tab" data-city="${escapeHtml(c)}">${escapeHtml(c)}</button>`
            )
            .join('')}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <select id="districtSelect" aria-label="Filtrer par arrondissement" style="border:1px solid var(--border);border-radius:8px;padding:7px 10px;font:inherit;font-size:12px;color:var(--ink);background:#F8FAFC;">
            <option value="Tous">Tous les arrondissements</option>
            ${districts
              .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`)
              .join('')}
          </select>
          <button type="button" id="dutyOnlyBtn" class="toggle-btn">De garde uniquement</button>
        </div>
      </div>
      <div id="pharmaciesGrid" class="grid-cards"></div>
    </section>

    <section id="sec-catalog" class="hidden">
      <div class="toolbar">
        <div>
          <h2 style="font-size:18px;">Catalogue national des produits (${catalog.length} références)</h2>
          <p style="margin:2px 0 0;font-size:12px;color:var(--subtle);">Tarifs officiels relevés dans le réseau PharmaGarde Congo</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Produit / DCI</th>
              <th>Catégorie</th>
              <th>Fourchette tarifaire</th>
              <th>Stock cumulé</th>
              <th>Disponibilité</th>
            </tr>
          </thead>
          <tbody id="catalogBody"></tbody>
        </table>
      </div>
    </section>

    <section id="sec-calendars" class="hidden">
      <div class="toolbar">
        <div>
          <h2 style="font-size:18px;">Calendriers &amp; tours de garde publiés</h2>
          <p style="margin:2px 0 0;font-size:12px;color:var(--subtle);">Plannings officiels validés par les autorités départementales</p>
        </div>
      </div>
      <div id="calendarsGrid" class="grid-cards" style="margin-bottom:20px;"></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Officine</th>
              <th>Ville &amp; Quartier</th>
              <th>Type de garde</th>
              <th>Période</th>
              <th>Téléphone</th>
            </tr>
          </thead>
          <tbody id="shiftsBody"></tbody>
        </table>
      </div>
    </section>
  </main>

  <footer>
    <div class="container footer-inner">
      <div><strong>PharmaGarde Congo</strong> · Export HTML statique généré le ${escapeHtml(generatedLabel)}</div>
      <div>Portail en ligne : <a href="https://pharmagarde.cg/" style="color:var(--emerald);font-weight:600;">https://pharmagarde.cg/</a></div>
    </div>
  </footer>

  <script>
    const EXPORT_DATA = ${safeJsonForScript(payload)};
    const ALIASES = {
      PALU: ['coartem', 'artemether', 'quinine', 'tdr', 'antipaludeen'],
      PALUDISME: ['coartem', 'artemether', 'quinine', 'tdr', 'antipaludeen'],
      FIEVRE: ['paracetamol', 'doliprane', 'efferalgan', 'ibuprofene', 'antalgique'],
      DOULEUR: ['paracetamol', 'doliprane', 'ibuprofene', 'antalgique'],
      ANTIBIO: ['amoxicilline', 'augmentin', 'ciprofloxacine', 'azithromycine', 'antibiotique'],
      ANTIBIOTIQUE: ['amoxicilline', 'augmentin', 'ciprofloxacine', 'azithromycine'],
      ASTHME: ['ventoline', 'salbutamol', 'oxygene'],
      DIARRHEE: ['sro', 'zinc', 'rehydratation'],
      TENSION: ['amlodipine', 'losartan', 'cardiologie'],
      DIABETE: ['metformine', 'insuline'],
      ESTOMAC: ['omeprazole', 'gastrique']
    };
    const state = {
      section: 'pharmacies',
      city: 'Toutes',
      district: 'Tous',
      dutyOnly: false,
      query: ''
    };

    function norm(v) {
      return String(v == null ? '' : v)
        .normalize('NFD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .toLowerCase();
    }

    function matchQuery(query, haystack) {
      const q = norm(query).trim();
      if (!q) return true;
      const h = norm(haystack);
      if (h.includes(q)) return true;
      const aliasList = ALIASES[q.toUpperCase()];
      if (aliasList) {
        return aliasList.some(function(term) { return h.includes(norm(term)); });
      }
      return false;
    }

    function esc(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function fmtXaf(n) {
      return Number(n || 0).toLocaleString('fr-FR') + ' FCFA';
    }

    function updateDistrictOptions() {
      const select = document.getElementById('districtSelect');
      if (!select) return;
      const list = Array.from(new Set(EXPORT_DATA.pharmacies
        .filter(function(p) { return state.city === 'Toutes' || p.city === state.city; })
        .map(function(p) { return p.district; })
        .filter(Boolean))).sort();
      select.innerHTML = '<option value="Tous">Tous les arrondissements</option>'
        + list.map(function(d) { return '<option value="' + esc(d) + '">' + esc(d) + '</option>'; }).join('');
      if (list.indexOf(state.district) === -1) state.district = 'Tous';
      select.value = state.district;
    }

    function renderPharmacies() {
      const filtered = EXPORT_DATA.pharmacies.filter(function(p) {
        if (state.city !== 'Toutes' && p.city !== state.city) return false;
        if (state.district !== 'Tous' && p.district !== state.district) return false;
        if (state.dutyOnly && !p.isOnDuty) return false;
        if (!state.query.trim()) return true;
        const searchable = [p.name, p.city, p.district, p.address].concat(
          p.inventory.map(function(i) { return i.medicationName + ' ' + i.genericName + ' ' + i.category; })
        ).join(' ');
        return matchQuery(state.query, searchable);
      });

      const grid = document.getElementById('pharmaciesGrid');
      if (!filtered.length) {
        grid.innerHTML = '<div class="card" style="grid-column:1/-1;"><p style="margin:0;color:var(--muted);font-size:14px;">Aucune pharmacie ne correspond à ces critères.</p></div>';
        return;
      }

      grid.innerHTML = filtered.map(function(p) {
        const available = p.inventory.filter(function(i) { return i.quantity > 0; });
        const preview = available.slice(0, 4);
        const mapsUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.latitude + ',' + p.longitude);
        const telHref = 'tel:' + p.phone.replace(/\\s+/g, '');
        return '<article class="card">'
          + '<div>'
          + '<div class="card-head">'
          + '<div>'
          + '<div class="card-meta">' + esc(p.city) + ' · ' + esc(p.district) + '</div>'
          + '<h3 class="card-title">' + esc(p.name) + '</h3>'
          + '</div>'
          + '<span class="status-text ' + (p.isOnDuty ? 'status-duty' : 'status-open') + '">' + (p.isOnDuty ? 'De garde' : 'Ouverte') + '</span>'
          + '</div>'
          + '<p class="card-address">' + esc(p.address) + '</p>'
          + '<div class="font-mono" style="font-size:11px;color:var(--subtle);margin-top:6px;">' + esc(p.dutyHours) + ' · ' + available.length + ' produit(s) en stock</div>'
          + '<div class="mini-stock" style="margin-top:10px;">'
          + preview.map(function(m) {
              return '<div class="mini-stock-row"><span>' + esc(m.medicationName) + '</span><span class="font-mono">' + fmtXaf(m.priceXaf) + '</span></div>';
            }).join('')
          + '</div>'
          + '</div>'
          + '<div class="card-actions">'
          + '<a class="btn btn-outline" href="' + esc(telHref) + '">Appeler ' + esc(p.phone) + '</a>'
          + '<a class="btn btn-primary" href="' + esc(mapsUrl) + '" target="_blank" rel="noreferrer">Itinéraire GPS</a>'
          + '</div>'
          + '</article>';
      }).join('');
    }

    function renderCatalog() {
      const filtered = EXPORT_DATA.catalog.filter(function(c) {
        if (!state.query.trim()) return true;
        return matchQuery(state.query, c.name + ' ' + c.genericName + ' ' + c.category);
      });
      document.getElementById('catalogBody').innerHTML = filtered.map(function(c) {
        return '<tr>'
          + '<td><strong>' + esc(c.name) + '</strong><div style="font-size:11px;color:var(--subtle);">' + esc(c.genericName) + ' · ' + esc(c.dosage) + '</div></td>'
          + '<td>' + esc(c.category) + (c.requiresPrescription ? '<div style="font-size:11px;color:#B45309;font-weight:600;">Sur ordonnance</div>' : '') + '</td>'
          + '<td class="font-mono">' + fmtXaf(c.minPriceXaf) + (c.maxPriceXaf > c.minPriceXaf ? ' – ' + fmtXaf(c.maxPriceXaf) : '') + '</td>'
          + '<td class="font-mono">' + esc(c.totalQuantity) + ' unité(s)</td>'
          + '<td>' + esc(c.availablePharmaciesCount) + ' officine(s) (' + esc(c.onDutyAvailableCount) + ' de garde)</td>'
          + '</tr>';
      }).join('');
    }

    function renderCalendars() {
      document.getElementById('calendarsGrid').innerHTML = EXPORT_DATA.calendars.map(function(cal) {
        return '<article class="card">'
          + '<div>'
          + '<div class="card-meta">' + esc(cal.city) + ' · ' + esc(cal.periodLabel) + '</div>'
          + '<h3 class="card-title">' + esc(cal.title) + '</h3>'
          + '<p class="card-address">' + esc(cal.summary) + '</p>'
          + '</div>'
          + '<div class="font-mono" style="font-size:11px;color:var(--emerald);">Du ' + esc(cal.startDate) + ' au ' + esc(cal.endDate) + '</div>'
          + '</article>';
      }).join('');

      document.getElementById('shiftsBody').innerHTML = EXPORT_DATA.approvedShifts.map(function(s) {
        return '<tr>'
          + '<td><strong>' + esc(s.pharmacyName) + '</strong><div style="font-size:11px;color:var(--subtle);">' + esc(s.address) + '</div></td>'
          + '<td>' + esc(s.city) + ' · ' + esc(s.district) + '</td>'
          + '<td>' + esc(s.shiftType) + '</td>'
          + '<td class="font-mono">' + esc(s.startDate) + ' → ' + esc(s.endDate) + '</td>'
          + '<td><a href="tel:' + esc(s.phone.replace(/\\s+/g, '')) + '" style="color:var(--emerald);font-weight:600;">' + esc(s.phone) + '</a></td>'
          + '</tr>';
      }).join('');
    }

    function renderAll() {
      renderPharmacies();
      renderCatalog();
      renderCalendars();
    }

    document.querySelectorAll('.nav button').forEach(function(btn) {
      btn.addEventListener('click', function() {
        const target = btn.getAttribute('data-section');
        state.section = target;
        document.querySelectorAll('.nav button').forEach(function(b) {
          b.classList.toggle('active', b.getAttribute('data-section') === target);
        });
        document.getElementById('sec-pharmacies').classList.toggle('hidden', target !== 'pharmacies');
        document.getElementById('sec-catalog').classList.toggle('hidden', target !== 'catalog');
        document.getElementById('sec-calendars').classList.toggle('hidden', target !== 'calendars');
      });
    });

    function syncCity(city) {
      state.city = city;
      state.district = 'Tous';
      document.getElementById('citySelect').value = city;
      document.querySelectorAll('.city-tab').forEach(function(tab) {
        tab.classList.toggle('active', tab.getAttribute('data-city') === city);
      });
      updateDistrictOptions();
      renderPharmacies();
    }

    document.getElementById('cityTabs').addEventListener('click', function(e) {
      const btn = e.target.closest('.city-tab');
      if (btn) syncCity(btn.getAttribute('data-city'));
    });

    document.getElementById('citySelect').addEventListener('change', function(e) {
      syncCity(e.target.value);
    });

    document.getElementById('districtSelect').addEventListener('change', function(e) {
      state.district = e.target.value;
      renderPharmacies();
    });

    document.getElementById('dutyOnlyBtn').addEventListener('click', function(e) {
      state.dutyOnly = !state.dutyOnly;
      e.target.classList.toggle('active', state.dutyOnly);
      renderPharmacies();
    });

    document.getElementById('searchInput').addEventListener('input', function(e) {
      state.query = e.target.value;
      renderAll();
    });

    document.getElementById('clearSearchBtn').addEventListener('click', function() {
      state.query = '';
      state.dutyOnly = false;
      state.district = 'Tous';
      document.getElementById('searchInput').value = '';
      document.getElementById('dutyOnlyBtn').classList.remove('active');
      syncCity('Toutes');
      renderAll();
    });

    updateDistrictOptions();
    renderAll();
  </script>
</body>
</html>
`;
}
