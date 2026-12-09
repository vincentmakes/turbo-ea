// Generates the offline gazetteer the dashboard map chart places cards with
// (`backend/app/services/geo_gazetteer.py`, `GET /dashboards/places`).
//
// ⚠ THIS SCRIPT WRITES OUTSIDE `frontend/`. Its output lands in
//   `backend/app/services/data/gazetteer.tsv.gz`, because the backend is
//   what turns a card's free-text location ("Munich, Germany") into a point.
//
// Why a bundled list and not a geocoding service: a self-hosted install may
// have no internet at all, and sending every organization's location to a
// third party is not something an EA tool should do quietly. A city list of
// every place with 15 000 inhabitants or more answers what an Organization's
// location field holds in practice — a city and a country — with no network.
//
// TWO sources — see THIRD-PARTY-NOTICES.md:
//
//   cities, countries   GeoNames (CC BY 4.0), as packaged by the
//                       `geonamescache` PyPI wheel (cities15000.json,
//                       countries.json). Pass the wheel's `geonamescache/data`
//                       directory as the first argument:
//                         pip download geonamescache==3.0.2 --no-deps -d /tmp/gnc
//                         unzip -q /tmp/gnc/*.whl -d /tmp/gnc/x
//                         node scripts/gen-gazetteer.mjs /tmp/gnc/x/geonamescache/data
//   country label point Natural Earth (public domain) via `world-atlas`
//                       countries-50m — the centroid of a country's largest
//                       polygon, so "Germany" alone lands mid-Germany, not on
//                       its capital. A country too small for the 50m set
//                       falls back to its capital, then its largest city.
//
// Country names come from GeoNames plus `Intl.DisplayNames` in the ten UI
// locales (so "Deutschland", "Allemagne", "德国" all resolve), plus a short
// list of everyday aliases ("USA", "UK", "Holland").
//
// Output: one gzipped UTF-8 TSV, two record kinds, names joined by "|":
//   C  iso2  iso3  lat  lng  names
//   P  geonameid  name  iso2  lat  lng  population  alternate-names
// Names are written as found; the backend normalises them on load, so the
// matching rule lives in one place (Python) and carries a mutation score.
//
// Run with:  npm run gen:gazetteer -- <geonamescache data dir>
// There is intentionally no pre-commit hook — regenerate and commit the output
// deliberately, the same contract as gen-brand-icons.

import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";
import { feature } from "topojson-client";
import topology from "world-atlas/countries-50m.json" with { type: "json" };

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");
const outPath = resolve(repoRoot, "backend/app/services/data/gazetteer.tsv.gz");

const dataDir = process.argv[2];
if (!dataDir) {
  console.error("usage: node scripts/gen-gazetteer.mjs <geonamescache data dir>");
  process.exit(1);
}

const cities = Object.values(JSON.parse(readFileSync(join(dataDir, "cities15000.json"), "utf8")));
const countries = Object.values(JSON.parse(readFileSync(join(dataDir, "countries.json"), "utf8")));

const LOCALES = ["en", "de", "fr", "es", "it", "pt", "zh", "ru", "da", "ar"];

// Everyday names GeoNames and CLDR do not give. Keyed by ISO 3166-1 alpha-2.
const ALIASES = {
  US: ["USA", "U.S.A.", "US", "U.S.", "United States of America", "America"],
  GB: ["UK", "U.K.", "Great Britain", "Britain", "England", "Scotland", "Wales", "Northern Ireland"],
  AE: ["UAE", "U.A.E.", "Emirates"],
  NL: ["Holland", "The Netherlands"],
  KR: ["Korea", "Republic of Korea"],
  KP: ["DPRK"],
  RU: ["Russian Federation"],
  CZ: ["Czech Republic"],
  CI: ["Ivory Coast", "Cote d'Ivoire"],
  VN: ["Viet Nam"],
  TR: ["Türkiye", "Turkiye"],
  SZ: ["Swaziland"],
  MM: ["Burma"],
  MK: ["Macedonia"],
  CD: ["DR Congo", "DRC", "Congo-Kinshasa"],
  CG: ["Congo-Brazzaville"],
  CN: ["PRC", "Mainland China"],
  TW: ["Republic of China"],
  BA: ["Bosnia"],
  VA: ["Vatican"],
  PS: ["Palestine"],
  LA: ["Laos"],
  SY: ["Syria"],
  IR: ["Iran"],
  BO: ["Bolivia"],
  VE: ["Venezuela"],
  TZ: ["Tanzania"],
  MD: ["Moldova"],
};

const displayNames = LOCALES.map((l) => new Intl.DisplayNames([l], { type: "region" }));

function countryNames(c) {
  const names = new Set([c.name, c.iso, c.iso3]);
  for (const dn of displayNames) {
    const n = dn.of(c.iso);
    if (n && n !== c.iso) names.add(n);
  }
  for (const a of ALIASES[c.iso] ?? []) names.add(a);
  return [...names];
}

// A ring that crosses the antimeridian (Russia's Chukotka, Fiji) jumps from
// +180 to -180; shift its western half by 360 so the ring is continuous and
// its centroid lands on land, then wrap the result back into -180..180.
function unwrapRing(ring) {
  const lngs = ring.map(([x]) => x);
  if (Math.max(...lngs) - Math.min(...lngs) <= 180) return ring;
  return ring.map(([x, y]) => [x < 0 ? x + 360 : x, y]);
}

const wrapLng = (x) => (x > 180 ? x - 360 : x < -180 ? x + 360 : x);

// Planar centroid of a ring (lon/lat), with its signed area.
function ringCentroid(ring) {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j];
    const [x1, y1] = ring[i];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  a /= 2;
  if (a === 0) return null;
  return { area: Math.abs(a), x: cx / (6 * a), y: cy / (6 * a) };
}

const geo = feature(topology, topology.objects.countries);
const labelByNumeric = new Map();
const bestRingById = new Map();
for (const f of geo.features) {
  if (f.id == null || !f.geometry) continue;
  const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  // Several features can share a numeric id (a country and its outlying
  // territories): the largest ring across all of them wins, never the last.
  let best = bestRingById.get(Number(f.id)) ?? null;
  for (const poly of polygons) {
    const c = ringCentroid(unwrapRing(poly[0]));
    if (c && (!best || c.area > best.area)) best = c;
  }
  if (best) bestRingById.set(Number(f.id), best);
}
for (const [id, best] of bestRingById) labelByNumeric.set(id, [best.y, wrapLng(best.x)]);

const citiesByCountry = new Map();
for (const c of cities) {
  if (!citiesByCountry.has(c.countrycode)) citiesByCountry.set(c.countrycode, []);
  citiesByCountry.get(c.countrycode).push(c);
}

function fallbackPoint(country) {
  const own = citiesByCountry.get(country.iso) ?? [];
  const capital = own.find((c) => c.name === country.capital);
  const pick = capital ?? own.sort((a, b) => b.population - a.population)[0];
  return pick ? [pick.latitude, pick.longitude] : null;
}

const round = (n) => Math.round(n * 1e4) / 1e4;
const clean = (s) => s.replace(/[\t\n\r|]/g, " ").trim();

// Alternate names are what lets "München" or "慕尼黑" find Munich, and they
// are most of the file: every city with an alternate list made 2.8 MB
// gzipped. Kept only where they pay: cities of 100 000 or more (a smaller
// town is found by its own name), and only names written in the scripts of
// the UI locales (Latin, Cyrillic, Arabic, Chinese — plus kana and Hangul,
// which cost little). That lands at about 1.3 MB.
const ALTERNATES_FROM_POPULATION = 100_000;
const LOCALE_SCRIPT =
  /^(?:\p{Script=Latin}|\p{Script=Cyrillic}|\p{Script=Arabic}|\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul})$/u;

// An alternate name that is a code (IATA "MUC", postal "DE-BY"), a URL or in
// another script is not something a person types here, and could only
// mismatch.
function usefulAlternate(name) {
  if (!name || name.length > 40) return false;
  if ([...name].some((ch) => /\p{L}/u.test(ch) && !LOCALE_SCRIPT.test(ch))) return false;
  if (/[0-9]/.test(name)) return false;
  if (/^[A-Z]{2,4}$/.test(name)) return false;
  if (name.includes("http") || name.includes("/")) return false;
  return true;
}

const lines = [];
let placedCountries = 0;
for (const c of [...countries].sort((a, b) => a.iso.localeCompare(b.iso))) {
  const point = labelByNumeric.get(Number(c.isonumeric)) ?? fallbackPoint(c);
  if (!point) continue;
  placedCountries += 1;
  lines.push(
    ["C", c.iso, c.iso3, round(point[0]), round(point[1]), countryNames(c).map(clean).join("|")].join("\t"),
  );
}

for (const c of [...cities].sort((a, b) => a.geonameid - b.geonameid)) {
  const own = new Set([c.name]);
  const alternates = [];
  const pool = c.population >= ALTERNATES_FROM_POPULATION ? (c.alternatenames ?? []) : [];
  for (const n of pool) {
    if (!usefulAlternate(n) || own.has(n)) continue;
    own.add(n);
    alternates.push(clean(n));
  }
  lines.push(
    [
      "P",
      c.geonameid,
      clean(c.name),
      c.countrycode,
      round(c.latitude),
      round(c.longitude),
      c.population,
      alternates.join("|"),
    ].join("\t"),
  );
}

const body = Buffer.from(lines.join("\n") + "\n", "utf8");
// mtime 0 in the gzip header, so a regeneration from the same sources is
// byte-identical and shows no diff.
const gz = gzipSync(body, { level: 9 });
gz.writeUInt32LE(0, 4);
writeFileSync(outPath, gz);
console.log(
  `wrote ${outPath}: ${placedCountries} countries, ${cities.length} cities, ` +
    `${(body.length / 1e6).toFixed(1)} MB raw, ${(gz.length / 1e6).toFixed(2)} MB gzipped`,
);
