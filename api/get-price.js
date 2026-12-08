const axios = require('axios');
const cheerio = require('cheerio');

const PLATFORM_SLUGS = {
  'Atari 2600': 'atari-2600',
  Intellivision: 'intellivision',
  ColecoVision: 'colecovision',
  'Commodore 64': 'commodore-64',
  NES: 'nes',
  'Master System': 'sega-master-system',
  SNES: 'super-nintendo',
  Genesis: 'sega-genesis',
  'TurboGrafx-16': 'turbografx-16',
  'Neo Geo': 'neo-geo',
  N64: 'nintendo-64',
  PS1: 'playstation',
  Saturn: 'sega-saturn',
  Dreamcast: 'sega-dreamcast',
  PS2: 'playstation-2',
  GameCube: 'gamecube',
  Xbox: 'xbox',
  PS3: 'playstation-3',
  'Xbox 360': 'xbox-360',
  Wii: 'wii',
  'Game Boy': 'gameboy',
  'Game Boy Color': 'gameboy-color',
  'Game Boy Advance': 'gameboy-advance',
  'Game Gear': 'sega-game-gear',
  PSP: 'psp',
  'Nintendo DS': 'nintendo-ds',
  'Nintendo 3DS': 'nintendo-3ds',
  'PS Vita': 'playstation-vita',
  PS4: 'playstation-4',
  PS5: 'playstation-5',
  'Xbox One': 'xbox-one',
  'Xbox Series X': 'xbox-series-x',
  Switch: 'nintendo-switch',
  PC: 'pc-games',
};

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseUsd(text) {
  if (!text) return null;
  const cleaned = text.replace(/[^0-9.]/g, '');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) && val > 0 ? val : null;
}

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

module.exports = async function handler(req, res) {
  const { title, platform } = req.query;

  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Game title is required' });
  }

  const cleanTitle = title.trim();
  const consoleSlug = PLATFORM_SLUGS[platform];
  const titleSlug = slugify(cleanTitle);

  // 1. Try direct product URL first (e.g. /game/playstation/silent-hill)
  if (consoleSlug && titleSlug) {
    const directUrl = `https://www.pricecharting.com/game/${consoleSlug}/${titleSlug}`;
    try {
      const directRes = await axios.get(directUrl, { timeout: 6000, headers: HEADERS });
      const $ = cheerio.load(directRes.data);

      const loose = parseUsd($('#used_price .price').first().text());
      const cib = parseUsd($('#complete_price .price').first().text());
      const sealed = parseUsd($('#new_price .price').first().text());

      if (loose || cib || sealed) {
        return res.status(200).json({
          success: true,
          matched: true,
          source: 'pricecharting-direct',
          url: directUrl,
          title: $('h1#product_name').text().trim() || cleanTitle,
          console: platform,
          loose,
          cib,
          sealed,
        });
      }
    } catch (_) {
      // Fall through to search endpoint if direct slug 404s
    }
  }

  // 2. Fallback to search page
  const query = encodeURIComponent(`${cleanTitle} ${platform || ''}`.trim());
  const searchUrl = `https://www.pricecharting.com/search-products?q=${query}&type=prices`;

  try {
    const searchRes = await axios.get(searchUrl, { timeout: 7000, headers: HEADERS });
    const $ = cheerio.load(searchRes.data);

    const directLoose = parseUsd($('#used_price .price').first().text());
    const directCib = parseUsd($('#complete_price .price').first().text());
    const directSealed = parseUsd($('#new_price .price').first().text());

    if (directLoose || directCib || directSealed) {
      return res.status(200).json({
        success: true,
        matched: true,
        source: 'pricecharting-search-redirect',
        title: $('h1#product_name').text().trim() || cleanTitle,
        console: platform || '',
        loose: directLoose,
        cib: directCib,
        sealed: directSealed,
      });
    }

    const firstRow = $('#games_table tbody tr').first();
    if (firstRow.length > 0) {
      const matchedTitle = firstRow.find('td.title a').first().text().trim() || cleanTitle;
      const matchedConsole = firstRow.find('td.console').first().text().trim();
      const loose = parseUsd(firstRow.find('td.used_price, .price.used').first().text());
      const cib = parseUsd(firstRow.find('td.cib_price, .price.cib').first().text());
      const sealed = parseUsd(firstRow.find('td.new_price, .price.new').first().text());

      if (loose || cib || sealed) {
        return res.status(200).json({
          success: true,
          matched: true,
          source: 'pricecharting-search-table',
          title: matchedTitle,
          console: matchedConsole,
          loose,
          cib,
          sealed,
        });
      }
    }

    return res.status(200).json({
      success: true,
      matched: false,
      source: 'none',
      pageTitle: $('title').text().trim(),
      title: cleanTitle,
      loose: null,
      cib: null,
      sealed: null,
    });
  } catch (error) {
    return res.status(200).json({
      success: true,
      matched: false,
      source: 'blocked-or-unreachable',
      status: error.response?.status || null,
      title: cleanTitle,
      loose: null,
      cib: null,
      sealed: null,
    });
  }
};