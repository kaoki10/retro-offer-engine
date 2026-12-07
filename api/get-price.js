const axios = require('axios');
const cheerio = require('cheerio');

function parseUsd(text) {
  if (!text) return null;
  const cleaned = text.replace(/[^0-9.]/g, '');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) && val > 0 ? val : null;
}

export default async function handler(req, res) {
  const { title, platform } = req.query;

  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Game title is required' });
  }

  try {
    const query = encodeURIComponent(`${title.trim()} ${platform || ''}`.trim());
    const searchUrl = `https://www.pricecharting.com/search-products?q=${query}`;

    const response = await axios.get(searchUrl, {
      timeout: 8000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    const $ = cheerio.load(response.data);

    // Case A: Direct product page (PriceCharting sometimes redirects single matches)
    const directLoose = parseUsd($('#used_price .price').first().text());
    const directCib = parseUsd($('#complete_price .price').first().text());
    const directSealed = parseUsd($('#new_price .price').first().text());

    if (directLoose || directCib || directSealed) {
      return res.status(200).json({
        success: true,
        matched: true,
        source: 'pricecharting-product',
        title: $('h1#product_name').text().trim() || title.trim(),
        loose: directLoose,
        cib: directCib,
        sealed: directSealed,
      });
    }

    // Case B: Search results table
    const firstRow = $('#games_table tbody tr').first();
    if (firstRow.length > 0) {
      const matchedTitle = firstRow.find('td.title a').first().text().trim() || title.trim();
      const matchedConsole = firstRow.find('td.console').first().text().trim();
      const loose = parseUsd(firstRow.find('td.price.used, .price.used').first().text());
      const cib = parseUsd(firstRow.find('td.price.cib, .price.cib').first().text());
      const sealed = parseUsd(firstRow.find('td.price.new, .price.new').first().text());

      if (loose || cib || sealed) {
        return res.status(200).json({
          success: true,
          matched: true,
          source: 'pricecharting-search',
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
      title: title.trim(),
      loose: null,
      cib: null,
      sealed: null,
    });
  } catch (error) {
    return res.status(502).json({
      success: false,
      matched: false,
      error: 'Unable to reach market price source',
      details: error.message,
    });
  }
}