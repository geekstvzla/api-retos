const axios = require('axios');

// Cache de resolución de enlaces cortos de Google Maps (24 horas)
const resolvedMapCache = new Map();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const ALLOWED_GOOGLE_HOSTS = [
    'google.com',
    'www.google.com',
    'maps.google.com',
    'maps.app.goo.gl',
    'goo.gl'
];

function isAllowedGoogleMapsHost(hostname) {
    const h = String(hostname || '').toLowerCase();
    if (ALLOWED_GOOGLE_HOSTS.includes(h)) return true;
    // Dominios regionales de Google (ej. www.google.co.ve, www.google.es, maps.google.co.ve)
    return /^(www\.|maps\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(h);
}

function isShortGoogleMapsUrl(urlObj) {
    const h = urlObj.hostname.toLowerCase();
    return h === 'maps.app.goo.gl' || (h === 'goo.gl' && urlObj.pathname.toLowerCase().startsWith('/maps'));
}

function extractCoordinatesFromUrl(urlStr) {
    // 1. Pin exacto en datos de Google Maps: !3dLAT!4dLNG
    const pinMatch = urlStr.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (pinMatch) {
        return { lat: pinMatch[1], lng: pinMatch[2] };
    }
    // 2. Parámetro q=lat,lng o ll=lat,lng
    const qCoordMatch = urlStr.match(/[?&](?:q|ll|destination)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
    if (qCoordMatch) {
        return { lat: qCoordMatch[1], lng: qCoordMatch[2] };
    }
    // 3. Centro del mapa: @lat,lng,zoom
    const atMatch = urlStr.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
        return { lat: atMatch[1], lng: atMatch[2] };
    }
    return null;
}

function extractPlaceQueryFromUrl(urlObj) {
    const q = urlObj.searchParams.get('q') || urlObj.searchParams.get('query');
    if (q && q.trim()) return q.trim();

    const placeMatch = urlObj.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (placeMatch && placeMatch[1]) {
        try {
            return decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
        } catch (_) {
            return placeMatch[1].replace(/\+/g, ' ').trim();
        }
    }
    return null;
}

async function resolveGoogleMapsUrl(rawValue, fallbackPlaceName = '') {
    if (!rawValue || typeof rawValue !== 'string') return null;
    let trimmed = rawValue.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'undefined') {
        return null;
    }

    const cacheKey = `${trimmed}||${fallbackPlaceName || ''}`;
    const cached = resolvedMapCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
    }

    // 1. Si pegaron un <iframe> completo de Google Maps, extraer su src
    if (trimmed.toLowerCase().includes('<iframe')) {
        const srcMatch = trimmed.match(/src\s*=\s*["']([^"']+)["']/i);
        if (!srcMatch || !srcMatch[1]) return null;
        trimmed = srcMatch[1].trim();
    }

    // 2. Si son coordenadas directas: "10.1686431, -68.2572798"
    const directCoord = trimmed.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (directCoord) {
        const lat = parseFloat(directCoord[1]);
        const lng = parseFloat(directCoord[2]);
        if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            const val = {
                embedUrl: `https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`,
                externalUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
            };
            resolvedMapCache.set(cacheKey, { value: val, expiresAt: Date.now() + CACHE_TTL_MS });
            return val;
        }
        return null;
    }

    // 3. Validar que sea una URL válida de Google Maps
    let parsedUrl;
    try {
        parsedUrl = new URL(trimmed);
    } catch (_) {
        return null;
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) return null;
    if (!isAllowedGoogleMapsHost(parsedUrl.hostname)) return null;

    // Si es google.com (sin subdominio maps.), exigir ruta /maps
    if (!parsedUrl.hostname.toLowerCase().startsWith('maps.') && parsedUrl.hostname.toLowerCase() !== 'goo.gl') {
        if (!parsedUrl.pathname.toLowerCase().startsWith('/maps')) {
            return null;
        }
    }

    // 4. Si ya es una URL oficial de Google Maps Embed (/maps/embed o output=embed)
    if (
        parsedUrl.pathname.toLowerCase().startsWith('/maps/embed') ||
        parsedUrl.searchParams.get('output') === 'embed'
    ) {
        const coords = extractCoordinatesFromUrl(trimmed);
        const externalUrl = coords
            ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`
            : (fallbackPlaceName
                ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackPlaceName)}`
                : 'https://maps.google.com');
        const val = {
            embedUrl: trimmed,
            externalUrl
        };
        resolvedMapCache.set(cacheKey, { value: val, expiresAt: Date.now() + CACHE_TTL_MS });
        return val;
    }

    // 5. Si es enlace corto (maps.app.goo.gl / goo.gl/maps), seguir redirección para extraer coordenadas exactas
    let finalUrlStr = trimmed;
    let finalUrlObj = parsedUrl;

    if (isShortGoogleMapsUrl(parsedUrl)) {
        try {
            const resp = await axios.get(trimmed, {
                maxRedirects: 5,
                timeout: 5000,
                headers: { 'User-Agent': 'Mozilla/5.0' }
            });
            const redirected = resp?.request?.res?.responseUrl;
            if (redirected) {
                const redObj = new URL(redirected);
                if (isAllowedGoogleMapsHost(redObj.hostname)) {
                    finalUrlStr = redirected;
                    finalUrlObj = redObj;
                }
            }
        } catch (err) {
            console.warn('[GOOGLE MAPS] No se pudo expandir enlace corto:', err.message);
        }
    }

    const coords = extractCoordinatesFromUrl(finalUrlStr);
    if (coords) {
        const val = {
            embedUrl: `https://maps.google.com/maps?q=${coords.lat},${coords.lng}&z=16&output=embed`,
            externalUrl: trimmed
        };
        resolvedMapCache.set(cacheKey, { value: val, expiresAt: Date.now() + CACHE_TTL_MS });
        return val;
    }

    const placeQuery = extractPlaceQueryFromUrl(finalUrlObj) || (fallbackPlaceName ? String(fallbackPlaceName).trim() : '');
    if (placeQuery) {
        const val = {
            embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(placeQuery)}&z=15&output=embed`,
            externalUrl: trimmed
        };
        resolvedMapCache.set(cacheKey, { value: val, expiresAt: Date.now() + CACHE_TTL_MS });
        return val;
    }

    return null;
}

module.exports = {
    resolveGoogleMapsUrl
};
