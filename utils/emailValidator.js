const dns = require('dns').promises;

const COMMON_DOMAIN_TYPOS = {
    'gamil.com': 'gmail.com',
    'gmial.com': 'gmail.com',
    'gmai.com': 'gmail.com',
    'gmal.com': 'gmail.com',
    'gmaill.com': 'gmail.com',
    'gmail.con': 'gmail.com',
    'gmail.cm': 'gmail.com',
    'gmail.co': 'gmail.com',
    'gmail.om': 'gmail.com',
    'gmail.com.ve': 'gmail.com',
    'gnail.com': 'gmail.com',
    'hotmial.com': 'hotmail.com',
    'hotmal.com': 'hotmail.com',
    'hotmai.com': 'hotmail.com',
    'hotmail.con': 'hotmail.com',
    'hotmail.cm': 'hotmail.com',
    'hotmaill.com': 'hotmail.com',
    'outlok.com': 'outlook.com',
    'outllok.com': 'outlook.com',
    'outlook.con': 'outlook.com',
    'outlook.cm': 'outlook.com',
    'yaho.com': 'yahoo.com',
    'yahooo.com': 'yahoo.com',
    'yahoo.con': 'yahoo.com',
    'iclod.com': 'icloud.com',
    'icoud.com': 'icloud.com',
    'icloud.con': 'icloud.com',
    'live.con': 'live.com'
};

// Cache de resultados DNS MX por dominio (TTL 10 min)
const mxCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;
const DNS_TIMEOUT_MS = 3000;

function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            const err = new Error('DNS lookup timeout');
            err.code = 'ETIMEOUT';
            reject(err);
        }, ms);

        promise
            .then((val) => {
                clearTimeout(timer);
                resolve(val);
            })
            .catch((err) => {
                clearTimeout(timer);
                reject(err);
            });
    });
}

async function checkDomainCanReceiveMail(domain) {
    const now = Date.now();
    const cached = mxCache.get(domain);
    if (cached && cached.expiresAt > now) {
        return cached.result;
    }

    try {
        const mxRecords = await withTimeout(dns.resolveMx(domain), DNS_TIMEOUT_MS);
        const hasValidMx = Array.isArray(mxRecords) && mxRecords.some(r => r && r.exchange && r.exchange !== '.');
        if (hasValidMx) {
            const res = { valid: true, source: 'MX' };
            mxCache.set(domain, { result: res, expiresAt: now + CACHE_TTL_MS });
            return res;
        }
        // Null MX (RFC 7505: exchange === '.') indica explícitamente que el dominio no acepta correo
        const hasNullMx = Array.isArray(mxRecords) && mxRecords.some(r => r && r.exchange === '.');
        if (hasNullMx) {
            const res = { valid: false, reason: 'NULL_MX' };
            mxCache.set(domain, { result: res, expiresAt: now + CACHE_TTL_MS });
            return res;
        }
    } catch (err) {
        const definitiveCodes = ['ENOTFOUND', 'ENODATA', 'ENOTIMP', 'EBADNAME'];
        if (!definitiveCodes.includes(err.code)) {
            // Error transitorio de red/DNS (ETIMEOUT, ESERVFAIL, EAI_AGAIN, etc.) -> fail-open
            return { valid: true, source: 'DNS_FAIL_OPEN', dnsError: err.code };
        }
        if (err.code === 'ENOTFOUND' || err.code === 'EBADNAME') {
            const res = { valid: false, reason: err.code };
            mxCache.set(domain, { result: res, expiresAt: now + CACHE_TTL_MS });
            return res;
        }
    }

    // Fallback RFC 5321: si no hay registro MX pero existe registro A, el dominio puede recibir correo
    try {
        const aRecords = await withTimeout(dns.resolve4(domain), DNS_TIMEOUT_MS);
        if (Array.isArray(aRecords) && aRecords.length > 0) {
            const res = { valid: true, source: 'A' };
            mxCache.set(domain, { result: res, expiresAt: now + CACHE_TTL_MS });
            return res;
        }
    } catch (err) {
        const definitiveCodes = ['ENOTFOUND', 'ENODATA', 'ENOTIMP', 'EBADNAME'];
        if (!definitiveCodes.includes(err.code)) {
            return { valid: true, source: 'DNS_FAIL_OPEN', dnsError: err.code };
        }
    }

    const res = { valid: false, reason: 'NO_MX_OR_A' };
    mxCache.set(domain, { result: res, expiresAt: now + CACHE_TTL_MS });
    return res;
}

/**
 * Valida formato, errores tipográficos frecuentes en dominios y existencia de registros DNS MX/A.
 * Funciona con cualquier dominio personalizado (ej. contacto@sumandokilometros.com.ve).
 */
async function validateEmailDomain(rawEmail) {
    const email = String(rawEmail || '').trim();
    const basicRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    if (!email || !basicRegex.test(email)) {
        return {
            valid: false,
            reason: 'INVALID_FORMAT',
            message: 'El formato del correo electrónico no es válido. Por favor revísalo e intenta nuevamente.'
        };
    }

    const atIndex = email.lastIndexOf('@');
    const localPart = email.slice(0, atIndex);
    const domain = email.slice(atIndex + 1).toLowerCase();

    if (COMMON_DOMAIN_TYPOS[domain]) {
        const suggested = `${localPart}@${COMMON_DOMAIN_TYPOS[domain]}`;
        return {
            valid: false,
            reason: 'DOMAIN_TYPO',
            suggestedEmail: suggested,
            message: `El dominio "${domain}" parece estar mal escrito. ¿Quisiste escribir ${suggested}?`
        };
    }

    const dnsResult = await checkDomainCanReceiveMail(domain);
    if (!dnsResult.valid) {
        return {
            valid: false,
            reason: dnsResult.reason || 'DOMAIN_NOT_FOUND',
            message: `El dominio "${domain}" no existe o no puede recibir correos electrónicos. Por favor verifica tu dirección.`
        };
    }

    return { valid: true, source: dnsResult.source };
}

module.exports = {
    validateEmailDomain
};
