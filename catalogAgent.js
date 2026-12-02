const fs = require('fs');
const path = require('path');

const RULES_PATH = path.join(__dirname, 'data', 'curator-rules.json');

const CATEGORY_RULES = [
  {
    category: 'Phones & Mobile',
    section: 'Tech & Drops',
    keywords: ['phone', 'iphone', 'samsung', 'redmi', 'xiaomi', 'pixel', 'mobile', 'smartphone', 'android', '5g']
  },
  {
    category: 'Audio & Tech',
    section: 'Tech & Drops',
    keywords: ['earbud', 'tws', 'anc', 'headset', 'headphone', 'bluetooth', 'speaker', 'charger', 'cable', 'powerbank', 'smartwatch', 'watch', 'lenovo', 'jbl', 'sony', 'airpods']
  },
  {
    category: 'Perfume & Fragrance',
    section: 'Lifestyle & Beauty',
    keywords: ['perfume', 'fragrance', 'oud', 'attar', 'body mist', 'cologne', 'eaudeparfum', 'edp', 'edt', 'scent']
  },
  {
    category: 'Fashion & Apparel',
    section: 'Style & Wear',
    keywords: ['shirt', 't-shirt', 'tshirt', 'hoodie', 'trouser', 'pant', 'dress', 'shoe', 'sneaker', 'cap', 'jersey', 'activewear', 'knit']
  }
];

function loadRules() {
  try {
    if (fs.existsSync(RULES_PATH)) {
      return JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
    }
  } catch (_) {}
  return {};
}

function normalizeText(item) {
  return [
    item.title || item.name || '',
    item.brand || '',
    item.category || '',
    item.description || '',
    Array.isArray(item.tags) ? item.tags.join(' ') : (item.tags || '')
  ]
    .join(' ')
    .toLowerCase();
}

function detectCategory(item, rules) {
  if (item.category && String(item.category).trim() && String(item.category).toLowerCase() !== 'general') {
    return String(item.category).trim();
  }
  const text = normalizeText(item);

  if (rules && typeof rules.keywordMap === 'object') {
    for (const [cat, words] of Object.entries(rules.keywordMap)) {
      if (Array.isArray(words) && words.some((w) => text.includes(String(w).toLowerCase()))) {
        return cat;
      }
    }
  }

  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => text.includes(kw))) {
      return rule.category;
    }
  }
  return 'General Picks';
}

function curateItem(rawItem, index = 0, rules = {}) {
  const item = { ...rawItem };
  const title = String(item.title || item.name || `Vortex Item ${index + 1}`)
    .replace(/\s+/g, ' ')
    .trim();

  const category = detectCategory(item, rules);
  const priceNum = Number(String(item.price ?? '').replace(/[^0-9.]/g, '')) || 0;
  const sellerName = String(item.sellerName || item.seller_name || item.seller || 'Vortex Seller').trim();
  const isNew = Boolean(item.isNew || item.is_new || !item.id);

  const tags = Array.from(
    new Set([
      ...(Array.isArray(item.tags) ? item.tags : String(item.tags || '').split(',')),
      category.toLowerCase(),
      priceNum > 0 && priceNum <= 2500 ? 'budget-pick' : '',
      priceNum > 15000 ? 'premium' : '',
      isNew ? 'new-arrival' : ''
    ]
      .map((t) => String(t).trim())
      .filter(Boolean))
  );

  return {
    ...item,
    title,
    category,
    price: priceNum > 0 ? priceNum : item.price,
    sellerName,
    tags,
    curatedAt: new Date().toISOString(),
    sortPriority:
      (isNew ? 100 : 0) +
      (item.featured ? 50 : 0) -
      index
  };
}

function runCatalogAgent(items = []) {
  const rules = loadRules();
  const seenKeys = new Set();
  const cleaned = [];

  for (let i = 0; i < items.length; i++) {
    const curated = curateItem(items[i], i, rules);
    const dedupeKey = `${curated.title.toLowerCase()}|${String(curated.sellerName).toLowerCase()}|${curated.price}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    cleaned.push(curated);
  }

  cleaned.sort((a, b) => (b.sortPriority || 0) - (a.sortPriority || 0));
  return cleaned;
}

function startContinuousCurator({ getItems, setItems, onCurated, intervalMs = 30000 }) {
  const tick = async () => {
    try {
      const current = await getItems();
      if (!Array.isArray(current)) return;
      const curated = runCatalogAgent(current);
      if (typeof setItems === 'function') {
        await setItems(curated);
      }
      if (typeof onCurated === 'function') {
        await onCurated(curated);
      }
    } catch (err) {
      console.error('[CatalogAgent] tick error:', err.message || err);
    }
  };

  const timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return { tick, stop: () => clearInterval(timer) };
}

module.exports = { runCatalogAgent, curateItem, detectCategory, startContinuousCurator };
