var express = require('express');
var router = express.Router();
var db = require('../config/database.js');
var mail = require('../models/emails.js');
var usersModel = require('../models/users.js');
var referralsModel = require('../models/referrals.js');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { validateEmailDomain } = require('../utils/emailValidator.js');
const { reactivateIfMailboxFull, resolveSuppressionCause } = require('../utils/mailtrapSuppressions.js');
require('dotenv').config();

const langs = (lang) => {

    let target = lang || 'esp';
    if (String(target) === '1') target = 'esp';
    if (String(target) === '2') target = 'en';
    try {
        let langData = require('../langs/users/' + target + '.json');
        return langData;
    } catch (e) {
        return require('../langs/users/esp.json');
    }

}

const checkUserProfileCompleteness = (u) => {
    if (!u) return false;
    const hasVal = (v) => v !== null && v !== undefined && String(v).trim() !== '' && String(v).trim() !== 'null' && String(v).trim() !== 'undefined';
    const hasFirstName = hasVal(u.first_name || u.firstName);
    const hasLastName = hasVal(u.last_name || u.lastName);
    const hasDoc = hasVal(u.document_id || u.document);
    const hasBirthday = hasVal(u.birthday);
    const hasGender = hasVal(u.gender_id || u.genderId);
    const hasBlood = hasVal(u.blood_type_id || u.bloodTypeId);
    const hasPhone = hasVal(u.phone_number || u.phoneNumber);
    const hasEmergPhone = hasVal(u.emergency_phone_number || u.emergencyPhoneNumber);
    const hasMedical = hasVal(u.medical_condition || u.medicalCondition);

    return hasFirstName && hasLastName && hasDoc && hasBirthday && 
           hasGender && hasBlood && hasPhone && hasEmergPhone && hasMedical;
};

async function syncRetosUser(geekUserId, data = {}) {
    if (!geekUserId) return null;
    try {
        const geekSchema = process.env.DB_USER_GEEK_SCHEMA || 'geekst';
        const isNumericGeekId = /^\d+$/.test(String(geekUserId).trim());
        const userFilterQuery = isNumericGeekId
            ? `SELECT u.* FROM \`${geekSchema}\`.users u WHERE u.user_id = ? LIMIT 1`
            : `SELECT u.* FROM \`${geekSchema}\`.users u INNER JOIN \`${geekSchema}\`.user_secure_id usi ON usi.user_id = u.user_id WHERE usi.secure_id = ? LIMIT 1`;
        const [geekRows] = await db.promise().query(userFilterQuery, [geekUserId]);
        const gUser = geekRows && geekRows.length > 0 ? geekRows[0] : null;

        const email = gUser?.email || data.email || null;
        const username = gUser?.username || data.username || null;
        const firstName = gUser?.first_name || data.firstName || null;
        const lastName = gUser?.last_name || data.lastName || null;
        const middleName = gUser?.middle_name || data.middleName || null;
        const secondLastName = gUser?.second_last_name || data.secondLastName || null;
        const nickname = gUser?.nickname || data.nickname || null;
        const documentTypeId = gUser?.document_type_id || data.documentTypeId || null;
        const documentId = gUser?.document_id || data.documentId || null;
        const bloodTypeId = gUser?.blood_type_id || data.bloodTypeId || null;
        const genderId = gUser?.gender_id || data.genderId || null;
        const birthday = gUser?.birthday || data.birthday || null;
        const avatar = gUser?.avatar || data.avatar || null;
        const countryPhoneCode = gUser?.country_phone_code || data.countryPhoneCode || null;
        const phoneNumber = gUser?.phone_number || data.phoneNumber || null;
        const countryEmergencyPhoneCode = gUser?.country_emergency_phone_code || data.countryEmergencyPhoneCode || null;
        const emergencyPhoneNumber = gUser?.emergency_phone_number || data.emergencyPhoneNumber || null;
        const medicalCondition = gUser?.medical_condition || data.medicalCondition || null;

        const [existing] = await db.promise().query(
            `SELECT user_id FROM retos.users WHERE geek_user_id = ? OR (email IS NOT NULL AND LOWER(email) = LOWER(?)) LIMIT 1`,
            [geekUserId, email || '']
        );

        if (existing && existing.length > 0) {
            await db.promise().query(
                `UPDATE retos.users SET
                    geek_user_id = COALESCE(?, geek_user_id),
                    first_name = COALESCE(?, first_name),
                    middle_name = COALESCE(?, middle_name),
                    last_name = COALESCE(?, last_name),
                    second_last_name = COALESCE(?, second_last_name),
                    nickname = COALESCE(?, nickname),
                    email = COALESCE(?, email),
                    username = COALESCE(?, username),
                    document_type_id = COALESCE(?, document_type_id),
                    document_id = COALESCE(?, document_id),
                    blood_type_id = COALESCE(?, blood_type_id),
                    gender_id = COALESCE(?, gender_id),
                    birthday = COALESCE(?, birthday),
                    avatar = COALESCE(?, avatar),
                    country_phone_code = COALESCE(?, country_phone_code),
                    phone_number = COALESCE(?, phone_number),
                    country_emergency_phone_code = COALESCE(?, country_emergency_phone_code),
                    emergency_phone_number = COALESCE(?, emergency_phone_number),
                    medical_condition = COALESCE(?, medical_condition),
                    login_date = NOW()
                 WHERE user_id = ?`,
                [
                    geekUserId, firstName, middleName, lastName, secondLastName, nickname,
                    email, username, documentTypeId, documentId, bloodTypeId, genderId,
                    birthday, avatar, countryPhoneCode, phoneNumber, countryEmergencyPhoneCode,
                    emergencyPhoneNumber, medicalCondition, existing[0].user_id
                ]
            );
            return existing[0].user_id;
        } else {
            const [insertRes] = await db.promise().query(
                `INSERT INTO retos.users (
                    geek_user_id, first_name, middle_name, last_name, second_last_name, nickname,
                    email, username, document_type_id, document_id, blood_type_id, gender_id,
                    birthday, avatar, country_phone_code, phone_number, country_emergency_phone_code,
                    emergency_phone_number, medical_condition, status_id, login_date
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW())`,
                [
                    geekUserId, firstName, middleName, lastName, secondLastName, nickname,
                    email, username, documentTypeId, documentId, bloodTypeId, genderId,
                    birthday, avatar, countryPhoneCode, phoneNumber, countryEmergencyPhoneCode,
                    emergencyPhoneNumber, medicalCondition
                ]
            );
            return insertRes.insertId;
        }
    } catch (err) {
        console.error('Error synchronizing user to retos.users:', err);
        return null;
    }
}

let pendingRegTableReady = false;
async function ensurePendingRegistrationsTable() {
    if (pendingRegTableReady) return;
    try {
        await db.promise().query(`
            CREATE TABLE IF NOT EXISTS \`pending_user_registrations\` (
              \`id\` INT NOT NULL AUTO_INCREMENT,
              \`email\` VARCHAR(255) NOT NULL,
              \`username\` VARCHAR(100) NOT NULL,
              \`activation_code\` VARCHAR(32) NOT NULL,
              \`lang_id\` VARCHAR(10) NOT NULL DEFAULT 'esp',
              \`expires_at\` DATETIME NOT NULL,
              \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
              PRIMARY KEY (\`id\`),
              KEY \`idx_pending_reg_email\` (\`email\`),
              KEY \`idx_pending_reg_username\` (\`username\`),
              KEY \`idx_pending_reg_expires\` (\`expires_at\`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        pendingRegTableReady = true;
    } catch (err) {
        console.error('[PENDING REG] Error verificando tabla pending_user_registrations:', err.message);
    }
}

async function waitForDeliveryWebhook(deliveryId, maxWaitMs = 12000, pollIntervalMs = 1000) {
    if (!deliveryId) return { deliveryStatus: 'PENDING', errorDetails: null };
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, pollIntervalMs));
        try {
            const [rows] = await db.promise().query(
                'SELECT delivery_status, error_details FROM user_access_code_deliveries WHERE id = ? LIMIT 1',
                [deliveryId]
            );
            if (rows && rows.length > 0 && rows[0].delivery_status && rows[0].delivery_status !== 'PENDING') {
                return {
                    deliveryStatus: rows[0].delivery_status,
                    errorDetails: rows[0].error_details || null
                };
            }
        } catch (err) {
            console.error('[DELIVERY WAIT] Error consultando estado de entrega:', err.message);
            break;
        }
    }
    return { deliveryStatus: 'PENDING', errorDetails: null };
}

router.post('/activate-user-account', async function (req, res, next) {

    let code = req.query.code ? String(req.query.code).replace(/\s+/g, '') : '';
    const langId = req.query.langId || 'esp';
    let userId = req.query.userId ? String(req.query.userId).trim() : '';
    let email = req.query.email ? String(req.query.email).trim() : '';
    const langData = langs(langId);

    try {
        // 1. Verificar si corresponde a un pre-registro pendiente (verificación previa de correo)
        if (email) {
            await ensurePendingRegistrationsTable();
            const [pendingRows] = await db.promise().query(
                `SELECT * FROM pending_user_registrations 
                 WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) 
                 ORDER BY id DESC LIMIT 1`,
                [email]
            );

            if (pendingRows && pendingRows.length > 0) {
                const pending = pendingRows[0];

                // Verificar si el código expiró
                if (new Date(pending.expires_at).getTime() < Date.now()) {
                    const newCode = String(Math.floor(100000 + Math.random() * 900000));
                    await db.promise().query(
                        `UPDATE pending_user_registrations 
                         SET activation_code = ?, expires_at = DATE_ADD(NOW(), INTERVAL 15 MINUTE) 
                         WHERE id = ?`,
                        [newCode, pending.id]
                    );
                    await reactivateIfMailboxFull(pending.email, db.promise());
                    try {
                        await db.promise().query(
                            "INSERT INTO user_access_code_deliveries (email, delivery_status) VALUES (?, 'PENDING')",
                            [pending.email]
                        );
                    } catch (trackErr) {
                        console.error('[DELIVERY TRACK] Error insertando PENDING en reenvío:', trackErr.message);
                    }
                    const mailRs = await mail.newUserAccount({
                        activationCode: newCode,
                        email: pending.email,
                        langId: langId
                    });
                    if (mailRs.statusCode === 4) {
                        return res.send({
                            message: mailRs.message,
                            status: mailRs.status,
                            statusCode: mailRs.statusCode,
                            userStatusId: null
                        });
                    }
                    return res.send({
                        message: langData.activateUserAccount.warning.codeExpired,
                        status: 'warning',
                        statusCode: 4,
                        userStatusId: null
                    });
                }

                // Verificar coincidencia del código
                if (code.toLowerCase() !== String(pending.activation_code).trim().toLowerCase()) {
                    return res.send({
                        message: langData.activateUserAccount.error.incorrectCode,
                        status: 'error',
                        statusCode: 5,
                        userStatusId: null
                    });
                }

                // Código válido: crear ahora el usuario definitivo en api-users y activarlo inmediatamente
                const signUpRs = await axios.post(
                    process.env.API_GEEKST + '/users/sign-up',
                    null,
                    { params: { email: pending.email, username: pending.username, langId: langId } }
                );

                const suResp = signUpRs.data && signUpRs.data.response ? signUpRs.data.response : {};

                if (suResp.statusCode === 1 && suResp.userId) {
                    const createdUserId = suResp.userId;
                    const apiActivationCode = suResp.activationCode;
                    const createdAvatar = suResp.userAvatar || 'default-avatar.webp';
                    const createdUsername = suResp.username || pending.username;

                    // Activar la cuenta recién creada en api-users (status_id = 1)
                    const actRs = await axios.post(
                        process.env.API_GEEKST + '/users/activate-user-account',
                        null,
                        { params: { userId: createdUserId, code: apiActivationCode, langId: langId } }
                    );

                    const actResp = actRs.data && actRs.data.response ? actRs.data.response : {};
                    const finalStatusId = actResp.userStatusId || 1;

                    // Registrar sesión local en retos y sincronizar tabla retos.users
                    await usersModel.signIn([createdUserId, langId]);
                    await syncRetosUser(createdUserId, {
                        email: pending.email,
                        username: createdUsername,
                        avatar: createdAvatar
                    });

                    // Limpiar el pre-registro temporal
                    await db.promise().query('DELETE FROM pending_user_registrations WHERE id = ?', [pending.id]);

                    return res.send({
                        message: langData.activateUserAccount.success,
                        status: 'success',
                        statusCode: 1,
                        userStatusId: finalStatusId,
                        userData: {
                            avatar: createdAvatar,
                            documentId: '',
                            email: pending.email,
                            id: createdUserId,
                            name: createdUsername,
                            username: createdUsername,
                            userStatusId: finalStatusId,
                            needsPersonalData: true
                        }
                    });
                } else if (suResp.statusCode === 2) {
                    await db.promise().query('DELETE FROM pending_user_registrations WHERE id = ?', [pending.id]);
                    return res.send({
                        message: langData.signUp.error.alreadyRegisteredEmail,
                        status: 'error',
                        statusCode: 2,
                        userStatusId: null
                    });
                } else if (suResp.statusCode === 3) {
                    await db.promise().query('DELETE FROM pending_user_registrations WHERE id = ?', [pending.id]);
                    return res.send({
                        message: langData.signUp.warning.alreadyRegisteredUsername,
                        status: 'warning',
                        statusCode: 3,
                        userStatusId: null
                    });
                } else {
                    return res.send({
                        message: suResp.message || langData.signUp.error.other,
                        status: 'error',
                        statusCode: 0,
                        userStatusId: null
                    });
                }
            } else if (!userId || userId === 'null' || userId === 'undefined') {
                return res.send({
                    message: 'Tu solicitud de registro expiró o el correo no pudo ser verificado. Por favor intenta registrarte nuevamente.',
                    status: 'error',
                    statusCode: 0,
                    userStatusId: null
                });
            }
        }
    } catch (pendingErr) {
        console.error('[ACTIVATE PENDING REG ERROR]:', pendingErr);
        return res.status(500).send({
            message: 'Ocurrió un error al activar tu cuenta. Por favor intenta nuevamente.',
            status: 'error',
            statusCode: 0,
            userStatusId: null
        });
    }

    // 2. Flujo legacy para usuarios ya existentes en estatus 3
    let params = { userId: userId, code: code, langId: langId };

    axios.post(process.env.API_GEEKST + '/users/activate-user-account', null, { params: params })
        .then(async function (rs) {

            var status = rs.data.response.status;
            var statusCode = rs.data.response.statusCode;
            var userStatusId = (rs.data.response.userStatusId) ? rs.data.response.userStatusId : null;

            if (statusCode === 0) {

                var message = langData.activateUserAccount.error.userDoesntExist;

            } else if (statusCode === 1) {

                let signInParams = [rs.data.response.userId, langId];
                let data = await usersModel.signIn(signInParams);

                message = langData.activateUserAccount.success;

            } else if (statusCode === 2) {

                message = langData.activateUserAccount.warning.activated;

            } else if (statusCode === 3) {

                message = langData.activateUserAccount.error.technicalSupport;

            } else if (statusCode === 4) {

                const accessCode = rs.data.response.accessCode;

                let emailParams = { accessCode: accessCode, email: userData.email, langId: langId };
                let mailRs = await mail.userAccessCode(emailParams);

                if (mailRs.statusCode === 4) {

                    message = mailRs.message;
                    status = mailRs.status;
                    statusCode = mailRs.statusCode;

                } else {

                    message = langData.activateUserAccount.warning.codeExpired;

                }

            } else if (statusCode === 5) {

                message = langData.activateUserAccount.error.incorrectCode;

            } else {

                message = rs.data.response.message;

            };

            res.send({
                message: message,
                status: status,
                statusCode: statusCode,
                userStatusId: userStatusId
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

})

router.get('/check-username', async function (req, res, next) {

    let langId = req.query.langId;
    let username = req.query.username;
    let params = { username: username, langId: langId };

    axios.get(process.env.API_GEEKST + '/users/check-username', { params: params })
        .then(async function (rs) {

            res.send({
                message: rs.data.response.message,
                status: rs.data.response.status,
                statusCode: rs.data.response.statusCode,
                usernameAvailable: rs.data.response.usernameAvailable
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.get('/get-access-code', async function (req, res, next) {

    let email = req.query.email ? String(req.query.email).trim() : '';
    let langId = req.query.langId;
    let params = { email: email, langId: langId };
    const langData = langs(langId);
    var message = "";
    var status = "";
    var statusCode = 0;

    // Validación preventiva de sintaxis, typos y registros DNS MX (acepta dominios personalizados válidos)
    const emailValidation = await validateEmailDomain(email);
    if (!emailValidation.valid) {
        return res.send({
            message: emailValidation.message,
            status: 'error',
            statusCode: 5,
            reason: emailValidation.reason,
            suggestedEmail: emailValidation.suggestedEmail || null
        });
    }

    axios.get(process.env.API_GEEKST + '/users/get-access-code', { params: params })
        .then(async function (rs) {

            status = rs.data.response.status;
            statusCode = rs.data.response.statusCode;

            if (statusCode === 0) {

                message = langData.accessCode.error.userDoesntExist;
                /*let emailParams = {email: email, langId: langId};
                let mailRs = await mail.checkEmail(emailParams);*/

            } else if (statusCode === 1) {

                // Si el correo estaba en Suppressions de Mailtrap por buzón lleno, reactivarlo automáticamente antes de reenviar
                await reactivateIfMailboxFull(email, db.promise());

                try {
                    await db.promise().query(
                        "INSERT INTO user_access_code_deliveries (email, delivery_status) VALUES (?, 'PENDING')",
                        [email]
                    );
                } catch (trackErr) {
                    console.error('[DELIVERY TRACK] Error insertando registro PENDING:', trackErr.message);
                }

                let emailParams = { accessCode: rs.data.response.accessCode, email: email, langId: langId };
                let mailRs = await mail.userAccessCode(emailParams);

                if (mailRs.statusCode === 4) {

                    message = mailRs.message;
                    status = mailRs.status;
                    statusCode = mailRs.statusCode;

                } else {

                    message = langData.accessCode.success.sendEmail;

                }

            } else if (statusCode === 2) {

                message = langData.accessCode.warning.userInactive;

            } else {

                message = rs.data.response.message;

            };

            res.send({
                message: message,
                status: status,
                statusCode: statusCode
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.post('/mailtrap-webhook', express.json(), async function (req, res) {
    try {
        const events = req.body.events || (Array.isArray(req.body) ? req.body : [req.body]);
        if (Array.isArray(events)) {
            for (const evt of events) {
                if (!evt || typeof evt !== 'object') continue;

                const email = evt.email ? String(evt.email).trim() : '';
                const eventType = String(evt.event || '').toLowerCase().trim();
                const rawDetails = [evt.response_code, evt.response, evt.reason, evt.category]
                    .filter(Boolean)
                    .join(' | ');
                const detailsLower = rawDetails.toLowerCase();

                const isMailboxFullMsg =
                    detailsLower.includes('5.2.2') ||
                    detailsLower.includes('4.2.2') ||
                    detailsLower.includes('552') ||
                    detailsLower.includes('quota') ||
                    detailsLower.includes('mailbox full') ||
                    detailsLower.includes('over quota') ||
                    detailsLower.includes('out of storage') ||
                    detailsLower.includes('insufficient storage') ||
                    detailsLower.includes('storage') ||
                    detailsLower.includes('full');

                const isNotFoundMsg =
                    detailsLower.includes('5.1.1') ||
                    detailsLower.includes('5.1.2') ||
                    detailsLower.includes('550') ||
                    detailsLower.includes('551') ||
                    detailsLower.includes('553') ||
                    detailsLower.includes('user unknown') ||
                    detailsLower.includes('unknown user') ||
                    detailsLower.includes('does not exist') ||
                    detailsLower.includes('no such user') ||
                    detailsLower.includes('not found') ||
                    detailsLower.includes('invalid recipient') ||
                    detailsLower.includes('bad destination') ||
                    detailsLower.includes('recipient address rejected');

                const isSuppressionReject =
                    detailsLower.includes('suppression') ||
                    detailsLower.includes('suppressed');

                let deliveryStatus = null;
                let finalDetails = rawDetails || null;

                if (eventType === 'delivery' || eventType === 'delivered') {
                    deliveryStatus = 'DELIVERED';
                } else if ((eventType === 'reject' || eventType === 'suspension' || eventType === 'bounce') && isSuppressionReject) {
                    // Consultar la causa real en Mailtrap Suppressions / historial local para no confundir buzón lleno con correo inexistente
                    const suppressionInfo = await resolveSuppressionCause(email, db.promise());
                    deliveryStatus = suppressionInfo.cause === 'MAILBOX_FULL' ? 'MAILBOX_FULL' : 'EMAIL_NOT_FOUND';
                    if (suppressionInfo.details) {
                        finalDetails = `${rawDetails} -> Real cause: ${suppressionInfo.details}`;
                    }
                } else if (eventType === 'bounce' || eventType === 'reject' || eventType === 'suspension') {
                    deliveryStatus = isMailboxFullMsg ? 'MAILBOX_FULL' : 'EMAIL_NOT_FOUND';
                } else if (eventType === 'soft_bounce') {
                    deliveryStatus = isNotFoundMsg ? 'EMAIL_NOT_FOUND' : 'MAILBOX_FULL';
                }

                if (deliveryStatus && email) {
                    const [updateRes] = await db.promise().query(
                        `UPDATE user_access_code_deliveries 
                         SET delivery_status = ?, error_details = ? 
                         WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) 
                         ORDER BY id DESC LIMIT 1;`,
                        [deliveryStatus, finalDetails, email]
                    );
                    if (deliveryStatus === 'EMAIL_NOT_FOUND' || deliveryStatus === 'MAILBOX_FULL') {
                        try {
                            await ensurePendingRegistrationsTable();
                            await db.promise().query(
                                `DELETE FROM pending_user_registrations WHERE LOWER(TRIM(email)) = LOWER(TRIM(?));`,
                                [email]
                            );
                        } catch (cleanErr) {
                            console.error('[MAILTRAP WEBHOOK] Error limpiando pre-registro:', cleanErr.message);
                        }
                    }
                    console.log(`[MAILTRAP WEBHOOK] event=${eventType} email=${email} -> ${deliveryStatus} (rows=${updateRes.affectedRows})`);
                }
            }
        }
        res.status(200).send('OK');
    } catch (err) {
        console.error("Error processing mailtrap webhook:", err);
        res.status(500).send('Error');
    }
});

router.get('/check-access-code-delivery', async function (req, res) {
    let email = req.query.email ? String(req.query.email).trim() : '';
    if (!email) {
        return res.json({ status: 'error', deliveryStatus: 'UNKNOWN' });
    }
    try {
        const [rows] = await db.promise().query(
            `SELECT delivery_status, error_details, updated_at 
             FROM user_access_code_deliveries 
             WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) 
             ORDER BY id DESC LIMIT 1;`,
            [email]
        );
        if (rows && rows.length > 0) {
            return res.json({
                status: 'success',
                deliveryStatus: rows[0].delivery_status,
                errorDetails: rows[0].error_details,
                updatedAt: rows[0].updated_at
            });
        }
        return res.json({ status: 'success', deliveryStatus: 'PENDING' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: err.message });
    }
});

router.get('/get-blood-types', async function (req, res, next) {

    let langId = req.query.langId;
    let params = { langId: langId };
    const langData = langs(langId);
    var message = "";

    axios.get(process.env.API_GEEKST + '/users/get-blood-types', { params: params })
        .then(async function (rs) {

            if (rs.data.response.statusCode === 1) {

                message = langData.getBloodTypes.success;

            } else {

                message = langData.getBloodTypes.error;

            };

            res.send({
                message: message,
                status: rs.data.response.status,
                statusCode: rs.data.response.statusCode,
                bloodTypes: rs.data.response.documentTypes
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.get('/get-countries-phone-codes', async function (req, res, next) {

    let langId = req.query.langId;
    let params = { langId: langId };
    const langData = langs(langId);
    var message = "";

    axios.get(process.env.API_GEEKST + '/users/get-countries-phone-codes', { params: params })
        .then(async function (rs) {

            if (rs.data.response.statusCode === 1) {

                message = langData.getCountriesPhoneCodes.success;

            } else {

                message = langData.getCountriesPhoneCodes.error;

            };

            res.send({
                message: message,
                status: rs.data.response.status,
                statusCode: rs.data.response.statusCode,
                phoneCodes: rs.data.response.phoneCodes
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.get('/get-document-types', async function (req, res, next) {

    let langId = req.query.langId;
    let params = { langId: langId };
    const langData = langs(langId);
    var message = "";

    axios.get(process.env.API_GEEKST + '/users/get-document-types', { params: params })
        .then(async function (rs) {

            if (rs.data.response.statusCode === 1) {

                message = langData.getDocumentTypes.success;

            } else {

                message = langData.getDocumentTypes.error;

            };

            res.send({
                message: message,
                status: rs.data.response.status,
                statusCode: rs.data.response.statusCode,
                documentTypes: rs.data.response.documentTypes
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.get('/get-events-user', async function (req, res, next) {

    let langId = req.query.langId;
    let userId = req.query.userId;
    let params = [userId, userId, userId, userId, langId];

    let data = await usersModel.eventsUser(params);
    res.send({
        events: data
    });

});

router.get('/get-gender-types', async function (req, res, next) {

    let langId = req.query.langId;
    let params = { langId: langId };
    const langData = langs(langId);
    var message = "";

    axios.get(process.env.API_GEEKST + '/users/get-gender-types', { params: params })
        .then(async function (rs) {

            if (rs.data.response.statusCode === 1) {

                message = langData.getGenderTypes.success;

            } else {

                message = langData.getGenderTypes.error;

            };

            res.send({
                message: message,
                status: rs.data.response.status,
                statusCode: rs.data.response.statusCode,
                genderTypes: rs.data.response.genderTypes
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.get('/get-my-event-info-enrollment', async function (req, res, next) {

    try {
        let eventEditionId = req.query.eventEditionId;
        let langId = req.query.langId || 'esp';
        let userId = req.query.userId;
        let params = [langId, eventEditionId, userId];

        let data = await usersModel.myEvetInfoEnrollment(params);
        if (data && typeof data === 'object' && eventEditionId && userId) {
            try {
                data.referralSummary = await referralsModel.getUserReferralSummary(eventEditionId, userId);
            } catch (refErr) {
                console.error('[REFERRALS] Error adjuntando resumen en get-my-event-info-enrollment:', refErr.message);
            }
        }
        res.send(data);
    } catch (err) {
        console.error("Error en get-my-event-info-enrollment:", err);
        res.status(500).send({
            response: {
                status: 'error',
                message: 'Error al obtener la información de la inscripción.',
                error: err
            }
        });
    }

});

router.post('/update-my-event-sports-team', async function (req, res, next) {

    let eventEditionId = req.body.eventEditionId;
    let userId = req.body.userId;
    let sportsTeamId = req.body.sportsTeamId;

    let data = await usersModel.updateMyEventSportsTeam(eventEditionId, userId, sportsTeamId);
    res.send(data);

});

router.post('/report-enrollment-installment', async function (req, res, next) {

    try {
        const userId = req.body.userId ? String(req.body.userId).trim() : '';
        const eventEditionId = req.body.eventEditionId ? Number(req.body.eventEditionId) : null;
        const installmentNumber = req.body.installmentNumber ? Number(req.body.installmentNumber) : 1;
        const langId = req.body.langId || 'esp';

        let targetInstallments = [installmentNumber];
        if (req.body.advanceInstallments) {
            let adv = req.body.advanceInstallments;
            if (typeof adv === 'string') {
                try {
                    adv = JSON.parse(adv);
                } catch (e) {
                    adv = adv.split(',').map(s => Number(s.trim())).filter(n => !isNaN(n));
                }
            }
            if (Array.isArray(adv)) {
                adv.forEach(n => {
                    const num = Number(n);
                    if (!isNaN(num) && !targetInstallments.includes(num)) {
                        targetInstallments.push(num);
                    }
                });
            }
        }
        targetInstallments.sort((a, b) => a - b);

        const operationNumber = req.body.operationNumber ? String(req.body.operationNumber).trim() : '';
        const paymentDay = req.body.paymentDay ? String(req.body.paymentDay).trim() : new Date().toISOString().slice(0, 10);
        const paymentMethodId = req.body.paymentMethodId ? Number(req.body.paymentMethodId) : 1;
        const amount = req.body.amount ? parseFloat(req.body.amount) : null;
        const voucherFile = req.files ? (req.files.voucherFile || req.files.file) : null;
        const applyReferralBalance = (req.body.applyReferralBalance === 'true' || req.body.applyReferralBalance === true || req.body.applyReferralBalance === '1');

        if (!userId || !eventEditionId) {
            return res.status(400).json({
                response: {
                    status: 'error',
                    message: 'Faltan parámetros obligatorios (userId, eventEditionId).'
                }
            });
        }

        const data = await usersModel.reportEnrollmentInstallment({
            userId,
            eventEditionId,
            installmentNumber,
            targetInstallments,
            operationNumber,
            paymentDay,
            paymentMethodId,
            amount,
            voucherFile,
            applyReferralBalance,
            langId
        });

        res.json(data);
    } catch (err) {
        console.error('Error reportando cuota:', err);
        res.status(500).json({
            response: {
                status: 'error',
                message: 'Error interno al procesar el comprobante de cuota.'
            }
        });
    }

});

router.get('/get-my-event-info-certificate', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let userId = req.query.userId;
    let params = [eventEditionId, userId];

    try {

        let data = await usersModel.myEventCertificateInfo(params);

        if (!data || !data.certificate_image) {
            return res.send(data);
        }

        const participantName = [data.first_name, data.last_name].filter(Boolean).join(' ').trim();
        const pathname = new URL(data.certificate_image).pathname;
        const imagePath = path.join(
            __dirname,
            "../public",
            pathname
        );
        const imageBuffer = fs.readFileSync(imagePath);
        const base64 = imageBuffer.toString("base64");
        const imageHref = `data:image/webp;base64,${base64}`;

        let certificateParams = {
            fontColor: data.font_color,
            fontSize: data.font_size,
            image: imageHref,
            height: data.certificate_height,
            participantName: participantName,
            orientation: data.orientation,
            width: data.certificate_width,
            xNamePosition: data.x_name_position,
            yNamePosition: data.y_name_position
        };

        let svg = await usersModel.svgCertificate(certificateParams);

        return res.send({
            departure_date: data.departure_date,
            svg: {
                image: svg,
                width: data.certificate_width,
                height: data.certificate_height
            }
        });

    } catch (error) {

        console.error('Error generating certificate image:', error);
        res.send(error);

    }

});

router.get('/get-user-data', async function (req, res, next) {

    let userId = req.query.userId;
    let langId = req.query.langId;
    let params = { userId: userId, langId: langId };
    const langData = langs(langId);
    var message = "";

    axios.get(process.env.API_GEEKST + '/users/get-user-data', { params: params })
        .then(async function (rs) {

            let localUserData = await usersModel.userData(userId);
            let hasPersonalData = false;
            if (rs.data && rs.data.response && rs.data.response.userData) {
                rs.data.response.userData.local_user_id = localUserData ? localUserData.user_id : null;
                try {
                    const dbConn = require('../config/database.js');
                    const geekSchema = process.env.DB_USER_GEEK_SCHEMA || 'geekst';
                    const isNumericUserId = /^\d+$/.test(String(userId).trim());
                    const profileQuery = isNumericUserId
                        ? `SELECT u.* FROM \`${geekSchema}\`.users u WHERE u.user_id = ? LIMIT 1`
                        : `SELECT u.* FROM \`${geekSchema}\`.users u INNER JOIN \`${geekSchema}\`.user_secure_id usi ON usi.user_id = u.user_id WHERE usi.secure_id = ? LIMIT 1`;
                    const [profileRows] = await dbConn.promise().query(profileQuery, [userId]);
                    if (profileRows && profileRows.length > 0) {
                        if (profileRows[0].avatar) {
                            rs.data.response.userData.avatar = profileRows[0].avatar;
                        }
                        hasPersonalData = checkUserProfileCompleteness(profileRows[0]);
                    } else if (rs.data.response.userData) {
                        hasPersonalData = checkUserProfileCompleteness(rs.data.response.userData);
                    }
                    await syncRetosUser(userId);
                } catch (e) {
                    console.error('Error fetching profile in get-user-data:', e);
                }
            }

            if (rs.data.response.statusCode === 1) {

                message = langData.getUserData.success;

            } else {

                message = langData.getUserData.error;

            };

            res.send({
                message: message,
                status: rs.data.response.status,
                statusCode: rs.data.response.statusCode,
                userData: rs.data.response.userData,
                needsPersonalData: !hasPersonalData
            });

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.post('/sign-in', async function (req, res, next) {

    const email = req.query.email;
    let langId = req.query.langId;
    let accessCode = req.query.accessCode ? String(req.query.accessCode).replace(/\s+/g, '') : '';
    let params = { accessCode: accessCode, email: email, langId: langId };
    const langData = langs(langId);
    var message = "";
    var status = "";
    var statusCode = 0;

    axios.post(process.env.API_GEEKST + '/users/sign-in', null, { params: params })
        .then(async function (rs) {

            status = rs.data.response.status;
            statusCode = rs.data.response.statusCode;

            if (statusCode === 1) {

                let signInParams = [rs.data.response.userId, langId];
                let data = await usersModel.signIn(signInParams);
                message = langData.signIn.success;

                let userAvatar = rs.data.response.avatar || null;
                let hasPersonalData = false;
                try {
                    const dbConn = require('../config/database.js');
                    const geekSchema = process.env.DB_USER_GEEK_SCHEMA || 'geekst';
                    const isNumericRespId = /^\d+$/.test(String(rs.data.response.userId).trim());
                    const profileQuery = isNumericRespId
                        ? `SELECT u.* FROM \`${geekSchema}\`.users u WHERE u.user_id = ? LIMIT 1`
                        : `SELECT u.* FROM \`${geekSchema}\`.users u INNER JOIN \`${geekSchema}\`.user_secure_id usi ON usi.user_id = u.user_id WHERE usi.secure_id = ? LIMIT 1`;
                    const [profileRows] = await dbConn.promise().query(profileQuery, [rs.data.response.userId]);
                    if (profileRows && profileRows.length > 0) {
                        if (profileRows[0].avatar) {
                            userAvatar = profileRows[0].avatar;
                        }
                        hasPersonalData = checkUserProfileCompleteness(profileRows[0]);
                    }
                    await syncRetosUser(rs.data.response.userId, { email });
                } catch (e) {
                    console.error('Error fetching profile on sign-in:', e);
                }

                userData = {
                    avatar: userAvatar,
                    documentId: rs.data.response.documentId,
                    email: email,
                    id: rs.data.response.userId,
                    name: rs.data.response.name,
                    username: rs.data.response.username,
                    userStatusId: rs.data.response.userStatusId || rs.data.userStatusId || 1,
                    needsPersonalData: !hasPersonalData
                };

                res.send({
                    message: message,
                    status: rs.data.response.status,
                    statusCode: rs.data.response.statusCode,
                    userData: userData,
                    needsPersonalData: !hasPersonalData
                });

            } else {

                if (statusCode === 2) {

                    let accessCode = rs.data.response.accessCode;
                    let emailParams = { accessCode: accessCode, email: email, langId: langId };
                    let mailRs = await mail.userAccessCode(emailParams);

                    if (mailRs.statusCode === 4) {

                        message = mailRs.message;
                        status = mailRs.status;
                        statusCode = mailRs.statusCode;

                    } else {

                        message = langData.signIn.warning.accessCodeHasExpired;

                    }

                } else if (statusCode === 3) {

                    message = langData.signIn.error.accessCodeIsInvalid;

                } else if (statusCode === 5) {

                    message = rs.data.response.message;

                } else {

                    message = langData.signIn.error.other;

                };

                res.send({
                    message: message,
                    status: status,
                    statusCode: statusCode
                });

            }

        })
        .catch(function (error) {
            console.log(error);

            res.send(error);

        });

});

router.post('/google-sign-in', async function (req, res, next) {
    try {
        const credential = req.body?.credential || req.query?.credential;
        const code = req.body?.code || req.query?.code;
        let langId = req.body?.langId || req.query?.langId || 'esp';
        const langData = langs(langId);

        if (!credential && !code) {
            return res.send({
                message: 'No se recibió la credencial de autenticación de Google',
                status: 'error',
                statusCode: 0
            });
        }

        let googlePayload = null;
        if (credential) {
            try {
                const verifyRes = await axios.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${credential}`);
                googlePayload = verifyRes.data;
            } catch (err) {
                console.error('Error validando token de Google:', err.response?.data || err.message);
                return res.send({
                    message: 'Credencial de Google inválida o expirada',
                    status: 'error',
                    statusCode: 0
                });
            }
        } else if (code) {
            try {
                const tokenRes = await axios.post('https://oauth2.googleapis.com/token', {
                    code: code,
                    client_id: process.env.GOOGLE_CLIENT_ID,
                    client_secret: process.env.GOOGLE_CLIENT_SECRET,
                    redirect_uri: 'postmessage',
                    grant_type: 'authorization_code'
                });
                const idToken = tokenRes.data.id_token;
                const verifyRes = await axios.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`);
                googlePayload = verifyRes.data;
            } catch (err) {
                console.error('Error intercambiando código de Google:', err.response?.data || err.message);
                return res.send({
                    message: 'Error al verificar autorización de Google',
                    status: 'error',
                    statusCode: 0
                });
            }
        }

        if (!googlePayload || !googlePayload.email) {
            return res.send({
                message: 'No se pudo obtener información del perfil de Google',
                status: 'error',
                statusCode: 0
            });
        }

        const email = googlePayload.email.toLowerCase().trim();
        const firstName = googlePayload.given_name || (googlePayload.name ? googlePayload.name.split(' ')[0] : 'Usuario');
        const lastName = googlePayload.family_name || (googlePayload.name && googlePayload.name.includes(' ') ? googlePayload.name.split(' ').slice(1).join(' ') : '');
        const googlePicture = googlePayload.picture || null;

        const geekSchema = process.env.DB_USER_GEEK_SCHEMA || 'geekst';

        // 1. Verificar si el usuario ya existe en geekst.users
        const [userRows] = await db.promise().query(
            `SELECT u.user_id, u.document_id, u.username, u.first_name, u.avatar, u.status_id, usi.secure_id 
             FROM \`${geekSchema}\`.users u 
             LEFT JOIN \`${geekSchema}\`.user_secure_id usi ON usi.user_id = u.user_id 
             WHERE LOWER(u.email) = ? LIMIT 1`,
            [email]
        );

        let secureId = null;
        let userData = null;

        if (userRows && userRows.length > 0) {
            const existingUser = userRows[0];
            let currentStatus = Number(existingUser.status_id);

            // Verificar también si estuviera inactivo en la tabla local retos.users
            let retosStatus = null;
            if (existingUser.secure_id) {
                const [retosUserRows] = await db.promise().query(
                    `SELECT status_id FROM users WHERE geek_user_id = ? LIMIT 1`,
                    [existingUser.secure_id]
                );
                if (retosUserRows && retosUserRows.length > 0) {
                    retosStatus = Number(retosUserRows[0].status_id);
                }
            }

            if (currentStatus === 2 || retosStatus === 2) {
                return res.send({
                    message: langData.accessCode?.warning?.userInactive || 'Su cuenta está en estado <b>INACTIVO</b>.',
                    status: 'error',
                    statusCode: 5
                });
            }

            secureId = existingUser.secure_id;
            if (!secureId) {
                const [uuidRes] = await db.promise().query(`SELECT UUID() as uuid`);
                secureId = uuidRes[0].uuid;
                await db.promise().query(
                    `INSERT INTO \`${geekSchema}\`.user_secure_id (user_id, secure_id) VALUES (?, ?)`,
                    [existingUser.user_id, secureId]
                );
            }

            if (currentStatus === 3) {
                await db.promise().query(
                    `UPDATE \`${geekSchema}\`.users SET status_id = 1 WHERE user_id = ?`,
                    [existingUser.user_id]
                );
                currentStatus = 1;
            }

            let userAvatar = existingUser.avatar;
            if ((!userAvatar || userAvatar === 'default-avatar.webp' || userAvatar === '') && googlePicture) {
                await db.promise().query(
                    `UPDATE \`${geekSchema}\`.users SET avatar = ? WHERE user_id = ?`,
                    [googlePicture, existingUser.user_id]
                );
                userAvatar = googlePicture;
            }

            const [profileRows] = await db.promise().query(
                `SELECT u.* 
                 FROM \`${geekSchema}\`.users u 
                 WHERE u.user_id = ? LIMIT 1`,
                [existingUser.user_id]
            );
            let hasPersonalData = false;
            if (profileRows && profileRows.length > 0) {
                hasPersonalData = checkUserProfileCompleteness(profileRows[0]);
            }

            await usersModel.signIn([secureId, langId]);
            await syncRetosUser(secureId, { email, username: existingUser.username, firstName: existingUser.first_name, lastName: existingUser.last_name, avatar: userAvatar || googlePicture });

            userData = {
                avatar: userAvatar || googlePicture || 'default-avatar.webp',
                documentId: existingUser.document_id || '',
                email: email,
                id: secureId,
                name: existingUser.first_name || existingUser.username,
                username: existingUser.username,
                userStatusId: currentStatus,
                needsPersonalData: !hasPersonalData
            };

        } else {
            // 2. Nuevo usuario -> auto-registro
            let baseUsername = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').toLowerCase().substring(0, 18);
            if (!baseUsername || baseUsername.length < 3) baseUsername = 'user';
            let finalUsername = baseUsername;
            let counter = 1;

            while (true) {
                const [existing] = await db.promise().query(
                    `SELECT user_id FROM \`${geekSchema}\`.users WHERE username = ? LIMIT 1`,
                    [finalUsername]
                );
                if (existing.length === 0) break;
                finalUsername = `${baseUsername.substring(0, 14)}${Math.floor(100 + Math.random() * 900)}`;
                counter++;
                if (counter > 10) {
                    finalUsername = `${baseUsername.substring(0, 10)}${Date.now().toString().slice(-6)}`;
                    break;
                }
            }

            const [insertRes] = await db.promise().query(
                `INSERT INTO \`${geekSchema}\`.users 
                 (email, username, first_name, last_name, avatar, system_id_referred, status_id) 
                 VALUES (?, ?, ?, ?, ?, 1, 1)`,
                [email, finalUsername, firstName, lastName, googlePicture || 'default-avatar.webp']
            );
            const newUserId = insertRes.insertId;

            const [uuidRes] = await db.promise().query(`SELECT UUID() as uuid`);
            secureId = uuidRes[0].uuid;

            await db.promise().query(
                `INSERT INTO \`${geekSchema}\`.user_secure_id (user_id, secure_id) VALUES (?, ?)`,
                [newUserId, secureId]
            );

            await usersModel.signIn([secureId, langId]);
            await syncRetosUser(secureId, { email, username: finalUsername, firstName, lastName, avatar: googlePicture });

            userData = {
                avatar: googlePicture || 'default-avatar.webp',
                documentId: '',
                email: email,
                id: secureId,
                name: firstName || finalUsername,
                username: finalUsername,
                userStatusId: 1,
                isNewUser: true,
                needsPersonalData: true
            };
        }

        return res.send({
            message: langData.signIn?.success || 'Bienvenid@, pronto será redireccionad@',
            status: 'success',
            statusCode: 1,
            userData: userData,
            needsPersonalData: userData.needsPersonalData
        });

    } catch (err) {
        console.error('Error in /google-sign-in:', err);
        return res.send({
            message: 'Error interno del servidor al autenticar con Google',
            status: 'error',
            statusCode: 0
        });
    }
});

router.post('/sign-up', async function (req, res, next) {

    let email = req.query.email ? String(req.query.email).trim() : '';
    let langId = req.query.langId || 'esp';
    let username = req.query.username ? String(req.query.username).trim().toLowerCase() : '';
    const langData = langs(langId);

    // 1. Validación preventiva de sintaxis, typos y registros DNS MX antes de continuar
    const emailValidation = await validateEmailDomain(email);
    if (!emailValidation.valid) {
        return res.send({
            avatar: null,
            message: emailValidation.message,
            status: 'error',
            statusCode: 5,
            reason: emailValidation.reason,
            suggestedEmail: emailValidation.suggestedEmail || null,
            userId: null,
            username: null,
            userStatusId: null
        });
    }

    try {
        const geekSchema = process.env.DB_USER_GEEK_SCHEMA || 'geekst';

        // 2. Verificar si el correo o nombre de usuario ya existen en geekst.users (sin crear cuenta aún)
        const [existingEmailRows] = await db.promise().query(
            `SELECT user_id FROM \`${geekSchema}\`.users WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) LIMIT 1`,
            [email]
        );
        if (existingEmailRows && existingEmailRows.length > 0) {
            return res.send({
                avatar: null,
                message: langData.signUp.error.alreadyRegisteredEmail,
                status: 'error',
                statusCode: 2,
                userId: null,
                username: null,
                userStatusId: null
            });
        }

        const [existingUserRows] = await db.promise().query(
            `SELECT user_id FROM \`${geekSchema}\`.users WHERE LOWER(TRIM(username)) = LOWER(TRIM(?)) LIMIT 1`,
            [username]
        );
        if (existingUserRows && existingUserRows.length > 0) {
            return res.send({
                avatar: null,
                message: langData.signUp.warning.alreadyRegisteredUsername,
                status: 'warning',
                statusCode: 3,
                userId: null,
                username: null,
                userStatusId: null
            });
        }

        // 3. Crear pre-registro temporal (NO se crea el usuario en geekst.users todavía)
        await ensurePendingRegistrationsTable();
        await db.promise().query(
            `DELETE FROM pending_user_registrations WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) OR expires_at < NOW()`,
            [email]
        );

        const activationCode = String(Math.floor(100000 + Math.random() * 900000));
        const [pendingInsert] = await db.promise().query(
            `INSERT INTO pending_user_registrations (email, username, activation_code, lang_id, expires_at) 
             VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))`,
            [email, username, activationCode, String(langId)]
        );
        const pendingRegId = pendingInsert.insertId;

        // 4. Si el correo estaba en Suppressions de Mailtrap por buzón lleno, reactivarlo automáticamente antes de enviar
        await reactivateIfMailboxFull(email, db.promise());

        // 5. Registrar seguimiento de entrega en user_access_code_deliveries
        let deliveryId = null;
        try {
            const [delivInsert] = await db.promise().query(
                "INSERT INTO user_access_code_deliveries (email, delivery_status) VALUES (?, 'PENDING')",
                [email]
            );
            deliveryId = delivInsert.insertId;
        } catch (trackErr) {
            console.error('[DELIVERY TRACK] Error insertando registro PENDING en sign-up:', trackErr.message);
        }

        // 6. Enviar correo de activación vía Mailtrap
        const mailRs = await mail.newUserAccount({
            activationCode: activationCode,
            email: email,
            langId: langId
        });

        if (mailRs.statusCode === 4) {
            await db.promise().query('DELETE FROM pending_user_registrations WHERE id = ?', [pendingRegId]);
            return res.send({
                avatar: null,
                message: mailRs.message,
                status: mailRs.status,
                statusCode: mailRs.statusCode,
                userId: null,
                username: null,
                userStatusId: null
            });
        }

        // 6. Esperar respuesta del webhook de Mailtrap antes de avanzar
        const isSandbox = String(process.env.MAIL_HOST || '').toLowerCase().includes('sandbox');
        const configuredWait = parseInt(process.env.SIGNUP_WEBHOOK_WAIT_MS, 10);
        const maxWaitMs = !isNaN(configuredWait) ? configuredWait : (isSandbox ? 5000 : 12000);

        const webhookOutcome = await waitForDeliveryWebhook(deliveryId, maxWaitMs, 1000);

        if (webhookOutcome.deliveryStatus === 'EMAIL_NOT_FOUND') {
            await db.promise().query('DELETE FROM pending_user_registrations WHERE id = ?', [pendingRegId]);
            return res.send({
                avatar: null,
                deliveryStatus: 'EMAIL_NOT_FOUND',
                message: 'El correo electrónico no existe o no puede recibir mensajes. Por favor verifica tu dirección e intenta nuevamente.',
                status: 'error',
                statusCode: 6,
                userId: null,
                username: null,
                userStatusId: null
            });
        }

        if (webhookOutcome.deliveryStatus === 'MAILBOX_FULL') {
            await db.promise().query('DELETE FROM pending_user_registrations WHERE id = ?', [pendingRegId]);
            return res.send({
                avatar: null,
                deliveryStatus: 'MAILBOX_FULL',
                message: 'Tu bandeja de correo está llena y no puede recibir mensajes. Por favor libera espacio e intenta registrarte nuevamente.',
                status: 'warning',
                statusCode: 7,
                userId: null,
                username: null,
                userStatusId: null
            });
        }

        // Entregado o aún en tránsito: avanzar a la pantalla del código de activación
        // (La cuenta definitiva solo se creará cuando el usuario ingrese el código correcto)
        return res.send({
            avatar: null,
            deliveryStatus: webhookOutcome.deliveryStatus,
            email: email,
            message: langData.signUp.success,
            pendingRegistration: true,
            status: 'success',
            statusCode: 1,
            userId: null,
            username: username,
            userStatusId: 3
        });

    } catch (error) {
        console.error('[SIGN-UP PRE-REG ERROR]:', error);
        return res.status(500).send({
            avatar: null,
            message: langData.signUp.error.other,
            status: 'error',
            statusCode: 0,
            userId: null,
            username: null,
            userStatusId: null
        });
    }

});

router.post('/update-user-data', async function (req, res, next) {

    const payload = Object.keys(req.body || {}).length > 0 ? req.body : req.query;
    const email = payload.email;
    const langId = payload.langId;
    const userId = payload.userId;

    let params = {
        userId: payload.userId,
        firstName: payload.firstName,
        middleName: payload.middleName,
        lastName: payload.lastName,
        secondLastName: payload.secondLastName,
        nickname: payload.nickname,
        documentTypeId: payload.documentTypeId,
        document: payload.document,
        birthday: payload.birthday,
        genderId: payload.genderId,
        bloodTypeId: payload.bloodTypeId,
        countryPhoneCode: payload.countryPhoneCode,
        phoneNumber: payload.phoneNumber,
        countryEmergencyPhoneCode: payload.countryEmergencyPhoneCode,
        emergencyPhoneNumber: payload.emergencyPhoneNumber,
        medicalCondition: payload.medicalCondition,
        langId: langId
    };

    const langData = langs(langId);
    var message = "";
    var status = "";
    var statusCode = 0;
    var savedAvatarPath = null;

    axios.post(process.env.API_GEEKST + '/users/update-user-data', null, { params: params })
        .then(async function (rs) {

            status = rs.data.response.status;
            statusCode = rs.data.response.statusCode;

            if (rs.data.response.statusCode === 0) {

                message = langData.updateUserData.error.userDoesntExist;

            } else if (rs.data.response.statusCode === 1) {

                // Actualizar inmediatamente en retos.users localmente
                try {
                    const dbConn = require('../config/database.js').promise();
                    await dbConn.query(
                        `UPDATE users SET
                            first_name = COALESCE(?, first_name),
                            middle_name = ?,
                            last_name = COALESCE(?, last_name),
                            second_last_name = ?,
                            nickname = ?,
                            document_type_id = COALESCE(?, document_type_id),
                            document_id = COALESCE(?, document_id),
                            birthday = COALESCE(?, birthday),
                            gender_id = COALESCE(?, gender_id),
                            blood_type_id = COALESCE(?, blood_type_id),
                            country_phone_code = COALESCE(?, country_phone_code),
                            phone_number = COALESCE(?, phone_number),
                            country_emergency_phone_code = COALESCE(?, country_emergency_phone_code),
                            emergency_phone_number = COALESCE(?, emergency_phone_number),
                            medical_condition = COALESCE(?, medical_condition)
                         WHERE geek_user_id = ? OR user_id = ?`,
                        [
                            payload.firstName, payload.middleName || null,
                            payload.lastName, payload.secondLastName || null,
                            payload.nickname !== undefined ? payload.nickname : null,
                            payload.documentTypeId, payload.document,
                            payload.birthday || null, payload.genderId || null,
                            payload.bloodTypeId || null, payload.countryPhoneCode,
                            payload.phoneNumber, payload.countryEmergencyPhoneCode,
                            payload.emergencyPhoneNumber, payload.medicalCondition || null,
                            userId, userId
                        ]
                    );
                } catch (localUpdateErr) {
                    console.error('Error actualizando retos.users local:', localUpdateErr);
                }

                // Procesar avatar si fue enviado en el formulario: delegar centralizadamente a api-users
                if (req.files && (req.files.avatar || req.files.photo || req.files.image)) {
                    try {
                        const avatarFile = req.files.avatar || req.files.photo || req.files.image;
                        const fd = new FormData();
                        const blob = new Blob([avatarFile.data], { type: avatarFile.mimetype || 'application/octet-stream' });
                        fd.append('avatar', blob, avatarFile.name || 'avatar.jpg');
                        fd.append('userId', userId);

                        const uploadUrl = `${process.env.API_GEEKST || 'http://localhost:3001'}/users/upload-avatar`;
                        const uploadRs = await axios.post(uploadUrl, fd);

                        if (uploadRs.data && uploadRs.data.avatar) {
                            savedAvatarPath = uploadRs.data.avatar;
                        }
                    } catch (avatarErr) {
                        console.error('Error enviando avatar a api-users desde api-retos:', avatarErr.response?.data || avatarErr.message);
                    }
                }

                let emailParams = { email: email, langId: langId };
                let mailRs = await mail.updateUserData(emailParams);

                if (mailRs.statusCode === 4) {

                    message = mailRs.message;
                    status = mailRs.status;
                    statusCode = mailRs.statusCode;

                } else {

                    message = langData.updateUserData.success;

                }

            } else if (rs.data.response.statusCode === 2) {

                message = langData.updateUserData.error.userInactive;

            } else if (rs.data.response.statusCode === 3) {

                message = langData.updateUserData.error.pendingVerification;

            } else if (rs.data.response.statusCode === 5) {

                let existingEmail = null;
                try {
                    const dbConn = require('../config/database.js').promise();
                    const geekSchema = process.env.DB_USER_GEEK_SCHEMA || 'geekst';
                    const [existingUsers] = await dbConn.query(
                        `SELECT u.email FROM ${geekSchema}.users u
                         LEFT JOIN ${geekSchema}.user_secure_id usi ON usi.user_id = u.user_id
                         WHERE u.document_id = ? AND u.document_type_id = ? AND u.user_id != ? AND (usi.secure_id IS NULL OR usi.secure_id != ?)
                         LIMIT 1`,
                        [payload.document, payload.documentTypeId, userId, userId]
                    );
                    if (existingUsers && existingUsers.length > 0 && existingUsers[0].email) {
                        existingEmail = existingUsers[0].email;
                    }
                } catch (findErr) {
                    console.error('Error buscando email de usuario con documento existente en api-retos:', findErr);
                }

                if (existingEmail) {
                    message = `El número de documento ya se encuentra registrado con el correo ${existingEmail}. Si ya posees una cuenta, por favor inicia sesión con dicho correo.`;
                } else if (rs.data.response && rs.data.response.message && rs.data.response.message.includes('@')) {
                    message = rs.data.response.message;
                } else {
                    message = langData.updateUserData.error.documentExists || rs.data.response.message || 'El número de documento ya se encuentra registrado con otro usuario.';
                }

            } else {

                message = langData.updateUserData.error.other;

            };

            res.send({
                avatar: savedAvatarPath,
                message: message,
                status: status,
                statusCode: statusCode
            });

        })
        .catch(function (error) {

            console.log(error);
            res.send(error);

        });

});

router.get('/get-user-region', async function (req, res, next) {

    let params = { userId: req.query.userId };

    axios.get(process.env.API_GEEKST + '/users/get-user-region', { params: params })
        .then(async function (rs) {

            res.send(rs.data);

        })
        .catch(function (error) {

            console.log("<-- ERROR -->");
            console.log(error);
            res.send(error);

        });

});

router.post('/cron/send-birthday-emails', async function (req, res, next) {
    try {
        const { runBirthdayEmails } = require('../scripts/send-birthday-emails');
        const options = {
            dryRun: req.body?.dryRun === true || req.query?.dryRun === 'true',
            force: req.body?.force === true || req.query?.force === 'true',
            targetDate: req.body?.targetDate || req.query?.targetDate || null,
            testEmail: req.body?.testEmail || req.query?.testEmail || null,
            limit: req.body?.limit || req.query?.limit || null
        };

        const result = await runBirthdayEmails(options);
        res.status(200).json({
            status: "success",
            message: "Proceso de cumpleaños ejecutado exitosamente",
            data: result
        });
    } catch (error) {
        console.error("Error al ejecutar cron de cumpleaños vía endpoint:", error);
        res.status(500).json({
            status: "error",
            message: error.message || "Error al ejecutar el proceso de cumpleaños",
            error: error
        });
    }
});

router.get('/cron/birthday-logs', async function (req, res, next) {
    try {
        const year = req.query.year ? parseInt(req.query.year, 10) : null;
        const limit = req.query.limit ? parseInt(req.query.limit, 10) : 50;
        const logs = await usersModel.getBirthdayEmailLogs({ year, limit });
        res.status(200).json({
            status: "success",
            data: logs
        });
    } catch (error) {
        res.status(500).json({
            status: "error",
            message: error.message || "Error al obtener historial de correos de cumpleaños",
            error: error
        });
    }
});

/**
 * Webhook de sincronización recibido desde api-users
 * Actualiza los datos del usuario localmente en retos.users
 */
router.post('/sync-profile', async function (req, res, next) {
    try {
        const expectedSecret = process.env.WEBHOOK_SECRET || 'Clickear.2026';
        const incomingSecret = req.headers['x-webhook-secret'];
        if (expectedSecret && incomingSecret && incomingSecret !== expectedSecret) {
            return res.status(403).send({ status: 'error', message: 'Firma o secreto inválido' });
        }

        const { geekUserId, data } = req.body;
        if (!geekUserId || !data) {
            return res.status(400).send({ status: 'error', message: 'Payload de sincronización incompleto' });
        }

        const dbConn = require('../config/database.js').promise();

        // 1. Verificar si el usuario existe en retos.users por geek_user_id o por email
        const [existing] = await dbConn.query(
            `SELECT user_id FROM users WHERE geek_user_id = ? OR (email IS NOT NULL AND LOWER(TRIM(email)) = ?) LIMIT 1`,
            [geekUserId, (data.email || '').toLowerCase().trim()]
        );

        if (existing && existing.length > 0) {
            const localUserId = existing[0].user_id;

            const fields = [];
            const values = [];

            if (data.first_name !== undefined) { fields.push('first_name = ?'); values.push(data.first_name); }
            if (data.middle_name !== undefined) { fields.push('middle_name = ?'); values.push(data.middle_name); }
            if (data.last_name !== undefined) { fields.push('last_name = ?'); values.push(data.last_name); }
            if (data.second_last_name !== undefined) { fields.push('second_last_name = ?'); values.push(data.second_last_name); }
            if (data.email) { fields.push('email = ?'); values.push(data.email); }
            if (data.username) { fields.push('username = ?'); values.push(data.username); }
            if (data.nickname !== undefined) { fields.push('nickname = ?'); values.push(data.nickname); }
            if (data.document_type_id !== undefined) { fields.push('document_type_id = ?'); values.push(data.document_type_id); }
            if (data.document_id !== undefined) { fields.push('document_id = ?'); values.push(data.document_id); }
            if (data.birthday) { fields.push('birthday = ?'); values.push(data.birthday); }
            if (data.gender_id !== undefined) { fields.push('gender_id = ?'); values.push(data.gender_id); }
            if (data.blood_type_id !== undefined) { fields.push('blood_type_id = ?'); values.push(data.blood_type_id); }
            if (data.country_phone_code !== undefined) { fields.push('country_phone_code = ?'); values.push(data.country_phone_code); }
            if (data.phone_number !== undefined) { fields.push('phone_number = ?'); values.push(data.phone_number); }
            if (data.country_emergency_phone_code !== undefined) { fields.push('country_emergency_phone_code = ?'); values.push(data.country_emergency_phone_code); }
            if (data.emergency_phone_number !== undefined) { fields.push('emergency_phone_number = ?'); values.push(data.emergency_phone_number); }
            if (data.medical_condition !== undefined) { fields.push('medical_condition = ?'); values.push(data.medical_condition); }
            if (data.region_id !== undefined) { fields.push('region_id = ?'); values.push(data.region_id); }
            if (data.locality !== undefined) { fields.push('locality = ?'); values.push(data.locality); }
            if (data.avatar) { fields.push('avatar = ?'); values.push(data.avatar); }
            if (geekUserId) { fields.push('geek_user_id = ?'); values.push(geekUserId); }

            if (fields.length > 0) {
                values.push(localUserId);
                await dbConn.query(`UPDATE users SET ${fields.join(', ')} WHERE user_id = ?`, values);
            }

            console.log(`[WEBHOOK SYNC RETOS] Usuario actualizado localmente: user_id ${localUserId} (${geekUserId})`);
            return res.send({ status: 'success', message: 'Usuario sincronizado exitosamente en retos' });
        } else {
            console.log(`[WEBHOOK SYNC RETOS] Usuario ${geekUserId} aún no registrado en retos (ignorado).`);
            return res.send({ status: 'ignored', message: 'Usuario no registrado en retos' });
        }
    } catch (error) {
        console.error('[WEBHOOK SYNC RETOS ERROR]:', error);
        return res.status(500).send({ status: 'error', message: error.message });
    }
});

module.exports = router;
