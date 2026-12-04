let transporter = require('../config/mail.js');
const Email = require('email-templates');
const path = require('path');
const fs = require('fs');

/*const checkEmail = async (params) =>
{

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.locals = {};
    params.template = 'congratsForEnroll/' + locale;
   
    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}
*/
const congratsForEnroll = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        contacts: params.contacts,
        enrollNumber: params.enrollNumber,
        eventEdition: params.eventEdition,
        eventKit: params.eventKit,
        eventModality: params.eventModality,
        eventTitle: params.eventTitle,
        eventWhatsappEnrolledGroup: params.eventWhatsappEnrolledGroup,
        kitItems: params.kitItems,
        userName: params.userName,
        purchasedAccessories: params.purchasedAccessories,
        paymentInstallments: params.paymentInstallments,
        installmentAmount: params.installmentAmount,
        installmentsBreakdown: params.installmentsBreakdown,
        hasCustomInstallments: params.hasCustomInstallments,
        currencySymbol: params.currencySymbol,
        kitPrice: params.kitPrice,
        referralDiscountApplied: params.referralDiscountApplied || null,
        enrollmentBaseAmount: params.enrollmentBaseAmount || null,
        netAmountPaid: params.netAmountPaid || null,
        isFullyCoveredByReferrals: !!params.isFullyCoveredByReferrals
    };
    params.template = 'congratsForEnroll/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}

const newUserAccount = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = { activationCode: params.activationCode };
    params.template = 'newUserAccount/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}

const userAccessCode = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    const cleanCode = params.accessCode ? String(params.accessCode).replace(/\s+/g, '') : '';
    params.locals = { accessCode: cleanCode };
    params.template = 'userAccessCode/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

};

const updateUserData = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.template = 'updateUserData/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

};

const newUserEnroll = async (params) => {

    let locale = translation(params.langId);
    params.attachments = (params.voucher) ? params.voucher : [];
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        enrollNumber: params.enrollNumber,
        eventEdition: params.eventEdition,
        eventTitle: params.eventTitle,
        userName: params.userName,
        purchasedAccessories: params.purchasedAccessories,
        paymentInstallments: params.paymentInstallments,
        installmentAmount: params.installmentAmount,
        installmentsBreakdown: params.installmentsBreakdown,
        hasCustomInstallments: params.hasCustomInstallments,
        currencySymbol: params.currencySymbol,
        kitPrice: params.kitPrice,
        referralDiscountApplied: params.referralDiscountApplied || null,
        enrollmentBaseAmount: params.enrollmentBaseAmount || null,
        netAmountPaid: params.netAmountPaid || null,
        isFullyCoveredByReferrals: !!params.isFullyCoveredByReferrals
    };
    params.template = 'newUserEnroll/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}

const supplierSaleNotification = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.template = 'supplierSaleNotification/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}

const teamCreatedUser = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        userName: params.userName,
        teamName: params.teamName
    };
    params.template = 'teamCreatedUser/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}

const teamCreatedAdmin = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        adminName: params.adminName,
        teamName: params.teamName,
        creatorName: params.creatorName,
        creatorEmail: params.creatorEmail,
        createdAt: params.createdAt
    };
    params.template = 'teamCreatedAdmin/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}

const teamInvitation = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        userName: params.userName,
        teamName: params.teamName,
        acceptUrl: params.acceptUrl,
        rejectUrl: params.rejectUrl
    };
    params.template = 'teamInvitation/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

}

const sendEmailTemplate = (params) => {

    return new Promise(async function (resolve, reject) {

        // Asegurar que el logo del encabezado esté siempre adjunto
        let attachments = [];
        if (params.attachments) {
            attachments = Array.isArray(params.attachments) ? [...params.attachments] : [params.attachments];
        }

        const hasLogo = attachments.some(att => att.cid === 'logo');
        if (!hasLogo) {
            const logoPath = path.join(__dirname, '..', 'public', 'images', 'logo-menu-letras-negras.jpg');
            if (fs.existsSync(logoPath)) {
                attachments.push({
                    filename: 'logo-menu-letras-negras.jpg',
                    path: logoPath,
                    cid: 'logo'
                });
            }
        }

        const maxRetries = parseInt(process.env.MAIL_RETRIES) || 3;
        const delayMs = parseInt(process.env.MAIL_RETRY_DELAY) || 1500;
        let lastError = null;

        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                const email = new Email({
                    message: {
                        attachments: attachments,
                        from: params.from,
                        to: params.email
                    },
                    preview: (process.env.MAIL_PREVIEW === "true"),
                    send: true,
                    transport: transporter
                });

                await email.send({
                    template: params.template,
                    locals: params
                });

                console.log(`[EMAIL SUCCESS] Correo enviado exitosamente a ${params.email} en el intento ${attempt}/${maxRetries}`);
                return resolve({
                    message: "Email enviado con éxito!",
                    status: "success",
                    statusCode: 1
                });

            } catch (error) {
                lastError = error;
                console.error(`[EMAIL ERROR] Falló intento ${attempt}/${maxRetries} al enviar correo a ${params.email}:`, error.message || error);

                if (attempt < maxRetries) {
                    console.log(`[EMAIL RETRY] Reintentando envío de correo a ${params.email} en ${delayMs}ms (Intento ${attempt + 1}/${maxRetries})...`);
                    await new Promise(r => setTimeout(r, delayMs));
                }
            }
        }

        // Si fallaron todos los intentos de envío
        let message = "Ocurrió un error al tratar de enviar el correo.";
        if (lastError && lastError.code == "EDNS") {
            message = "Error de conexión con el servidor que envia el correo.";
        }

        return resolve({
            error: lastError,
            message: message,
            status: "error",
            statusCode: 4
        });

    }).catch(function (error) {

        reject(error);

    });

}

const translation = (lang) => {

    lang = parseInt(lang)
    var text = {}

    switch (lang) {
        case 1:
            text = 'es'
            break
        case 2:
            text = 'en'
            break
        default:
            text = 'es'
            break
    }

    return text;

}

const teamMemberRemoved = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        userName: params.userName,
        teamName: params.teamName
    };
    params.template = 'teamMemberRemoved/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

};

const teamJoinRequest = async (params) => {

    let locale = translation(params.langId);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        userName: params.userName,
        userEmail: params.userEmail,
        teamName: params.teamName,
        acceptUrl: params.acceptUrl,
        rejectUrl: params.rejectUrl
    };
    params.template = 'teamJoinRequest/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

};

const birthdayCongratulations = async (params) => {

    let locale = translation(params.langId || 1);
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;

    // Determinar primer nombre y primer apellido
    let displayName = params.userName;
    if (!displayName && (params.firstName || params.lastName)) {
        const pNombre = (params.firstName || '').trim().split(/\s+/)[0];
        const pApellido = (params.lastName || '').trim().split(/\s+/)[0];
        displayName = (pNombre && pApellido) ? `${pNombre} ${pApellido}` : (pNombre || pApellido);
    }

    params.locals = {
        userName: displayName || 'Atleta',
        fullName: params.fullName || displayName || 'Atleta',
        email: params.email,
        appUrl: params.appUrl || (process.env.APP_URL ? `${process.env.APP_URL}:${process.env.APP_PORT || 5173}` : 'http://localhost:5173')
    };
    params.template = 'birthdayCongratulations/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

};

const reportedInstallment = async (params) => {

    let locale = translation(params.langId || 'esp');
    params.attachments = (params.voucher) ? params.voucher : [];
    params.from = '"Sumando Kilometros" <contacto@sumandokilometros.com.ve>';
    params.lang = locale;
    params.locals = {
        userName: params.userName,
        enrollNumber: params.enrollNumber,
        eventTitle: params.eventTitle,
        eventEdition: params.eventEdition,
        installmentsLabel: params.installmentsLabel,
        operationNumber: params.operationNumber,
        paymentDay: params.paymentDay,
        paymentMethod: params.paymentMethod,
        originalAmount: params.originalAmount || null,
        referralDiscountApplied: params.referralDiscountApplied || null,
        isFullyCoveredByReferrals: !!params.isFullyCoveredByReferrals,
        amount: params.amount,
        currencySymbol: params.currencySymbol,
        isModification: !!params.isModification,
        isAdvance: !!params.isAdvance
    };
    params.template = 'reportedInstallment/' + locale;

    let mailRs = await sendEmailTemplate(params);
    return mailRs;

};

module.exports = {
    //checkEmail,
    birthdayCongratulations,
    congratsForEnroll,
    newUserAccount,
    userAccessCode,
    updateUserData,
    newUserEnroll,
    reportedInstallment,
    supplierSaleNotification,
    teamCreatedUser,
    teamCreatedAdmin,
    teamInvitation,
    teamMemberRemoved,
    teamJoinRequest
}