const Barangay = require('../models/Barangay');

const CITY = 'Surigao City';
const PROVINCE = 'Surigao del Norte';
const REQUEST_TIMEOUT_MS = 5000;
const PSGC_SOURCES = [
  'https://psgc.gitlab.io/api/cities-municipalities/166724000/barangays/',
  'https://psgc.cloud/api/v1/cities-municipalities/166724000/barangays',
];

// Official PSGC barangays of Surigao City (city code 166724000), used when both API
// sources are unreachable so registration never loses its dropdown.
const SURIGAO_CITY_BARANGAYS = [
  'Alang-alang',
  'Alegria',
  'Anomar',
  'Aurora',
  'Serna',
  'Balibayon',
  'Baybay',
  'Bilabid',
  'Bitaugan',
  'Bonifacio',
  'Buenavista',
  'Cabongbongan',
  'Cagniog',
  'Cagutsan',
  'Cantiasay',
  'Capalayan',
  'Catadman',
  'Danao',
  'Danawan',
  'Day-asan',
  'Ipil',
  'Libuac',
  'Lipata',
  'Lisondra',
  'Luna',
  'Mabini',
  'Mabua',
  'Manyagao',
  'Mapawa',
  'Mat-i',
  'Nabago',
  'Nonoc',
  'Poctoy',
  'Punta Bilar',
  'Quezon',
  'Rizal',
  'Sabang',
  'San Isidro',
  'San Jose',
  'San Juan',
  'San Pedro',
  'San Roque',
  'Sidlakan',
  'Silop',
  'Sugbay',
  'Sukailang',
  'Taft',
  'Talisay',
  'Togbongon',
  'Trinidad',
  'Orok',
  'Washington',
  'Zaragoza',
  'Canlanipa',
];

// PSGC returns the two poblacion barangays as "Taft (Pob.)" and "Washington (Pob.)".
// FAMS treats the plain name as canonical so existing references keep matching.
const normalizeName = (value) => String(value ?? '').replace(/\s*\(Pob\.\)\s*$/i, '').trim();

const fetchBarangayNames = async (url) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const payload = await response.json();
    if (!Array.isArray(payload)) {
      throw new Error('Unexpected response payload.');
    }

    return payload.map((item) => normalizeName(item?.name)).filter(Boolean);
  } finally {
    clearTimeout(timer);
  }
};

const uniqueNames = (names) => [...new Set(names.map(normalizeName).filter(Boolean))];

// Upserts every active Surigao City barangay. External failures fall back to the static
// list, so this never blocks registration; only a database error can throw.
const syncSurigaoBarangays = async () => {
  let names = null;

  for (const url of PSGC_SOURCES) {
    try {
      const fetched = uniqueNames(await fetchBarangayNames(url));
      if (fetched.length > 0) {
        names = fetched;
        break;
      }
    } catch (error) {
      console.warn(`Unable to load barangays from ${url}: ${error.message}`);
    }
  }

  const barangays = [...(names || SURIGAO_CITY_BARANGAYS)].sort((first, second) => first.localeCompare(second));

  if (barangays.length > 0) {
    await Barangay.bulkWrite(barangays.map((name) => ({
      updateOne: {
        filter: { name },
        update: { $set: { city: CITY, province: PROVINCE, status: 'active' } },
        upsert: true,
      },
    })));
  }

  return barangays.length;
};

module.exports = { SURIGAO_CITY_BARANGAYS, syncSurigaoBarangays };
