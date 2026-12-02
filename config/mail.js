const nodemailer = require("nodemailer");
require('dotenv').config();

const transporter = nodemailer.createTransport({
    host: process.env.MAIL_HOST,
    port: process.env.MAIL_PORT,
    secure: (process.env.MAIL_SECURE === "true" || process.env.MAIL_PORT == 465),
    auth: {
        user: process.env.MAIL_USER,
        pass: (!process.env.MAIL_PASSWORD) ? process.env.MAILTRAP_API_TOKEN : process.env.MAIL_PASSWORD,
    },
    connectionTimeout: 10000,
    greetingTimeout: 5000,
    socketTimeout: 15000
});

module.exports = transporter;