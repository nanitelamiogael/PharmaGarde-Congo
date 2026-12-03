import fs from 'node:fs';
import path from 'node:path';
import * as dotenv from 'dotenv';
import { ensureSeeded } from '../src/db/seed.ts';
import {
  getLatestOfficialNotice,
  getPublishedCalendarsAndShifts,
  listCatalogProducts,
  listPharmaciesWithInventory,
} from '../src/db/repository.ts';
import { buildStandaloneHtmlExport } from '../src/lib/htmlExport.ts';

dotenv.config();

async function run() {
  await ensureSeeded();
  const [pharmacies, catalog, calendarsData, officialNotice] = await Promise.all([
    listPharmaciesWithInventory(),
    listCatalogProducts(),
    getPublishedCalendarsAndShifts(),
    getLatestOfficialNotice(),
  ]);

  const html = buildStandaloneHtmlExport({
    pharmacies,
    catalog,
    calendarsData,
    generatedAtIso: new Date().toISOString(),
    officialNotice,
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const outDistPath = path.join(distDir, 'pharmagarde-congo.html');
  fs.writeFileSync(outDistPath, html, 'utf-8');

  const outRootPath = path.resolve(process.cwd(), 'pharmagarde-congo.html');
  fs.writeFileSync(outRootPath, html, 'utf-8');

  console.log(`Static HTML export generated: ${outDistPath} (${Buffer.byteLength(html, 'utf-8')} bytes)`);
  process.exit(0);
}

run().catch((err) => {
  console.error('HTML export failed:', err);
  process.exit(1);
});
