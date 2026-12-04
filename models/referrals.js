require('dotenv').config();
const db = require('../config/database.js');

const geekSchema = () => process.env.DB_USER_GEEK_SCHEMA || 'geekst';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function getEditionReferralConfig(eventEditionId) {
    const cleanId = parseInt(eventEditionId, 10);
    if (isNaN(cleanId)) return null;

    try {
        const [rows] = await db.promise().query(
            `SELECT ee.event_edition_id, ee.event_id, ee.description AS edition, ee.event_type_id,
                    ee.referrals_enabled, ee.referral_reward_amount, ee.referral_max_discount,
                    e.title, e.slug,
                    COALESCE(c.symbol, '$') AS currency_symbol,
                    COALESCE(c.abbreviation, 'USD') AS currency_code
             FROM event_edition ee
             INNER JOIN events e ON e.event_id = ee.event_id
             LEFT JOIN event_edition_currencies eec ON eec.event_edition_id = ee.event_edition_id AND eec.\`default\` = 1
             LEFT JOIN currencies c ON c.currency_id = eec.currency_id
             WHERE ee.event_edition_id = ?
             LIMIT 1`,
            [cleanId]
        );
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return {
            eventEditionId: r.event_edition_id,
            eventId: r.event_id,
            title: r.title,
            slug: r.slug,
            edition: r.edition || '',
            eventTypeId: Number(r.event_type_id) || 1,
            enabled: Number(r.referrals_enabled) === 1,
            rewardAmount: round2(r.referral_reward_amount),
            maxDiscount: (r.referral_max_discount !== null && r.referral_max_discount !== undefined)
                ? round2(r.referral_max_discount)
                : null,
            currencySymbol: r.currency_symbol || '$',
            currencyCode: r.currency_code || 'USD'
        };
    } catch (err) {
        if (err && err.code === 'ER_BAD_FIELD_ERROR') {
            return {
                eventEditionId: cleanId,
                enabled: false,
                rewardAmount: 0,
                maxDiscount: null,
                currencySymbol: '$',
                currencyCode: 'USD'
            };
        }
        throw err;
    }
}

async function resolveUserIdentity(identifier) {
    if (!identifier) return null;
    const clean = String(identifier).trim();
    if (!clean || clean === 'null' || clean === 'undefined') return null;

    const schema = geekSchema();
    const isNumeric = /^\d+$/.test(clean);

    let rows = [];
    if (isNumeric) {
        const [r] = await db.promise().query(
            `SELECT u.user_id, u.username, u.first_name, u.last_name, u.document_id, u.email, usi.secure_id
             FROM \`${schema}\`.users u
             LEFT JOIN \`${schema}\`.user_secure_id usi ON usi.user_id = u.user_id
             WHERE u.user_id = ?
             LIMIT 1`,
            [parseInt(clean, 10)]
        );
        rows = r;
    } else {
        const [r] = await db.promise().query(
            `SELECT u.user_id, u.username, u.first_name, u.last_name, u.document_id, u.email, usi.secure_id
             FROM \`${schema}\`.users u
             LEFT JOIN \`${schema}\`.user_secure_id usi ON usi.user_id = u.user_id
             WHERE usi.secure_id = ? OR LOWER(TRIM(u.username)) = LOWER(?)
             LIMIT 1`,
            [clean, clean]
        );
        rows = r;
    }

    if (!rows || rows.length === 0) return null;
    const u = rows[0];

    let localUserId = null;
    if (u.secure_id) {
        const [localRows] = await db.promise().query(
            `SELECT user_id FROM users WHERE geek_user_id = ? LIMIT 1`,
            [u.secure_id]
        );
        if (localRows && localRows.length > 0) {
            localUserId = localRows[0].user_id;
        }
    }

    return {
        geekNumericId: u.user_id,
        secureId: u.secure_id || String(u.user_id),
        username: u.username || '',
        firstName: u.first_name || '',
        lastName: u.last_name || '',
        documentId: u.document_id ? String(u.document_id).trim() : '',
        email: u.email || '',
        localUserId
    };
}

async function getUserReferralSummary(eventEditionId, userId = null) {
    const config = await getEditionReferralConfig(eventEditionId);
    if (!config) return null;

    const appUrl = String(process.env.APP_URL || 'https://sumandokilometros.com.ve').replace(/\/+$/, '');
    const baseSummary = {
        enabled: config.enabled,
        eventEditionId: config.eventEditionId,
        eventTitle: config.title,
        edition: config.edition,
        slug: config.slug,
        rewardAmount: config.rewardAmount,
        maxDiscount: config.maxDiscount,
        currencySymbol: config.currencySymbol,
        currencyCode: config.currencyCode,
        myReferralCode: null,
        shareUrl: null,
        referralsCount: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        availableBalance: 0,
        referrals: [],
        redemptions: []
    };

    if (!userId) {
        return baseSummary;
    }

    const user = await resolveUserIdentity(userId);
    if (!user) {
        return baseSummary;
    }

    const myCode = user.username || user.secureId;
    baseSummary.myReferralCode = myCode;
    baseSummary.shareUrl = config.slug
        ? `${appUrl}/event/${encodeURIComponent(config.slug)}?eventEditionId=${config.eventEditionId}&ref=${encodeURIComponent(myCode)}`
        : null;

    if (!config.enabled) {
        return baseSummary;
    }

    const schema = geekSchema();

    try {
        const [refRows] = await db.promise().query(
            `SELECT r.event_edition_referral_id,
                    r.referred_geek_user_id,
                    r.referred_enrolled_user_id,
                    r.reward_amount,
                    r.status,
                    DATE_FORMAT(r.created_at, '%d/%m/%Y %h:%i %p') AS created_at,
                    COALESCE(TRIM(CONCAT(COALESCE(gu.first_name, ''), ' ', COALESCE(gu.last_name, ''))), gu.username, 'Participante') AS referred_name,
                    gu.username AS referred_username
             FROM event_edition_referrals r
             LEFT JOIN \`${schema}\`.user_secure_id usi
               ON CONVERT(usi.secure_id USING utf8mb4) COLLATE utf8mb4_unicode_ci = CONVERT(r.referred_geek_user_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
             LEFT JOIN \`${schema}\`.users gu ON gu.user_id = usi.user_id
             WHERE r.event_edition_id = ?
               AND r.referrer_geek_user_id = ?
               AND r.status = 'CONFIRMED'
             ORDER BY r.event_edition_referral_id DESC`,
            [config.eventEditionId, user.secureId]
        );

        const [redRows] = await db.promise().query(
            `SELECT redemption_id,
                    event_edition_enrolled_user_id,
                    installment_number,
                    amount_applied,
                    redemption_type,
                    DATE_FORMAT(created_at, '%d/%m/%Y %h:%i %p') AS created_at
             FROM event_edition_referral_redemptions
             WHERE event_edition_id = ?
               AND geek_user_id = ?
             ORDER BY redemption_id DESC`,
            [config.eventEditionId, user.secureId]
        );

        const rawEarned = (refRows || []).reduce((sum, r) => sum + (Number(r.reward_amount) || 0), 0);
        const cappedEarned = (config.maxDiscount !== null && config.maxDiscount >= 0)
            ? Math.min(rawEarned, config.maxDiscount)
            : rawEarned;
        const totalRedeemed = (redRows || []).reduce((sum, r) => sum + (Number(r.amount_applied) || 0), 0);
        const availableBalance = Math.max(0, round2(cappedEarned - totalRedeemed));

        baseSummary.referralsCount = (refRows || []).length;
        baseSummary.totalEarned = round2(cappedEarned);
        baseSummary.totalRedeemed = round2(totalRedeemed);
        baseSummary.availableBalance = availableBalance;
        baseSummary.referrals = (refRows || []).map((r) => ({
            id: r.event_edition_referral_id,
            name: (r.referred_name && r.referred_name.trim()) ? r.referred_name.trim() : (r.referred_username || 'Participante'),
            username: r.referred_username || '',
            rewardAmount: round2(r.reward_amount),
            createdAt: r.created_at
        }));
        baseSummary.redemptions = (redRows || []).map((r) => ({
            id: r.redemption_id,
            installmentNumber: r.installment_number,
            amountApplied: round2(r.amount_applied),
            type: r.redemption_type,
            createdAt: r.created_at
        }));
    } catch (err) {
        if (err && err.code !== 'ER_NO_SUCH_TABLE') {
            console.error('[REFERRALS] Error obteniendo resumen:', err.message);
        }
    }

    return baseSummary;
}

async function validateReferralLink(eventEditionId, refCode, currentUserId = null) {
    const config = await getEditionReferralConfig(eventEditionId);
    if (!config || !config.enabled || !refCode) {
        return { valid: false, reason: 'DISABLED_OR_EMPTY' };
    }

    const referrer = await resolveUserIdentity(refCode);
    if (!referrer) {
        return { valid: false, reason: 'REFERRER_NOT_FOUND' };
    }

    if (currentUserId) {
        const currentUser = await resolveUserIdentity(currentUserId);
        if (currentUser) {
            const sameUser =
                currentUser.secureId === referrer.secureId ||
                (currentUser.documentId && referrer.documentId && currentUser.documentId === referrer.documentId);
            if (sameUser) {
                return { valid: false, reason: 'SELF_REFERRAL' };
            }
        }
    }

    const displayName = [referrer.firstName, referrer.lastName].filter(Boolean).join(' ').trim() || referrer.username;
    return {
        valid: true,
        referrerUsername: referrer.username,
        referrerName: displayName,
        rewardAmount: config.rewardAmount,
        currencySymbol: config.currencySymbol
    };
}

async function recordReferralOnEnrollment({ eventEditionId, refCode, referredUserId, referredEnrolledUserId }) {
    if (!eventEditionId || !refCode || !referredUserId || !referredEnrolledUserId) {
        return { recorded: false, reason: 'MISSING_PARAMS' };
    }

    const config = await getEditionReferralConfig(eventEditionId);
    if (!config || !config.enabled || config.rewardAmount <= 0) {
        return { recorded: false, reason: 'DISABLED' };
    }

    const referrer = await resolveUserIdentity(refCode);
    const referred = await resolveUserIdentity(referredUserId);

    if (!referrer || !referred) {
        return { recorded: false, reason: 'USER_NOT_FOUND' };
    }

    // Anti-auto-referido (por secure_id o número de documento)
    if (
        referrer.secureId === referred.secureId ||
        (referrer.documentId && referred.documentId && referrer.documentId === referred.documentId)
    ) {
        return { recorded: false, reason: 'SELF_REFERRAL' };
    }

    try {
        // Calcular cuánto puede acumular respetando referral_max_discount (si existe)
        let creditAmount = config.rewardAmount;
        if (config.maxDiscount !== null && config.maxDiscount >= 0) {
            const [earnedRows] = await db.promise().query(
                `SELECT COALESCE(SUM(reward_amount), 0) AS total
                 FROM event_edition_referrals
                 WHERE event_edition_id = ?
                   AND referrer_geek_user_id = ?
                   AND status = 'CONFIRMED'`,
                [config.eventEditionId, referrer.secureId]
            );
            const alreadyEarned = Number(earnedRows[0]?.total || 0);
            const remainingCap = Math.max(0, round2(config.maxDiscount - alreadyEarned));
            creditAmount = Math.min(creditAmount, remainingCap);
        }

        if (creditAmount <= 0) {
            return { recorded: false, reason: 'CAP_REACHED' };
        }

        const [insertRes] = await db.promise().query(
            `INSERT IGNORE INTO event_edition_referrals
             (event_edition_id, referrer_geek_user_id, referrer_user_id, referred_geek_user_id, referred_enrolled_user_id, reward_amount, status)
             VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMED')`,
            [
                config.eventEditionId,
                referrer.secureId,
                referrer.localUserId,
                referred.secureId,
                referredEnrolledUserId,
                creditAmount
            ]
        );

        return {
            recorded: insertRes.affectedRows > 0,
            creditAmount,
            referrerUsername: referrer.username
        };
    } catch (err) {
        console.error('[REFERRALS] Error acreditando referido:', err.message);
        return { recorded: false, reason: 'DB_ERROR' };
    }
}

async function redeemReferralBalance({
    eventEditionId,
    userId,
    enrolledUserId,
    installmentNumber = 1,
    requestedAmount = 0,
    redemptionType = 'ENROLLMENT'
}) {
    if (!eventEditionId || !userId || !enrolledUserId || requestedAmount <= 0) {
        return { applied: 0, remainingBalance: 0 };
    }

    const user = await resolveUserIdentity(userId);
    if (!user) return { applied: 0, remainingBalance: 0 };

    const summary = await getUserReferralSummary(eventEditionId, user.secureId);
    if (!summary || !summary.enabled || summary.availableBalance <= 0) {
        return { applied: 0, remainingBalance: 0 };
    }

    const applied = round2(Math.min(summary.availableBalance, Number(requestedAmount) || 0));
    if (applied <= 0) {
        return { applied: 0, remainingBalance: summary.availableBalance };
    }

    await db.promise().query(
        `INSERT INTO event_edition_referral_redemptions
         (event_edition_id, geek_user_id, event_edition_enrolled_user_id, installment_number, amount_applied, redemption_type)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            parseInt(eventEditionId, 10),
            user.secureId,
            parseInt(enrolledUserId, 10),
            parseInt(installmentNumber, 10) || 1,
            applied,
            redemptionType === 'INSTALLMENT' ? 'INSTALLMENT' : 'ENROLLMENT'
        ]
    );

    return {
        applied,
        remainingBalance: Math.max(0, round2(summary.availableBalance - applied))
    };
}

module.exports = {
    getEditionReferralConfig,
    getUserReferralSummary,
    recordReferralOnEnrollment,
    redeemReferralBalance,
    resolveUserIdentity,
    validateReferralLink
};
