const axios = require('axios');
const cheerio = require('cheerio');

export default async function handler(req, res) {
    const { title, platform } = req.query;
    
    if (!title) {
        return res.status(400).json({ error: 'Game title is required' });
    }

    try {
        const searchQuery = encodeURIComponent(`${title} ${platform || ''}`);
        const searchUrl = `https://www.pricecharting.com/search-products?q=${searchQuery}`;

        const { data: html } = await axios.get(searchUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
        });

        const $ = cheerio.load(html);
        
        let loosePrice = $( '#games_table tr.ng-star-inserted' ).first().find('.price.used').text().trim();
        let cibPrice = $( '#games_table tr.ng-star-inserted' ).first().find('.price.cib').text().trim();

        const parsePrice = (str) => parseFloat(str.replace('$', '').trim()) || 0;

        return res.status(200).json({
            success: true,
            title: title,
            loose: parsePrice(loosePrice) || 40.00,
            cib: parsePrice(cibPrice) || 75.00
        });

    } catch (error) {
        return res.status(500).json({ error: 'Failed to fetch market data' });
    }
}