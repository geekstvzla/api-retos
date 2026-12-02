const axios = require('axios');

const MAILTRAP_API_BASE = 'https://mailtrap.io/api';
const API_TIMEOUT_MS = 5000;

function getMailtrapConfig() {
    const accountId = process.env.MAILTRAP_ACCOUNT_ID ? String(process.env.MAILTRAP_ACCOUNT_ID).trim() : '';
    const rawToken = process.env.MAILTRAP_API_TOKEN || process.env.MAIL_TOKEN || '';
    const apiToken = String(rawToken).trim();
    return {
        configured: Boolean(accountId && apiToken),
        accountId,
        apiToken
    };
}

function classifySuppressionRecord(record) {
    if (!record || typeof record !== 'object') return 'UNKNOWN';

    const type = String(record.type || '').toLowerCase().trim();
    const category = String(record.message_bounce_category || '').toLowerCase().trim();
    const espResponse = String(record.message_esp_response || '').toLowerCase().trim();
    const reason = String(record.reason || '').toLowerCase().trim();
    const combined = `${category} | ${espResponse} | ${reason}`;

    if (type.includes('spam') || type.includes('unsubscrib') || type.includes('manual')) {
        return 'OTHER_SUPPRESSION';
    }

    const isMailboxFull =
        category.includes('over quota') ||
        category.includes('mailbox full') ||
        category.includes('quota') ||
        combined.includes('5.2.2') ||
        combined.includes('4.2.2') ||
        combined.includes('552') ||
        combined.includes('over quota') ||
        combined.includes('mailbox full') ||
        combined.includes('out of storage') ||
        combined.includes('insufficient storage') ||
        combined.includes('storage space') ||
        combined.includes('quota exceeded');

    if (isMailboxFull) {
        return 'MAILBOX_FULL';
    }

    const isNotFound =
        category.includes('bad recipient') ||
        category.includes('bad domain') ||
        category.includes('invalid') ||
        combined.includes('5.1.1') ||
        combined.includes('5.1.2') ||
        combined.includes('550') ||
        combined.includes('551') ||
        combined.includes('553') ||
        combined.includes('does not exist') ||
        combined.includes('user unknown') ||
        combined.includes('no such user') ||
        combined.includes('not found');

    if (isNotFound) {
        return 'EMAIL_NOT_FOUND';
    }

    return 'UNKNOWN';
}

async function findMailtrapSuppressions(email) {
    const cfg = getMailtrapConfig();
    if (!cfg.configured || !email) return [];

    const normalized = String(email).trim().toLowerCase();
    try {
        const res = await axios.get(
            `${MAILTRAP_API_BASE}/accounts/${cfg.accountId}/suppressions`,
            {
                params: { email: normalized },
                headers: {
                    'Api-Token': cfg.apiToken,
                    'Accept': 'application/json'
                },
                timeout: API_TIMEOUT_MS
            }
        );

        const list = Array.isArray(res.data) ? res.data : [];
        return list.filter(
            (item) => item && item.email && String(item.email).trim().toLowerCase() === normalized
        );
    } catch (err) {
        console.error(
            '[MAILTRAP SUPPRESSIONS] Error consultando suppressions:',
            err.response ? `${err.response.status} ${JSON.stringify(err.response.data)}` : err.message
        );
        return [];
    }
}

async function deleteMailtrapSuppression(suppressionId) {
    const cfg = getMailtrapConfig();
    if (!cfg.configured || !suppressionId) return false;

    try {
        const res = await axios.delete(
            `${MAILTRAP_API_BASE}/accounts/${cfg.accountId}/suppressions/${encodeURIComponent(suppressionId)}`,
            {
                headers: {
                    'Api-Token': cfg.apiToken,
                    'Accept': 'application/json'
                },
                timeout: API_TIMEOUT_MS
            }
        );
        return res.status >= 200 && res.status < 300;
    } catch (err) {
        console.error(
            `[MAILTRAP SUPPRESSIONS] Error eliminando suppression ${suppressionId}:`,
            err.response ? `${err.response.status} ${JSON.stringify(err.response.data)}` : err.message
        );
        return false;
    }
}

/**
 * Resuelve el motivo real cuando Mailtrap rechaza un correo por estar en Suppressions.
 * 1) Revisa el historial local (excluyendo rechazos previos por "suppression").
 * 2) Si no hay certeza en BD, consulta directamente la API de Suppressions de Mailtrap.
 */
async function resolveSuppressionCause(email, dbPromise) {
    if (!email) return { cause: 'EMAIL_NOT_FOUND', details: null };

    // 1. Revisar API de Suppressions de Mailtrap (fuente oficial con message_bounce_category y message_esp_response)
    const records = await findMailtrapSuppressions(email);
    if (records.length > 0) {
        for (const rec of records) {
            const classified = classifySuppressionRecord(rec);
            const detailStr = [rec.message_bounce_category, rec.message_esp_response].filter(Boolean).join(' | ');
            if (classified === 'MAILBOX_FULL') {
                return { cause: 'MAILBOX_FULL', details: detailStr || 'Over quota', record: rec };
            }
            if (classified === 'EMAIL_NOT_FOUND') {
                return { cause: 'EMAIL_NOT_FOUND', details: detailStr || 'Bad recipient', record: rec };
            }
        }
    }

    // 2. Fallback: revisar historial previo en user_access_code_deliveries (excluyendo rechazos de suppression)
    if (dbPromise) {
        try {
            const [prevRows] = await dbPromise.query(
                `SELECT delivery_status, error_details
                 FROM user_access_code_deliveries
                 WHERE LOWER(TRIM(email)) = LOWER(TRIM(?))
                   AND delivery_status IN ('MAILBOX_FULL', 'EMAIL_NOT_FOUND')
                   AND (error_details IS NULL OR LOWER(error_details) NOT LIKE '%suppression%')
                 ORDER BY id DESC LIMIT 1`,
                [email]
            );
            if (prevRows && prevRows.length > 0) {
                return {
                    cause: prevRows[0].delivery_status,
                    details: prevRows[0].error_details || null
                };
            }
        } catch (err) {
            console.error('[MAILTRAP SUPPRESSIONS] Error consultando historial local:', err.message);
        }
    }

    return { cause: 'EMAIL_NOT_FOUND', details: null };
}

/**
 * Antes de reenviar un correo, si la dirección está en la lista de Suppressions de Mailtrap
 * EXCLUSIVAMENTE por buzón lleno (Over quota / MAILBOX_FULL), la elimina automáticamente
 * de Suppressions para permitir el reenvío una vez el usuario libere espacio.
 * Nunca reactiva correos inexistentes (Bad recipient), spam complaints ni unsubscriptions.
 */
async function reactivateIfMailboxFull(email, dbPromise) {
    const cfg = getMailtrapConfig();
    if (!cfg.configured || !email) {
        return { found: false, reactivated: false, cause: null };
    }

    const records = await findMailtrapSuppressions(email);
    if (records.length === 0) {
        return { found: false, reactivated: false, cause: null };
    }

    // Verificar también si el último registro real en BD local fue MAILBOX_FULL
    let localWasMailboxFull = false;
    if (dbPromise) {
        try {
            const [prevRows] = await dbPromise.query(
                `SELECT delivery_status
                 FROM user_access_code_deliveries
                 WHERE LOWER(TRIM(email)) = LOWER(TRIM(?))
                   AND delivery_status IN ('MAILBOX_FULL', 'EMAIL_NOT_FOUND', 'DELIVERED')
                 ORDER BY id DESC LIMIT 1`,
                [email]
            );
            localWasMailboxFull = Boolean(prevRows && prevRows.length > 0 && prevRows[0].delivery_status === 'MAILBOX_FULL');
        } catch (err) {
            console.error('[MAILTRAP SUPPRESSIONS] Error revisando BD local antes de reactivar:', err.message);
        }
    }

    let anyReactivated = false;
    let detectedCause = null;

    for (const rec of records) {
        const classified = classifySuppressionRecord(rec);
        detectedCause = detectedCause || classified;

        const shouldReactivate =
            classified === 'MAILBOX_FULL' ||
            (classified === 'UNKNOWN' && localWasMailboxFull);

        if (shouldReactivate && rec.id) {
            const deleted = await deleteMailtrapSuppression(rec.id);
            if (deleted) {
                anyReactivated = true;
                console.log(
                    `[MAILTRAP SUPPRESSIONS] Reactivado automáticamente ${email} (id=${rec.id}, category=${rec.message_bounce_category || 'N/A'}) por MAILBOX_FULL.`
                );
            }
        }
    }

    return {
        found: true,
        reactivated: anyReactivated,
        cause: detectedCause
    };
}

module.exports = {
    classifySuppressionRecord,
    deleteMailtrapSuppression,
    findMailtrapSuppressions,
    reactivateIfMailboxFull,
    resolveSuppressionCause
};
