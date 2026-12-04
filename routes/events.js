var express = require('express');
const fs = require('fs').promises;
const path = require('path');
var router = express.Router();
var mail = require('../models/emails.js');
var eventsModel = require('../models/events.js');
var productsModel = require('../models/products.js');
var teamsModel = require('../models/teams.js');
var referralsModel = require('../models/referrals.js');
const axios = require('axios');
require('dotenv').config();

const langs = (lang) => {
    let code = (lang || 'esp').toLowerCase();
    if (code !== 'esp' && code !== 'eng') {
        code = 'esp';
    }
    try {
        return require('../langs/events/' + code + '.json');
    } catch (e) {
        return {};
    }
}

router.get('/active-events', async function (req, res, next) {
    try {
        let langId = (req.query.langId || 'esp').toLowerCase();
        if (langId !== 'esp' && langId !== 'eng') langId = 'esp';
        const langData = langs(langId);

        let params = [langId];
        let data = await eventsModel.activeEvents(params);
        res.send(data);
    } catch (err) {
        next(err);
    }
});

router.get('/check-point', async function (req, res, next) {

    let checkPointId = req.query.checkPointId;
    let eventEditionId = req.query.eventEditionId;
    let langId = req.query.langId;
    let userId = req.query.userId;
    const langData = langs(langId);

    let params = [eventEditionId, userId, checkPointId, langId];
    let data = await eventsModel.checkPoint(params);

    res.render('checkPoint', { name: data.fullname, documentId: data.document_id, enrollNumber: data.enroll_number, title: 'Checkpoint' });

});

router.get('/event-additional-accessories', async function (req, res, next) {

    let langId = req.query.langId;
    let eventEditionId = req.query.eventEditionId;
    const langData = langs(langId);

    let params = [eventEditionId, langId];
    let data = await eventsModel.eventAdditionalAccessories(params);
    res.send(data);

});

router.get('/event-data-for-storage', async function (req, res, next) {

    let langId = req.query.langId;
    let slug = req.query.slug;
    let eventEditionId = req.query.eventEditionId || null;
    const langData = langs(langId);

    let params = [slug, langId, eventEditionId];
    let data = await eventsModel.eventDataForStorage(params);
    res.send(data);

});

router.get('/event-detail', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let eventId = req.query.eventId;
    let langId = req.query.langId;
    const langData = langs(langId);

    let params = [eventId, eventEditionId, langId];
    let data = await eventsModel.eventDetail(params);
    res.send(data);

});

router.get('/event-edition-paymethods', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let langId = req.query.langId;
    const langData = langs(langId);

    let params = [langId, eventEditionId];
    let data = await eventsModel.eventEditionPaymethods(params);
    res.send(data);

});

router.get('/event-edition-paymethod-detail', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let langId = req.query.langId;
    const langData = langs(langId);
    let paymentMethodId = req.query.paymentMethodId;

    let params = [eventEditionId, langId, paymentMethodId];
    let data = await eventsModel.eventEditionPaymethodDetail(params);
    res.send(data);

});

router.get('/event-modalities', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let eventId = req.query.eventId;
    let langId = req.query.langId;
    const langData = langs(langId);

    let params = [eventEditionId, langId];
    let data = await eventsModel.eventModalities(params);
    res.send(data);

});

router.get('/event-modality-kits', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let langId = req.query.langId;
    let typeEventModeId = req.query.typeEventModeId;
    const langData = langs(langId);

    let params = [eventEditionId, typeEventModeId, langId];
    let data = await eventsModel.eventModalityKits(params);
    res.send(data);

});

router.get('/event-participants-list', async function (req, res, next) {

    try {

        let eventEditionId = req.query.eventEditionId;
        let eventEditionTypeId = parseInt(req.query.eventEditionTypeId);
        let langId = req.query.langId;
        let userId = req.query.userId;
        const langData = langs(langId);

        var checkPermission = await eventsModel.checkPermissionSeeParticipantsList([eventEditionId, userId, langId]);

        if (checkPermission && checkPermission.response && checkPermission.response.seeParticipants === 1) {

            let params = [eventEditionId];
            var paginatedListing = [];
            var noPaginatedListing = [];

            if (eventEditionTypeId === 1) { // Evento pago

                paginatedListing = await eventsModel.payEventParticipantsList(params); // Se pagina
                noPaginatedListing = await eventsModel.payEventParticipantsList(params); // Sin paginar

            } else { // Evento gratuito (tipo 2/3) o recaudación de fondos

                paginatedListing = await eventsModel.donationEventParticipantsList(params); // Se pagina
                noPaginatedListing = await eventsModel.donationEventParticipantsList(params); // Sin paginar

            }

            let accessories = await eventsModel.getEditionAccessoriesList(eventEditionId);
            let purchasedMap = await eventsModel.getEventEditionPurchasedAccessoriesMap(eventEditionId);

            const attachAccessoriesToParticipants = (list) => {

                if (!Array.isArray(list)) return [];

                return list.map(p => {

                    const pObj = { ...p };

                    const enrolledAccMap = (p.enrolled_user_id && purchasedMap[`enrolled_${p.enrolled_user_id}`]) || {};
                    const userAccMap = (p.enrolled_user_db_id && purchasedMap[`user_${p.enrolled_user_db_id}`]) || {};

                    accessories.forEach(acc => {
                        const qtyEnrolled = enrolledAccMap[acc.product_id] || 0;
                        const qtyUser = userAccMap[acc.product_id] || 0;
                        pObj[acc.title] = qtyEnrolled + qtyUser;
                    });

                    return pObj;

                });

            };

            paginatedListing = attachAccessoriesToParticipants(paginatedListing);
            noPaginatedListing = attachAccessoriesToParticipants(noPaginatedListing);

            res.send({
                response: {
                    accessories: accessories,
                    paginatedListing: paginatedListing,
                    noPaginatedListing: noPaginatedListing,
                    status: "success",
                    statusCode: 1
                }
            });

        } else {

            res.send({
                response: {
                    message: "No tienes permisos para ver esta información",
                    status: "error",
                    statusCode: 1
                }
            });

        }

    } catch (error) {

        console.error("Error in /event-participants-list:", error);
        res.status(500).send({
            response: {
                message: "Error al cargar el listado de participantes",
                status: "error",
                statusCode: 0
            }
        });

    }

});

router.get('/kit-items', async function (req, res, next) {

    let langId = req.query.langId;
    let kitId = req.query.kitId;
    const langData = langs(langId);

    let params = [kitId, langId];
    let data = await eventsModel.kitItems(params);
    res.send(data);

});

router.get('/kit-items-exchange', async function (req, res, next) {

    let kitId = req.query.kitId;
    let langId = req.query.langId;
    const langData = langs(langId);

    let params = [kitId, langId];
    let data = await eventsModel.kitItemsExchange(params);
    res.send(data);

});

router.post('/user-enroll', async function (req, res, next) {

    const cleanStr = (val) => {
        if (val === undefined || val === null || val === 'null' || val === 'undefined') return '';
        return String(val).trim();
    };

    const cleanNum = (val) => {
        if (val === undefined || val === null || val === 'null' || val === 'undefined' || val === '') return null;
        const n = Number(val);
        return isNaN(n) ? null : n;
    };

    let editionId = cleanNum(req.body.editionId);
    let kitAttrs = req.body.kitAttrs || '[]';
    let kitId = cleanNum(req.body.kitId);
    let langId = cleanStr(req.body.langId) || 'esp';
    let locality = cleanStr(req.body.locality);
    let modalityId = cleanNum(req.body.modalityId);
    let operationNumber = cleanStr(req.body.operationNumber);
    let paymentDay = cleanStr(req.body.paymentDay) || new Date().toISOString().slice(0, 10);
    let paymentInstallments = cleanNum(req.body.paymentInstallments) || cleanNum(req.body.payment_installments) || 1;
    let paymentMethodId = cleanNum(req.body.paymentMethodId) || 1;
    let regionId = cleanNum(req.body.regionId);
    let sportsTeamId = cleanNum(req.body.sportsTeamId);
    let userEmail = cleanStr(req.body.userEmail);
    let userId = cleanStr(req.body.userId);
    let userName = cleanStr(req.body.userName);
    let userLastName = cleanStr(req.body.userLastName);
    let voucherFile = (req.files) ? req.files.voucherFile : '';
    let fileExt = (req.files && voucherFile && voucherFile.name) ? (voucherFile.name.split('.').at(-1)) : '';
    let referralCode = cleanStr(req.body.referralCode);
    let applyReferralDiscount = (req.body.applyReferralDiscount === 'true' || req.body.applyReferralDiscount === true || req.body.applyReferralDiscount === '1');
    const langData = langs(langId);

    // Calcular descuento de saldo de referidos aplicable a la inscripción / cuota #1
    let plannedReferralDiscount = 0;
    let firstInstallmentBaseAmount = 0;
    let isFullyCoveredByReferrals = false;

    if (applyReferralDiscount && editionId && userId && kitId) {
        try {
            const dbConn = require('../config/database.js');
            const [kitRows] = await dbConn.promise().query(
                `SELECT eemk.price, COALESCE(eemk.payment_installments_config, ee.payment_installments_config) AS installments_config
                 FROM event_edition_mode_kit eemk
                 INNER JOIN event_edition ee ON ee.event_edition_id = ?
                 WHERE eemk.event_edition_mode_kit_id = ?
                 LIMIT 1`,
                [editionId, kitId]
            );
            if (kitRows && kitRows.length > 0 && Number(kitRows[0].price) > 0) {
                const breakdown = eventsModel.calculateInstallmentsBreakdown(
                    kitRows[0].price,
                    paymentInstallments,
                    kitRows[0].installments_config
                );
                firstInstallmentBaseAmount = (breakdown && breakdown.installments && breakdown.installments.length > 0)
                    ? Number(breakdown.installments[0].amount)
                    : Number(kitRows[0].price);

                const refSummary = await referralsModel.getUserReferralSummary(editionId, userId);
                if (refSummary && refSummary.enabled && refSummary.availableBalance > 0) {
                    plannedReferralDiscount = Math.round(Math.min(refSummary.availableBalance, firstInstallmentBaseAmount) * 100) / 100;
                    if (plannedReferralDiscount >= firstInstallmentBaseAmount && firstInstallmentBaseAmount > 0) {
                        isFullyCoveredByReferrals = true;
                        if (!operationNumber) {
                            operationNumber = `REFERIDOS-${Date.now().toString().slice(-6)}`;
                        }
                    }
                }
            }
        } catch (refCalcErr) {
            console.error('[REFERRALS] Error calculando descuento en /user-enroll:', refCalcErr.message);
        }
    }

    let selectedAccessories = [];
    if (req.body.selectedAccessories) {

        try {

            selectedAccessories = typeof req.body.selectedAccessories === 'string'
                ? JSON.parse(req.body.selectedAccessories)
                : req.body.selectedAccessories;

        } catch (e) {

            selectedAccessories = [];

        }

    }

    var params = [userId, editionId, kitId, modalityId, operationNumber, paymentDay, paymentMethodId, langId, kitAttrs, fileExt, sportsTeamId, paymentInstallments];
    let data = await eventsModel.userEnroll(params);

    if (data.response.status === "success") {

        // Guardar y comprimir el voucher de pago en la estructura:
        // images/events/event-<<numero del evento>>/edition-<<numero de la edicion>>/enrollments/<<enrollment number>>/
        let savedVoucherBuffer = null;
        const enrollNumber = data.response.enrollData ? data.response.enrollData.enrollNumber : null;
        const voucherName = data.response.enrollData ? data.response.enrollData.voucherName : null;

        if (voucherFile && voucherName && enrollNumber) {
            try {
                const fsSync = require('fs');
                const dbConn = require('../config/database.js');

                let eventId = null;
                const [editionRows] = await dbConn.promise().query('SELECT event_id FROM event_edition WHERE event_edition_id = ? LIMIT 1', [editionId]);
                if (editionRows && editionRows.length > 0) {
                    eventId = editionRows[0].event_id;
                }

                if (eventId) {
                    const targetDir = path.resolve(__dirname, `../public/images/events/event-${eventId}/edition-${editionId}/enrollments/${enrollNumber}`);
                    if (!fsSync.existsSync(targetDir)) {
                        fsSync.mkdirSync(targetDir, { recursive: true });
                    }

                    const targetFilePath = path.join(targetDir, voucherName);
                    await voucherFile.mv(targetFilePath);

                    // Si es una imagen (jpg, jpeg, png), comprimir para reducir su peso
                    const ext = path.extname(voucherName).toLowerCase();
                    if (['.jpg', '.jpeg', '.png'].includes(ext)) {
                        try {
                            const { Jimp } = require('jimp');
                            const img = await Jimp.read(targetFilePath);
                            if (img) {
                                if (img.bitmap && (img.bitmap.width > 1200 || img.bitmap.height > 1200)) {
                                    img.scaleToFit({ w: 1200, h: 1200 });
                                }
                                await img.write(targetFilePath, { quality: 78 });
                            }
                        } catch (compressErr) {
                            console.warn("Advertencia al comprimir voucher con Jimp (se conserva original):", compressErr.message);
                        }
                    }

                    if (fsSync.existsSync(targetFilePath)) {
                        savedVoucherBuffer = fsSync.readFileSync(targetFilePath);
                    }
                }
            } catch (saveVoucherErr) {
                console.error("Error guardando comprobante de pago:", saveVoucherErr);
            }
        }

        // Registrar aceptación de términos y condiciones de la edición
        const acceptedTerms = req.body.acceptedTerms || [];
        const enrolledUserId = data.response.enrollData ? data.response.enrollData.eventEditionEnrolledUserId : null;
        if (enrolledUserId) {
            try {
                const clientIp = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || req.ip;
                const userAgent = req.headers['user-agent'] || '';
                await eventsModel.recordAcceptedTerms(enrolledUserId, editionId, acceptedTerms, userId, clientIp, userAgent);
            } catch (termsErr) {
                console.error("Error registrando términos aceptados:", termsErr);
            }

            // Canjear saldo de referidos si el participante aplicó descuento en su inscripción
            if (plannedReferralDiscount > 0) {
                try {
                    const redeemed = await referralsModel.redeemReferralBalance({
                        eventEditionId: editionId,
                        userId: userId,
                        enrolledUserId: enrolledUserId,
                        installmentNumber: 1,
                        requestedAmount: plannedReferralDiscount,
                        redemptionType: 'ENROLLMENT'
                    });
                    if (redeemed && redeemed.applied > 0) {
                        data.response.referralDiscountApplied = redeemed.applied;
                        const netPaid = Math.max(0, Math.round((firstInstallmentBaseAmount - redeemed.applied) * 100) / 100);
                        const dbConn = require('../config/database.js');
                        await dbConn.promise().query(
                            `UPDATE event_edition_reported_payment
                             SET amount = ?
                             WHERE event_edition_enrolled_user_id = ?
                               AND COALESCE(installment_number, 1) = 1
                             ORDER BY event_edition_reported_payment_id DESC
                             LIMIT 1`,
                            [netPaid, enrolledUserId]
                        );
                    }
                } catch (redeemErr) {
                    console.error('[REFERRALS] Error canjeando saldo en inscripción:', redeemErr.message);
                }
            }

            // Acreditar automáticamente recompensa al referente si se inscribió con un enlace ?ref=...
            if (referralCode) {
                try {
                    const refResult = await referralsModel.recordReferralOnEnrollment({
                        eventEditionId: editionId,
                        refCode: referralCode,
                        referredUserId: userId,
                        referredEnrolledUserId: enrolledUserId
                    });
                    data.response.referralAccredited = refResult;
                } catch (refErr) {
                    console.error('[REFERRALS] Error registrando referido:', refErr.message);
                }
            }
        }

        if (sportsTeamId) {
            try {
                await teamsModel.handleUserTeamJoinRequest(userId, sportsTeamId, langId);
            } catch (teamErr) {
                console.error("Error processing team join request email:", teamErr);
            }
        }

        if (selectedAccessories && selectedAccessories.length > 0) {

            const totalAccessoriesAmount = selectedAccessories.reduce((sum, acc) => {
                const itemPrice = parseFloat(acc.price !== undefined && acc.price !== null ? acc.price : (acc.unit_price || acc.unitPrice || 0));
                const itemQty = parseInt(acc.quantity || acc.qty || 1);
                const itemSubtotal = (acc.subtotal !== undefined && acc.subtotal !== null && !isNaN(parseFloat(acc.subtotal)))
                    ? parseFloat(acc.subtotal)
                    : itemPrice * itemQty;
                return sum + itemSubtotal;
            }, 0);

            let accessoryCurrencyId = selectedAccessories[0].currencyId || selectedAccessories[0].currency_id || selectedAccessories[0].default_currency_id || null;

            if (!accessoryCurrencyId) {
                const firstProductId = selectedAccessories[0].productId || selectedAccessories[0].product_id || selectedAccessories[0].id;
                if (firstProductId) {
                    accessoryCurrencyId = await productsModel.getProductDefaultCurrencyId(firstProductId);
                }
            }

            const orderData = {
                userId: userId,
                eventEditionId: editionId,
                eventEditionEnrolledUserId: data.response.enrollData ? data.response.enrollData.eventEditionEnrolledUserId : null,
                totalAmount: totalAccessoriesAmount,
                currencyId: accessoryCurrencyId || 1,
                operationNumber: operationNumber,
                paymentDate: paymentDay,
                voucherFile: data.response.enrollData ? data.response.enrollData.voucherName : '',
                items: selectedAccessories
            };

            try {

                await productsModel.createOrderFromEnrollment(orderData);

            } catch (orderErr) {

                console.log("Error al crear la orden de compra:", orderErr);

            }

            try {

                const productIds = selectedAccessories.map(acc => acc.productId || acc.product_id || acc.id).filter(Boolean);

                if (productIds.length > 0) {

                    const contactsInfo = await productsModel.getProductsSupplierContacts(productIds);

                    const supplierMap = {};
                    contactsInfo.forEach(row => {

                        if (!supplierMap[row.supplier_id]) {

                            supplierMap[row.supplier_id] = {
                                supplierName: row.supplier_name,
                                contacts: [],
                                items: []
                            };

                        }

                        if (row.contact_email && !supplierMap[row.supplier_id].contacts.some(c => c.email === row.contact_email)) {

                            supplierMap[row.supplier_id].contacts.push({
                                name: row.contact_name,
                                email: row.contact_email
                            });

                        }

                    });

                    selectedAccessories.forEach(acc => {

                        const pid = acc.productId || acc.product_id || acc.id;
                        const match = contactsInfo.find(c => Number(c.product_id) === Number(pid));

                        if (match && supplierMap[match.supplier_id]) {
                            supplierMap[match.supplier_id].items.push(acc);
                        }

                    });

                    for (const supplierId in supplierMap) {

                        const sGroup = supplierMap[supplierId];

                        if (sGroup.contacts.length > 0 && sGroup.items.length > 0) {

                            const supplierEmails = sGroup.contacts.map(c => c.email).join(', ');
                            await mail.supplierSaleNotification({
                                email: supplierEmails,
                                contactName: sGroup.contacts.map(c => c.name).join(', '),
                                supplierName: sGroup.supplierName,
                                userName: userName,
                                userLastName: userLastName,
                                userEmail: userEmail,
                                enrollNumber: data.response.enrollData ? data.response.enrollData.enrollNumber : '',
                                eventTitle: data.response.enrollData ? data.response.enrollData.eventTitle : '',
                                items: sGroup.items,
                                langId: langId
                            });

                        }

                    }

                }

            } catch (supplierEmailErr) {

                console.log("Error al notificar a los proveedores:", supplierEmailErr);

            }
        }

        let enrolledInfo = null;
        try {
            enrolledInfo = await eventsModel.userEnrolled([editionId, userId, langId]);
        } catch (e) {
            console.error("Error fetching enrolledInfo:", e);
        }
        let numInstallments = parseInt(paymentInstallments) || 1;
        let calcInstallmentAmount = null;
        let installmentsBreakdown = (enrolledInfo && enrolledInfo.installments_breakdown) ? enrolledInfo.installments_breakdown : [];
        let hasCustomInstallments = (enrolledInfo && enrolledInfo.has_custom_installments) ? true : false;

        if (enrolledInfo && enrolledInfo.kit_price && numInstallments > 0) {
            if (installmentsBreakdown && installmentsBreakdown.length > 0) {
                calcInstallmentAmount = installmentsBreakdown[0].formattedAmount;
            } else {
                calcInstallmentAmount = (parseFloat(enrolledInfo.kit_price) / numInstallments).toFixed(2);
            }
        }

        try {

            var toEmails = (data.response.contacts && Array.isArray(data.response.contacts))
                ? data.response.contacts.map(item => item.email).filter(Boolean).join(', ')
                : '';

            const referralDiscountNum = Number(data.response.referralDiscountApplied || 0);
            const baseChargeNum = firstInstallmentBaseAmount > 0
                ? firstInstallmentBaseAmount
                : (calcInstallmentAmount ? parseFloat(calcInstallmentAmount) : (enrolledInfo && enrolledInfo.kit_price ? parseFloat(enrolledInfo.kit_price) : 0));
            const netPaidNum = Math.max(0, Math.round((baseChargeNum - referralDiscountNum) * 100) / 100);
            const referralEmailFields = {
                referralDiscountApplied: referralDiscountNum > 0 ? referralDiscountNum.toFixed(2) : null,
                enrollmentBaseAmount: baseChargeNum > 0 ? baseChargeNum.toFixed(2) : null,
                netAmountPaid: netPaidNum.toFixed(2),
                isFullyCoveredByReferrals: referralDiscountNum > 0 && netPaidNum <= 0
            };

            var emailParams = {
                email: toEmails,
                enrollNumber: data.response.enrollData ? data.response.enrollData.enrollNumber : '',
                eventEdition: data.response.enrollData ? data.response.enrollData.eventEdition : '',
                eventTitle: data.response.enrollData ? data.response.enrollData.eventTitle : '',
                langId: langId,
                userName: userName,
                purchasedAccessories: selectedAccessories,
                paymentInstallments: numInstallments,
                installmentAmount: calcInstallmentAmount,
                installmentsBreakdown: installmentsBreakdown,
                hasCustomInstallments: hasCustomInstallments,
                currencySymbol: enrolledInfo ? (enrolledInfo.currency_symbol || '$') : '$',
                kitPrice: enrolledInfo ? enrolledInfo.kit_price : null,
                ...referralEmailFields
            };

            if (voucherFile !== '') {

                emailParams.voucher = [{
                    filename: data.response.enrollData.voucherName,
                    content: savedVoucherBuffer || voucherFile.data
                }];

            }

            if (toEmails) {
                await mail.newUserEnroll(emailParams);
            }

            var congratsParams = {
                contacts: data.response.contacts || [],
                email: userEmail,
                enrollNumber: data.response.enrollData ? data.response.enrollData.enrollNumber : '',
                eventEdition: data.response.enrollData ? data.response.enrollData.eventEdition : '',
                eventKit: data.response.enrollData ? data.response.enrollData.eventKit : '',
                eventModality: (enrolledInfo && enrolledInfo.event_mode) ? enrolledInfo.event_mode : (data.response.enrollData ? data.response.enrollData.eventModality : ''),
                eventTitle: data.response.enrollData ? data.response.enrollData.eventTitle : '',
                eventWhatsappEnrolledGroup: data.response.eventWhatsappEnrolledGroup,
                kitItems: data.response.kitItems || [],
                langId: langId,
                userName: userName,
                purchasedAccessories: selectedAccessories,
                paymentInstallments: numInstallments,
                installmentAmount: calcInstallmentAmount,
                installmentsBreakdown: installmentsBreakdown,
                hasCustomInstallments: hasCustomInstallments,
                currencySymbol: enrolledInfo ? (enrolledInfo.currency_symbol || '$') : '$',
                kitPrice: enrolledInfo ? enrolledInfo.kit_price : null,
                ...referralEmailFields
            };

            if (userEmail) {
                await mail.congratsForEnroll(congratsParams);
            }

        } catch (mailErr) {

            console.error("Error al enviar correos de inscripción:", mailErr);

        }

        params = { locality: locality, regionId: regionId, userId: userId };
        axios.post(process.env.API_GEEKST + '/users/update-user-region', null, { params: params })
            .then(async function (rs) {

                //Logica si es necesario

            })
            .catch(function (error) {

                console.error("Error updating user region:", error.message || error);

            });

        data.response.message = langData.userEnroll.success;

    } else if (data.response.status === "warning") {

        data.response.message = langData.userEnroll.warning.alreadyEnrolled.replace('{email}', userEmail || '');

    } else {

        data.response.message = langData.userEnroll.error.other;

    }

    res.send({
        response: {
            message: data.response.message,
            status: data.response.status
        }
    });

});

router.get('/user-enrolled', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let langId = req.query.langId;
    let userId = req.query.userId;
    const langData = langs(langId);

    let params = [eventEditionId, userId, langId];
    let data = await eventsModel.userEnrolled(params);

    res.send(data);

});

router.get('/user-enrolled-qr-code', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let langId = req.query.langId;
    let enrollNumber = req.query.enrollNumber;
    const langData = langs(langId);

    let params = [eventEditionId, enrollNumber];
    let data = await eventsModel.userEnrolledQRCode(params);
    res.send(data);

});

router.get('/event-statistics', async function (req, res, next) {

    let eventEditionId = req.query.eventEditionId;
    let langId = req.query.langId || 'esp';

    let params = [eventEditionId, langId];
    let data = await eventsModel.eventStatistics(params);
    res.send(data);

});

/* GET catalog of terms categories */
router.get('/term-categories', async function (req, res, next) {
    try {
        let categories = await eventsModel.getTermCategories();
        res.send({
            status: "success",
            statusCode: 1,
            categories: categories
        });
    } catch (err) {
        res.status(500).send({
            status: "error",
            statusCode: 0,
            message: "Error cargando categorías de términos."
        });
    }
});

/* GET terms for an event edition */
router.get('/edition-terms', async function (req, res, next) {
    try {
        let eventEditionId = req.query.eventEditionId;
        let langId = req.query.langId || 'esp';
        if (!eventEditionId) {
            return res.send({
                status: "warning",
                statusCode: 0,
                message: "ID de edición no especificado.",
                terms: []
            });
        }
        let terms = await eventsModel.getEditionTerms([eventEditionId, langId]);
        res.send({
            status: "success",
            statusCode: 1,
            terms: terms
        });
    } catch (err) {
        res.status(500).send({
            status: "error",
            statusCode: 0,
            message: "Error cargando términos de la edición."
        });
    }
});

/* GET accepted terms for an enrolled user */
router.get('/enrolled-user-terms', async function (req, res, next) {
    try {
        let enrolledUserId = req.query.enrolledUserId;
        if (!enrolledUserId) {
            return res.send({
                status: "warning",
                statusCode: 0,
                message: "ID de inscripción no especificado.",
                acceptedTerms: []
            });
        }
        let acceptedTerms = await eventsModel.getEnrolledUserAcceptedTerms(enrolledUserId);
        res.send({
            status: "success",
            statusCode: 1,
            acceptedTerms: acceptedTerms
        });
    } catch (err) {
        res.status(500).send({
            status: "error",
            statusCode: 0,
            message: "Error cargando términos aceptados."
        });
    }
});

/* GET SEO & Open Graph metadata for an event / edition */
router.get('/seo-meta', async function (req, res) {
    try {
        const slug = req.query.slug ? String(req.query.slug).trim() : '';
        const eventEditionId = req.query.eventEditionId || req.query.editionId || null;

        if (!slug && !eventEditionId) {
            return res.status(400).send({
                status: 'error',
                statusCode: 0,
                message: 'Debe indicar slug o eventEditionId.'
            });
        }

        const meta = await eventsModel.getEventSeoMeta(slug, eventEditionId);
        if (!meta) {
            return res.status(404).send({
                status: 'error',
                statusCode: 0,
                message: 'Evento no encontrado.'
            });
        }

        res.set('Cache-Control', 'public, max-age=300');
        return res.send({
            status: 'success',
            statusCode: 1,
            meta
        });
    } catch (err) {
        console.error('Error in /events/seo-meta:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: 'Error obteniendo metadatos SEO del evento.'
        });
    }
});

/* GET optimized JPEG 1200x630 Open Graph image for WhatsApp & Social Media */
router.get('/og-image/:eventEditionId', async function (req, res) {
    try {
        const relPath = await eventsModel.getEventOgImagePath(req.params.eventEditionId);
        const eventsDir = path.resolve(__dirname, '../public/images/events');
        const fallbackBanner = path.resolve(__dirname, '../public/images/banners/baner_hiking.webp');

        let sourcePath = fallbackBanner;
        if (relPath) {
            const candidate = path.resolve(eventsDir, String(relPath).replace(/^\/+/, ''));
            if (candidate.startsWith(eventsDir)) {
                try {
                    await fs.access(candidate);
                    sourcePath = candidate;
                } catch (_) {
                    // Si no existe la imagen específica, usar el banner por defecto
                }
            }
        }

        try {
            const sharp = require('sharp');
            const jpegBuffer = await sharp(sourcePath)
                .resize(1200, 630, { fit: 'cover', position: 'centre' })
                .jpeg({ quality: 82, progressive: true })
                .toBuffer();

            res.set('Content-Type', 'image/jpeg');
            res.set('Cache-Control', 'public, max-age=86400');
            return res.send(jpegBuffer);
        } catch (sharpErr) {
            console.warn('Sharp OG conversion fallback:', sharpErr.message);
            res.set('Cache-Control', 'public, max-age=86400');
            return res.sendFile(sourcePath);
        }
    } catch (err) {
        console.error('Error in /events/og-image:', err);
        return res.status(404).send('Not found');
    }
});

/* GET referral program summary & user balance for an event edition */
router.get('/referral-summary', async function (req, res) {
    try {
        const eventEditionId = req.query.eventEditionId || req.query.editionId;
        const userId = req.query.userId || null;

        if (!eventEditionId) {
            return res.status(400).send({
                status: 'error',
                statusCode: 0,
                message: 'ID de edición requerido.'
            });
        }

        const summary = await referralsModel.getUserReferralSummary(eventEditionId, userId);
        if (!summary) {
            return res.status(404).send({
                status: 'error',
                statusCode: 0,
                message: 'Edición no encontrada.'
            });
        }

        return res.send({
            status: 'success',
            statusCode: 1,
            summary
        });
    } catch (err) {
        console.error('Error in /events/referral-summary:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: 'Error consultando información de referidos.'
        });
    }
});

/* GET validate a referral link (?ref=...) for an event edition */
router.get('/validate-referral', async function (req, res) {
    try {
        const eventEditionId = req.query.eventEditionId || req.query.editionId;
        const refCode = req.query.ref || req.query.referralCode || '';
        const userId = req.query.userId || null;

        const result = await referralsModel.validateReferralLink(eventEditionId, refCode, userId);
        return res.send({
            status: 'success',
            statusCode: 1,
            ...result
        });
    } catch (err) {
        console.error('Error in /events/validate-referral:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            valid: false
        });
    }
});

module.exports = router;
