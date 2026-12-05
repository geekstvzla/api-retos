require('dotenv').config()
let db = require('../config/database.js')
const { calculateInstallmentsBreakdown } = require('../utils/installments.js');
const { resolveGoogleMapsUrl } = require('../utils/googleMapsParser.js');

const activeEvents = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT ec.event_id,
                                  ec.title,
                                  CONCAT('${process.env.API_PUBLIC + "/images/events/"}',ec.featured_image) AS featured_image,
                                  ec.departure_date,
                                  ec.departure_place_name,
                                  ec.departure_place_url_map,
                                  ec.event_edition_id,
                                  ec.event_slug,
                                  ec.event_type_id,
                                  ec.event_type,
                                  ec.event_modes
                           FROM vw_event_cards ec
                           WHERE UPPER(ec.language_code) = UPPER(?)
                           ORDER BY ec.order DESC;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                const enrichedEvents = await Promise.all(
                    (result || []).map(async (ev) => {
                        const departurePlaceMap = await resolveGoogleMapsUrl(
                            ev.departure_place_url_map,
                            ev.departure_place_name
                        );
                        return {
                            ...ev,
                            departure_place_map: departurePlaceMap
                        };
                    })
                );

                resolve({
                    events: enrichedEvents
                });

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const checkPermissionSeeParticipantsList = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT IF(COUNT(eeuc.see_participants) = 0, 0, eeuc.see_participants) AS see_participants
                           FROM event_edition_user_control eeuc
                           WHERE eeuc.event_edition_id = ? 
                           AND eeuc.user_id = (
                               SELECT u.user_id FROM users u WHERE u.geek_user_id = ?
                           )`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve({
                    response: {
                        seeParticipants: result[0]['see_participants'],
                        status: "success",
                        statusCode: 1
                    }
                });
            }

        });

    }).catch(function (error) {

        console.log("ERROR enrolling user")
        console.log(error)
        return error

    })

}

const checkPoint = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eeeu.user_id,
                                  u.document_id,
                                  CONCAT(u.first_name, ' ', u.last_name) AS fullname,
                                  eeeu.enroll_number
                            FROM event_edition_enrolled_users eeeu
                                JOIN event_edition_reported_payment eerp ON eerp.user_id = eeeu.user_id
                                JOIN users u2 ON u2.user_id = eerp.user_id
                                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.user_secure_id usi ON usi.secure_id = u2.geek_user_id
                                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.users u ON u.user_id = usi.user_id
                            WHERE eeeu.event_edition_id = ?
                            AND eeeu.user_id = ?`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result[0]);
            }

        });

    }).catch(function (error) {

        console.log("ERROR enrolling user")
        console.log(error)
        return error

    })

}

const donationEventParticipantsList = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eeeu.event_edition_enrolled_user_id AS enrolled_user_id,
                                  eeeu.user_id AS enrolled_user_db_id,
                                  eeeu.enroll_number,
                                  u.document_id,
                                  u.first_name,
                                  u.last_name,
                                  COALESCE(NULLIF(TRIM(u.nickname), ''), '-') AS nickname,
                                  u.phone_number,
                                  u.email,
                                  (
                                      SELECT eemk.description 
                                      FROM event_edition_mode_kit eemk
                                      WHERE eemk.event_edition_mode_kit_id = eeeu.event_edition_mode_kit_id
                                  ) AS kit,
                                  COALESCE((SELECT st.name FROM sports_teams st WHERE st.sports_team_id = eeeu.sport_team_id), '-') AS sports_team,
                                  \`${process.env.DB_USER_GEEK_SCHEMA}\`.fn_get_user_region_levels(u.user_id) AS user_regions,
                                  DATE_FORMAT(eerp.payment_date, '%d/%m/%Y') AS payment_date,
                                  eerp.operation_number,
                                  eerp.amount AS payment_amount,
                                  eerp.installment_number,
                                  COALESCE(eeeu.payment_installments, 1) AS total_installments,
                                  (
                                      SELECT pml.description 
                                      FROM payment_methods_lang pml 
                                      WHERE pml.payment_method_id = pm.payment_method_id 
                                      AND pml.language_id = 1
                                      LIMIT 1
                                  ) AS payment
                           FROM event_edition_enrolled_users eeeu
                               JOIN users u2 ON u2.user_id = eeeu.user_id
                               JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.user_secure_id usi ON usi.secure_id = u2.geek_user_id
                               JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.users u ON u.user_id = usi.user_id
                               LEFT JOIN event_edition_reported_payment eerp ON (eerp.event_edition_enrolled_user_id = eeeu.event_edition_enrolled_user_id OR (eerp.event_edition_enrolled_user_id IS NULL AND eerp.user_id = eeeu.user_id AND eerp.event_edition_id = eeeu.event_edition_id))
                               LEFT JOIN payment_methods pm ON pm.payment_method_id = eerp.payment_method_id
                           WHERE eeeu.event_edition_id = ?
                           ORDER BY eeeu.enroll_number ASC, COALESCE(eerp.installment_number, 1) ASC, eerp.event_edition_reported_payment_id ASC;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta en la línea 599",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventAdditionalAccessories = (params) => {

    return new Promise(function (resolve, reject) {

        let eventEditionId = params && params[0] ? params[0] : null;
        let langCode = params && params[1] ? params[1] : null;

        if (!eventEditionId) {
            return resolve({
                response: {
                    products: [],
                    message: "ID de edición de evento requerido",
                    status: "warning",
                    statusCode: 0
                }
            });
        }

        let whereClause = `WHERE eep.event_edition_id = ? AND eep.status_id = 1 AND pc.status_id = 1`;
        let queryParams = [eventEditionId];

        if (langCode) {
            whereClause += ` AND (pc.language_code IS NULL OR UPPER(pc.language_code) = UPPER(?))`;
            queryParams.push(langCode);
        }

        let queryString = `SELECT eep.event_edition_product_id,
                                  eep.event_edition_id,
                                  eep.display_order,
                                  eep.is_featured,
                                  eep.custom_price,
                                  COALESCE(eep.custom_price, pc.price) AS effective_price,
                                  pc.product_id,
                                  pc.product_category_id,
                                  pc.category_name,
                                  pc.category_slug,
                                  pc.title,
                                  pc.short_description,
                                  pc.description,
                                  pc.slug,
                                  pc.sku,
                                  pc.price AS catalog_price,
                                  pc.stock,
                                  CONCAT('${process.env.API_PUBLIC || ''}/images/products/',pc.featured_image) AS featured_image,
                                  pc.status_id,
                                  pc.created_at,
                                  (SELECT pcurr.currency_id FROM product_currencies pcurr WHERE pcurr.product_id = pc.product_id AND pcurr.status_id = 1 ORDER BY pcurr.default DESC, pcurr.product_currencies_id ASC LIMIT 1) AS default_currency_id,
                                  (SELECT c.symbol FROM product_currencies pcurr INNER JOIN currencies c ON c.currency_id = pcurr.currency_id WHERE pcurr.product_id = pc.product_id AND pcurr.status_id = 1 ORDER BY pcurr.default DESC, pcurr.product_currencies_id ASC LIMIT 1) AS default_currency_symbol
                           FROM event_edition_products eep
                           INNER JOIN vw_product_cards pc ON pc.product_id = eep.product_id
                           ${whereClause}
                           ORDER BY eep.display_order ASC, eep.created_at DESC;`;

        db.query(queryString, queryParams, function (err, result) {
            if (err) {
                resolve({
                    response: {
                        products: [],
                        message: "Error al obtener productos de la edición del evento",
                        status: "error",
                        statusCode: 0,
                        error: err.message || err
                    }
                });
            } else {
                resolve({
                    response: {
                        products: result,
                        status: "success",
                        statusCode: 1
                    }
                });
            }
        });
    }).catch(function (error) {
        return {
            response: {
                products: [],
                status: "error",
                statusCode: 0,
                error: error.message || error
            }
        };
    });

}

const eventAdditionalAccessoriesMedia = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT ee.event_edition_id AS edition_id,
                                  ee.event_id,
                                  eeoim.event_edition_optional_item_id AS optional_item_id,
                                  eeoim.media_file,
                                  CONCAT('${process.env.API_PUBLIC + "/images/events/event-"}', ee.event_id,'/edition-', ee.event_edition_id,'/accessories/', eeoim.media_file) AS url_media 
                           FROM event_edition_optional_item_media eeoim
                           INNER JOIN event_edition_optional_item eeoi ON eeoi.event_edition_optional_item_id = eeoim.event_edition_optional_item_id
                           INNER JOIN event_edition ee ON ee.event_edition_id = eeoi.event_edition_id
                           WHERE eeoim.event_edition_optional_item_id = ?
                           AND eeoim.status_id = 1`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventDataForStorage = (params) => {

    return new Promise(async function (resolve, reject) {

        let slug = params[0];
        let langId = params[1];
        let eventEditionId = params[2];

        let queryParams = [slug, langId];
        let editionFilter = '';
        if (eventEditionId) {
            editionFilter = 'AND ec.event_edition_id = ?';
            queryParams.push(eventEditionId);
        }

        let queryString = `SELECT ec.event_id,
                                  ec.title,
                                  CONCAT('${process.env.API_PUBLIC + "/images/events/"}',ec.featured_image) AS featured_image,
                                  ec.departure_date,
                                  ec.departure_place_name,
                                  ec.departure_place_url_map,
                                  ec.event_edition_id,
                                  ec.event_slug,
                                  ec.event_type_id,
                                  ec.event_type,
                                  IF(ec.banner_image IS NULL, FALSE, TRUE) AS has_banner_image,
                                  CASE
                                      WHEN ec.banner_image IS NULL THEN
                                          '${process.env.API_PUBLIC + "/images/banners/baner_hiking.webp"}' 
                                      ELSE
                                          ec.banner_image
                                  END AS banner_image,
                                  ec.event_edition,
                                  (
                                        SELECT COALESCE(payment_installments, 1)
                                        FROM event_edition ee
                                        WHERE ee.event_edition_id = ec.event_edition_id
                                  ) AS payment_installments,
                                  (
                                        SELECT payment_installments_config
                                        FROM event_edition ee
                                        WHERE ee.event_edition_id = ec.event_edition_id
                                  ) AS payment_installments_config,
                                  (
                                        SELECT currency_id
                                        FROM event_edition_currencies eec  
                                        WHERE eec.event_edition_id = ec.event_edition_id
                                        AND eec.default = 1
                                  ) AS default_currency_id
                           FROM vw_event_cards ec
                           WHERE ec.event_slug = ?
                           AND UPPER(ec.language_code) = UPPER(?)
                           ${editionFilter}
                           ORDER BY ec.event_edition_id DESC
                           LIMIT 1`;

        db.query(queryString, queryParams, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else if (!result || result.length === 0) {

                resolve({
                    event: null
                });

            } else {

                let modesParams = [result[0].event_edition_id, langId];
                result[0].event_modes = await eventModalities(modesParams);

                let currenciesParams = [result[0].event_edition_id, langId];
                result[0].event_currencies = await eventEditionCurrencies(currenciesParams);

                try {
                    result[0].seo_meta = await getEventSeoMeta(result[0].event_slug, result[0].event_edition_id);
                } catch (seoErr) {
                    result[0].seo_meta = null;
                }

                resolve({
                    event: result[0]
                });

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventDetail = (params) => {

    return new Promise(async function (resolve, reject) {

        let queryString = `SELECT ehi.event_id,
                                  ehi.title,
                                  CONCAT('${process.env.API_PUBLIC + "/images/events/"}',ehi.banner_image) AS banner_image,
                                  CONCAT('${process.env.API_PUBLIC + "/images/events/"}',ehi.featured_image) AS featured_image,
                                  ehi.departure_date,
                                  ehi.departure_place_name,
                                  ehi.departure_place_url_map,
                                  ehi.event_edition_id,
                                  ehi.event_edition,
                                  ehi.arrival_place_name,
                                  ehi.enrollment_end_date,
                                  ehi.event_distances,
                                  ehi.whatsapp_general_group,
                                  ehi.whatsapp_enrolled_group,
                                  ehi.event_type_id,
                                  ehi.event_type,
                                  ehi.has_additional_accessories
                           FROM vw_event_header_info ehi
                           WHERE ehi.event_id = ?
                           AND ehi.event_edition_id = ?
                           AND UPPER(ehi.language_code) = UPPER(?);`;

        db.query(queryString, [params[0], params[1], params[2]], async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else if (!result || result.length === 0) {

                resolve({ response: null });

            } else {

                let modesParams = [result[0].event_edition_id, params[2]];
                result[0].event_modes = await eventModalities(modesParams);

                // Obtener URLs de mapa de salida y llegada (compatible incluso si arrival_place_url_map aún no existe en BD)
                let rawDepartureMap = result[0].departure_place_url_map || null;
                let rawArrivalMap = null;
                try {
                    const [mapRows] = await db.promise().query(
                        `SELECT departure_place_url_map, arrival_place_url_map
                         FROM event_edition
                         WHERE event_edition_id = ? LIMIT 1`,
                        [result[0].event_edition_id]
                    );
                    if (mapRows && mapRows.length > 0) {
                        rawDepartureMap = mapRows[0].departure_place_url_map || rawDepartureMap;
                        rawArrivalMap = mapRows[0].arrival_place_url_map || null;
                    }
                } catch (mapErr) {
                    if (mapErr && mapErr.code !== 'ER_BAD_FIELD_ERROR') {
                        console.error('Error fetching arrival_place_url_map:', mapErr.message);
                    }
                }

                result[0].departure_place_url_map = rawDepartureMap;
                result[0].arrival_place_url_map = rawArrivalMap;
                result[0].departure_place_map = await resolveGoogleMapsUrl(rawDepartureMap, result[0].departure_place_name);
                result[0].arrival_place_map = await resolveGoogleMapsUrl(rawArrivalMap, result[0].arrival_place_name);

                resolve({ response: result[0] });

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventEditionContacts = (eventEditionId) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eec.full_name,
                                  eec.email,
                                  eec.phone_number,
                                  eec.whatsapp_number
                           FROM event_edition_contacts eec
                           WHERE eec.event_edition_id = ?
                           AND eec.status_id = 1;`;

        db.query(queryString, [eventEditionId], async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventEditionCurrencies = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT c.currency_id,
                                  cl.description AS currency_desc,
                                  c.abbreviation AS currency_abb,
                                  c.symbol AS currency_symbol,
                                  c.decimals AS currency_decimals
                           FROM event_edition_currencies eec
                           INNER JOIN currencies c ON c.currency_id = eec.currency_id
                           INNER JOIN currencies_lang cl ON cl.currency_id = c.currency_id
                           INNER JOIN languages l ON cl.language_id = l.language_id
                           WHERE eec.event_edition_id = ?
                           AND UPPER(l.code) = UPPER(?)`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventEditionUserKitItems = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT al.description AS attribute, avl.description AS attribute_value
                           FROM event_edition_enrolled_users eeeu
                               JOIN users u ON u.user_id = eeeu.user_id
                               JOIN event_edition_enrolled_users_kit_attrs eeeuka ON eeeuka.event_edition_enrolled_user_id = eeeu.event_edition_enrolled_user_id
                               JOIN attributes a ON a.attribute_id = eeeuka.attribute_id
                               JOIN attributes_lang al ON al.attribute_id = a.attribute_id
                               JOIN languages l1 ON l1.language_id = al.language_id
                               JOIN attributes_values av ON av.attribute_value_id = eeeuka.attribute_value_id
                               JOIN attributes_values_lang avl ON avl.attribute_value_id = av.attribute_value_id
                               JOIN languages l2 ON l2.language_id = avl.language_id
                           WHERE u.geek_user_id = ?
                           AND eeeu.event_edition_id = ?
                           AND UCASE(l1.code) = UCASE(?)
                           AND UCASE(l2.code) = UCASE(?);`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}


const eventModalities = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eem.type_event_Mode_id AS typeEventModeId,
                                  eem.event_edition_id AS eventEditionId,
                                  teml.description AS modality
                           FROM event_edition_mode eem
                           INNER JOIN type_event_modes tem ON tem.type_event_mode_id = eem.type_event_mode_id
                           INNER JOIN type_event_modes_lang teml ON teml.type_event_mode_id = tem.type_event_mode_id
                           INNER JOIN languages l ON l.language_id = teml.language_id
                           WHERE eem.event_edition_id = ?
                           AND UPPER(l.code) = UPPER(?)
                           AND teml.status_id = 1;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventModalityKits = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eemk.event_edition_mode_kit_id AS kitId,
                                  eemk.description AS kit,
                                  eemk.price AS priceUnformatted,
                                  c.currency_id AS currencyId,
                                  cl.description AS currencyDesc,
                                  c.symbol AS currencySymbol,
                                  CONCAT(c.symbol, FORMAT(eemk.price, c.decimals, 'de_DE')) AS priceFormatted,
                                  eemk.minimum_price AS minimumPrice,
                                  eemk.payment_installments AS payment_installments,
                                  eemk.payment_installments_config AS payment_installments_config
                           FROM event_edition_mode_kit eemk
                           INNER JOIN event_edition_mode eem ON eem.event_edition_mode_id =  eemk.event_edition_mode_id
                           INNER JOIN event_edition_currencies eec ON eec.event_edition_id = eem.event_edition_id
                           INNER JOIN currencies c ON c.currency_id = eec.currency_id
                           INNER JOIN currencies_lang cl ON cl.currency_id = c.currency_id
                           INNER JOIN languages l ON l.language_id = cl.language_id
                           WHERE eem.event_edition_id = ?
                           AND eem.type_event_mode_id = ?
                           AND UPPER(l.code) = UPPER(?)
                           AND eec.default = 1
                           AND eemk.status_id = 1
                           ORDER BY eemk.description, eemk.price ASC;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const eventEditionPaymethods = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT pm.payment_method_id,
                                  pml.description AS payment_method
                           FROM payment_methods pm
                           INNER JOIN payment_methods_lang pml ON pml.payment_method_id = pm.payment_method_id
                           INNER JOIN languages l ON l.language_id = pml.language_id
                           INNER JOIN event_edition_payment_methods eepm ON eepm.payment_method_id = pm.payment_method_id
                           WHERE UPPER(l.code) = UPPER(?)
                           AND eepm.event_edition_id = ?
                           AND pm.status_id = 1;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }
        });

    }).catch(function (error) {

        return (error);

    });

}

const eventEditionPaymethodDetail = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT pmdl.description,
                                  pmdl.help,
                                  eepd.value
                            FROM event_edition_paymethod_details eepd
                            INNER JOIN payment_method_details pmd ON pmd.payment_method_detail_id = eepd.payment_method_detail_id
                            INNER JOIN payment_method_details_lang pmdl ON pmdl.payment_method_detail_id = pmd.payment_method_detail_id
                            INNER JOIN languages l ON l.language_id = pmdl.language_id
                            WHERE eepd.event_edition_id = ?
                            AND UPPER(l.code) = UPPER(?)
                            AND pmd.payment_method_id = ?
                            AND pmd.status_id = 1
                            ORDER BY description ASC`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }
        });

    }).catch(function (error) {

        return (error);

    });

}

const payEventParticipantsList = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eeeu.event_edition_enrolled_user_id AS enrolled_user_id,
                                  eeeu.user_id AS enrolled_user_db_id,
                                  eeeu.enroll_number,
                                  u.document_id,
                                  u.first_name,
                                  u.last_name,
                                  COALESCE(NULLIF(TRIM(u.nickname), ''), '-') AS nickname,
                                  u.phone_number,
                                  u.email,
                                  (
                                      SELECT eemk.description 
                                      FROM event_edition_mode_kit eemk
                                      WHERE eemk.event_edition_mode_kit_id = eeeu.event_edition_mode_kit_id
                                      LIMIT 1
                                  ) AS kit,
                                  fn_get_user_event_attr_value(
                                      eeeu.event_edition_id,
                                      eeeu.user_id,
                                      1,
                                      (
                                          SELECT eeeuka.attribute_value_id 
                                          FROM event_edition_enrolled_users_kit_attrs eeeuka 
                                          WHERE eeeuka.event_edition_enrolled_user_id = eeeu.event_edition_enrolled_user_id
                                          AND eeeuka.attribute_id = 1
                                          ORDER BY eeeuka.event_edition_enrolled_users_kit_attrs_id DESC
                                          LIMIT 1
                                      ),
                                      'ESP'
                                  ) AS size,
                                  fn_get_user_event_attr_value(
                                      eeeu.event_edition_id,
                                      eeeu.user_id,
                                      2,
                                      (
                                          SELECT eeeuka.attribute_value_id 
                                          FROM event_edition_enrolled_users_kit_attrs eeeuka 
                                          WHERE eeeuka.event_edition_enrolled_user_id = eeeu.event_edition_enrolled_user_id
                                          AND eeeuka.attribute_id = 2
                                          ORDER BY eeeuka.event_edition_enrolled_users_kit_attrs_id DESC
                                          LIMIT 1
                                      ),
                                    'ESP'
                                  ) AS gender,
                                   COALESCE((SELECT st.name FROM sports_teams st WHERE st.sports_team_id = eeeu.sport_team_id LIMIT 1), '-') AS sports_team,
                                  \`${process.env.DB_USER_GEEK_SCHEMA}\`.fn_get_user_region_levels(u.user_id) AS user_regions,
                                  DATE_FORMAT(eerp.payment_date, '%d/%m/%Y') AS payment_date,
                                  eerp.operation_number,
                                  eerp.amount AS payment_amount,
                                  eerp.installment_number,
                                  COALESCE(eeeu.payment_installments, 1) AS total_installments,
                                  (
                                      SELECT pml.description 
                                      FROM payment_methods_lang pml 
                                      WHERE pml.payment_method_id = pm.payment_method_id 
                                      AND pml.language_id = 1
                                      LIMIT 1
                                  ) AS payment
                           FROM event_edition_enrolled_users eeeu
                               JOIN users u2 ON u2.user_id = eeeu.user_id
                               JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.user_secure_id usi ON usi.secure_id = u2.geek_user_id
                               JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.users u ON u.user_id = usi.user_id
                               LEFT JOIN event_edition_reported_payment eerp ON (eerp.event_edition_enrolled_user_id = eeeu.event_edition_enrolled_user_id OR (eerp.event_edition_enrolled_user_id IS NULL AND eerp.user_id = eeeu.user_id AND eerp.event_edition_id = eeeu.event_edition_id))
                               LEFT JOIN payment_methods pm ON pm.payment_method_id = eerp.payment_method_id
                           WHERE eeeu.event_edition_id = ?
                           ORDER BY eeeu.enroll_number ASC, COALESCE(eerp.installment_number, 1) ASC, eerp.event_edition_reported_payment_id ASC;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta en la línea 599",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const kitItems = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT event_edition_mode_kit_item_id AS itemId,
                                  event_edition_mode_kit_id AS kitId,
                                  description AS item
                           FROM event_edition_mode_kit_item
                           WHERE event_edition_mode_kit_id = ?
                           AND status_id = 1;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                if (result.length > 0) {

                    for (var i = 0; i < result.length; i++) {

                        result[i].attrs = await kitItemsAttrs([result[i].itemId, params[1]]);

                    }

                }

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const kitItemsAttrs = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eemkia.event_edition_mode_kit_item_id AS itemId,
                                  a.attribute_id AS attrId,
                                  al.description AS attr
                           FROM event_edition_mode_kit_item_attrs eemkia
                           INNER JOIN attributes a ON a.attribute_id = eemkia.attribute_id
                           INNER JOIN attributes_lang al ON al.attribute_id = a.attribute_id
                           INNER JOIN languages l ON l.language_id = al.language_id
                           WHERE event_edition_mode_kit_item_id = ?
                           AND UPPER(l.code) = UPPER(?)
                           AND a.status_id = 1;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                if (result.length > 0) {

                    for (var i = 0; i < result.length; i++) {

                        result[i].attrValues = await kitItemsAttrsValues([result[i].attrId, params[1]]);

                    }

                }

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const kitItemsAttrsValues = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT av.attribute_value_id AS attrValId,
                                  av.attribute_id AS attrId,
                                  avl.description 
                           FROM attributes_values av
                           INNER JOIN attributes_values_lang avl ON avl.attribute_value_id = av.attribute_value_id
                           INNER JOIN languages l ON l.language_id = avl.language_id
                           WHERE av.attribute_id = ?
                           AND UPPER(l.code) = UPPER(?)
                           AND av.status_id = 1
                           ORDER BY av.order ASC;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result);

            }

        });

    }).catch(function (error) {

        return (error);

    });

}

const kitItemsExchange = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT c.currency_id AS currencyId,
                                  cl.description AS currencyDesc,
                                  c.symbol AS currencySymbol,
                                  CASE eec.default
                                      WHEN 1 THEN
                                         eemk.price
                                      WHEN 0 THEN
                                          ROUND(
                                              (
                                                   eemk.price * 
                                                   (
                                                       SELECT ce.rate 
                                                       FROM currencies_exchange ce 
                                                       WHERE ce.to_currency_id = eec.currency_id
                                                       AND ce.from_currency_id = (
                                                                                      SELECT eec2.currency_id 
                                                                                      FROM event_edition_currencies eec2 
                                                                                      WHERE eec2.event_edition_id = eem.event_edition_id 
                                                                                      AND eec2.default = 1 LIMIT 1
                                                                                  )
                                                   )
                                               ),8)
                                      END AS priceUnformatted,
                                  CASE eec.default
                                      WHEN 1 THEN
                                          CONCAT(c.symbol,'', FORMAT(eemk.price, c.decimals, 'de_DE'))
                                      WHEN 0 THEN
                                          CONCAT(
                                              c.symbol,
                                              '', 
                                              FORMAT(
                                                  (
                                                      eemk.price * 
                                                      (
                                                          SELECT ce.rate 
                                                          FROM currencies_exchange ce 
                                                          WHERE ce.to_currency_id = eec.currency_id
                                                          AND ce.from_currency_id = (
                                                                                      SELECT eec2.currency_id 
                                                                                      FROM event_edition_currencies eec2 
                                                                                      WHERE eec2.event_edition_id = eem.event_edition_id 
                                                                                      AND eec2.default = 1 LIMIT 1
                                                                                    )
                                                      )
                                                  ), c.decimals, 'de_DE'))
                                      END AS priceFormatted,
                                      eemk.minimum_price AS minimumPrice
                           FROM event_edition_mode_kit eemk
                           INNER JOIN event_edition_mode eem ON eem.event_edition_mode_id =  eemk.event_edition_mode_id
                           INNER JOIN event_edition_currencies eec ON eec.event_edition_id = eem.event_edition_id
                           INNER JOIN currencies c ON c.currency_id = eec.currency_id
                           INNER JOIN currencies_lang cl ON cl.currency_id = c.currency_id
                           INNER JOIN languages l ON l.language_id = cl.language_id
                           WHERE eemk.event_edition_mode_kit_id = ?
                           AND UPPER(l.code) = UPPER(?)
                           ORDER BY eemk.description, eemk.price ASC;`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });
            } else {

                resolve(result);
            }
        });

    }).catch(function (error) {
        return (error);
    });

}

const userEnroll = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `CALL sp_user_enroll(?,?,?,?,?,?,?,?,?,?,?,?,@response);`
        db.query(queryString, params, function (err, result) {

            if (err) {

                reject({
                    error: err,
                    response: "error"
                })

            }
            else {

                db.query('SELECT @response as response', async (err2, result2) => {

                    if (err2) {

                        reject({
                            error: err,
                            response: "Error fetching data from the database"
                        })

                    }
                    else {

                        let outputParam = JSON.parse(result2[0].response);

                        if (outputParam.response.status === "success") {

                            outputParam.response.contacts = await eventEditionContacts(params[1]);
                            let userKitItemsParams = [params[0], params[1], params[7], params[7]];
                            outputParam.response.kitItems = await eventEditionUserKitItems(userKitItemsParams);

                        }

                        resolve(outputParam);

                    }

                })

            }

        })

    }).catch(function (error) {

        console.log("ERROR enrolling user")
        console.log(error)
        return error

    })

}

const userEnrolled = (params) => {

    return new Promise(function (resolve, reject) {

        let queryParams = [params[2] || 'esp', params[0], params[1]];
        let queryString = `SELECT eeeu.enroll_number,
                                  CONCAT(u.first_name, " ", u.last_name) AS name,
                                  eemk.description kit,
                                  eemk.price AS kit_price,
                                  COALESCE(eeeu.payment_installments, 1) AS payment_installments,
                                  COALESCE(eemk.payment_installments_config, ee.payment_installments_config) AS payment_installments_config,
                                  c.symbol AS currency_symbol,
                                  c.abbreviation AS currency_abbreviation,
                                  ee.event_type_id,
                                  e.title AS event_title,
                                  (
                                      SELECT teml.description 
                                      FROM type_event_modes_lang teml
                                          JOIN languages l2 ON l2.language_id = teml.language_id
                                          LEFT JOIN event_edition_mode eem ON eem.type_event_mode_id = teml.type_event_mode_id
                                          LEFT JOIN event_edition_mode_kit eemk2 ON eemk2.event_edition_mode_id = eem.event_edition_mode_id
                                      WHERE teml.type_event_mode_id = eeeu.event_edition_mode_id
                                         OR (eemk2.event_edition_mode_kit_id = eeeu.event_edition_mode_kit_id AND eeeu.event_edition_mode_kit_id IS NOT NULL)
                                         OR (eem.event_edition_mode_id = eeeu.event_edition_mode_id AND eeeu.event_edition_mode_id IS NOT NULL)
                                      ORDER BY (UPPER(l2.code) = UPPER(?)) DESC
                                      LIMIT 1
                                  ) AS event_mode,
                                  ee.whatsapp_general_group,
                                  ee.whatsapp_enrolled_group
                           FROM event_edition_enrolled_users eeeu
                                JOIN event_edition ee ON ee.event_edition_id = eeeu.event_edition_id
                                JOIN events e ON e.event_id = ee.event_id
                                JOIN users u2 ON u2.user_id = eeeu.user_id
                                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.user_secure_id usi ON usi.secure_id = u2.geek_user_id
                                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.users u ON u.user_id = usi.user_id
                                JOIN event_edition_mode_kit eemk ON eemk.event_edition_mode_kit_id = eeeu.event_edition_mode_kit_id
                                LEFT JOIN event_edition_currencies eec ON eec.event_edition_id = ee.event_edition_id AND eec.default = 1
                                LEFT JOIN currencies c ON c.currency_id = eec.currency_id
                           WHERE eeeu.event_edition_id = ?
                           AND usi.secure_id = ?`;

        db.query(queryString, queryParams, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else if (!result || result.length === 0) {

                resolve(null);

            } else {

                let numInst = Number(result[0].payment_installments) || 1;
                let breakdownData = calculateInstallmentsBreakdown(result[0].kit_price, numInst, result[0].payment_installments_config);
                result[0].installments_breakdown = breakdownData ? breakdownData.installments : [];
                result[0].has_custom_installments = breakdownData ? breakdownData.isCustom : false;

                result[0].contacts = await eventEditionContacts(params[0]);
                let userKitItemsParams = [params[1], params[0], params[2], params[2]];
                result[0].kitItems = await eventEditionUserKitItems(userKitItemsParams);
                let userAccessoriesParams = [params[1], params[0], params[2]];
                result[0].purchasedAccessories = await eventEditionUserPurchasedAccessories(userAccessoriesParams);

                resolve(result[0]);

            }

        });

    }).catch(function (error) {

        console.log("ERROR enrolling user")
        console.log(error)
        return error

    })

}

const eventEditionUserPurchasedAccessories = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT poi.product_order_item_id,
                                  poi.product_id,
                                  poi.quantity,
                                  poi.unit_price,
                                  poi.subtotal,
                                  pc.title,
                                  pc.short_description,
                                  CASE WHEN pc.featured_image IS NOT NULL AND pc.featured_image != '' 
                                       THEN CONCAT('${process.env.API_PUBLIC || ''}/images/products/', pc.product_id, '/', pc.featured_image) 
                                       ELSE NULL 
                                  END AS featured_image,
                                  c.symbol AS currency_symbol,
                                  c.abbreviation AS currency_abbreviation
                           FROM product_orders po
                           JOIN product_order_items poi ON poi.product_order_id = po.product_order_id
                           JOIN vw_product_cards pc ON pc.product_id = poi.product_id
                           JOIN event_edition_enrolled_users eeeu ON (
                               (po.event_edition_enrolled_user_id IS NOT NULL AND po.event_edition_enrolled_user_id = eeeu.event_edition_enrolled_user_id)
                               OR (po.event_edition_enrolled_user_id IS NULL AND po.event_edition_id = eeeu.event_edition_id)
                           )
                           JOIN users u ON u.user_id = eeeu.user_id
                           LEFT JOIN currencies c ON c.currency_id = po.currency_id
                           WHERE (u.geek_user_id = ? OR po.user_id = ?)
                           AND eeeu.event_edition_id = ?
                           AND (pc.language_code IS NULL OR UPPER(pc.language_code) = UPPER(?))
                           GROUP BY poi.product_order_item_id;`;

        let queryParams = [params[0], params[0], params[1], params[2]];

        db.query(queryString, queryParams, function (err, result) {

            if (err) {
                console.log("Error consultando accesorios comprados:", err);
                resolve([]);
            } else {
                resolve(result || []);
            }

        });

    }).catch(function (error) {

        console.log("Error en eventEditionUserPurchasedAccessories:", error);
        return [];

    });

}

const userEnrolledQRCode = (params) => {

    return new Promise(function (resolve, reject) {

        let queryString = `SELECT eeeu.user_id,
                                  u.document_id,
                                  u.first_name,
                                  u.last_name
                            FROM event_edition_enrolled_users eeeu
                                JOIN event_edition_reported_payment eerp ON eerp.user_id = eeeu.user_id
                                JOIN users u2 ON u2.user_id = eerp.user_id
                                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.user_secure_id usi ON usi.secure_id = u2.geek_user_id
                                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.users u ON u.user_id = usi.user_id
                            WHERE eeeu.event_edition_id = ?
                            AND eeeu.enroll_number = ?`;

        db.query(queryString, params, async function (err, result) {

            if (err) {

                reject({
                    response: {
                        error: err,
                        message: "Error al tratar de ejecutar la consulta",
                        status: "error",
                        statusCode: 0
                    }
                });

            } else {

                resolve(result[0]);
            }

        });

    }).catch(function (error) {

        console.log("ERROR enrolling user");
        return error;
    });
};

const getEditionAccessoriesList = (eventEditionId) => {

    return new Promise(function (resolve, reject) {

        if (!eventEditionId) return resolve([]);

        let queryString = `
            SELECT DISTINCT pc.product_id, pc.title
            FROM (
                SELECT eep.product_id
                FROM event_edition_products eep
                WHERE eep.event_edition_id = ? AND eep.status_id = 1
                UNION
                SELECT poi.product_id
                FROM product_orders po
                JOIN product_order_items poi ON poi.product_order_id = po.product_order_id
                WHERE po.event_edition_id = ? AND po.status_id != 0
            ) AS combined
            JOIN vw_product_cards pc ON pc.product_id = combined.product_id
            ORDER BY pc.title ASC;
        `;

        db.query(queryString, [eventEditionId, eventEditionId], function (err, result) {

            if (err) {
                console.log("Error al consultar accesorios de la edición:", err);
                resolve([]);
            } else {
                resolve(result || []);
            }

        });

    }).catch(() => []);

};

const getEventEditionPurchasedAccessoriesMap = (eventEditionId) => {
    return new Promise(function (resolve, reject) {
        if (!eventEditionId) return resolve({});

        let queryString = `
            SELECT 
                po.event_edition_enrolled_user_id,
                po.user_id,
                poi.product_id,
                SUM(poi.quantity) AS total_qty
            FROM product_orders po
            JOIN product_order_items poi ON poi.product_order_id = po.product_order_id
            WHERE po.event_edition_id = ? AND po.status_id != 0
            GROUP BY po.event_edition_enrolled_user_id, po.user_id, poi.product_id;
        `;

        db.query(queryString, [eventEditionId], function (err, result) {
            if (err) {
                console.log("Error al consultar mapa de accesorios comprados:", err);
                resolve({});
            } else {
                const map = {};
                (result || []).forEach(row => {
                    let key = null;
                    if (row.event_edition_enrolled_user_id) {
                        key = `enrolled_${row.event_edition_enrolled_user_id}`;
                    } else if (row.user_id) {
                        key = `user_${row.user_id}`;
                    }

                    if (key) {
                        if (!map[key]) map[key] = {};
                        map[key][row.product_id] = (map[key][row.product_id] || 0) + Number(row.total_qty || 0);
                    }
                });
                resolve(map);
            }
        });
    }).catch(() => ({}));
};

const updateUserEnrollmentInstallments = (eventEditionEnrolledUserId, paymentInstallments) => {
    return new Promise(function (resolve, reject) {
        if (!eventEditionEnrolledUserId) return resolve(false);
        const installments = parseInt(paymentInstallments) || 1;
        const queryString = `UPDATE event_edition_enrolled_users SET payment_installments = ? WHERE event_edition_enrolled_user_id = ?;`;
        db.query(queryString, [installments, eventEditionEnrolledUserId], function (err, result) {
            if (err) {
                console.error("Error actualizando payment_installments en event_edition_enrolled_users:", err);
                resolve(false);
            } else {
                resolve(true);
            }
        });
    }).catch(() => false);
};


const eventStatistics = (params) => {
    return new Promise(function (resolve, reject) {
        let eventEditionId = params[0];

        const sampleStats = {
            totalEnrolled: 0,
            states: [],
            gender: {
                femaleCount: 0,
                femalePercent: 0,
                maleCount: 0,
                malePercent: 0,
                genderTotal: 0
            },
            teams: [],
            totalTeams: 0
        };

        if (!eventEditionId) {
            return resolve(sampleStats);
        }

        let queryTotal = `SELECT COUNT(*) AS total FROM event_edition_enrolled_users WHERE event_edition_id = ?`;
        db.query(queryTotal, [eventEditionId], function (err, resultTotal) {
            if (err || !resultTotal || !resultTotal[0] || resultTotal[0].total === 0) {
                return resolve(sampleStats);
            }

            let realTotal = resultTotal[0].total;

            let queryStates = `
                SELECT 
                    COALESCE(r_state.description, r_mun.description, r_par.description, 'Sin especificar') AS name,
                    COUNT(eeeu.event_edition_enrolled_user_id) AS count
                FROM event_edition_enrolled_users eeeu
                JOIN users u ON u.user_id = eeeu.user_id
                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.user_secure_id usi ON usi.secure_id = u.geek_user_id
                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.users gu ON gu.user_id = usi.user_id
                LEFT JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.country_regions r_par ON r_par.country_region_id = gu.region_id
                LEFT JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.country_regions r_mun ON r_mun.country_region_id = r_par.parent_region_id
                LEFT JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.country_regions r_state ON r_state.country_region_id = r_mun.parent_region_id
                WHERE eeeu.event_edition_id = ?
                GROUP BY name 
                ORDER BY count DESC 
                LIMIT 6
            `;

            let queryTeams = `
                SELECT 
                    st.name AS name, 
                    COUNT(eeeu.event_edition_enrolled_user_id) AS count
                FROM event_edition_enrolled_users eeeu
                INNER JOIN sports_teams st ON st.sports_team_id = eeeu.sport_team_id
                WHERE eeeu.event_edition_id = ?
                AND eeeu.sport_team_id IS NOT NULL
                GROUP BY st.sports_team_id, st.name 
                ORDER BY count DESC 
                LIMIT 10
            `;

            let queryGender = `
                SELECT 
                    gu.gender_id,
                    COUNT(eeeu.event_edition_enrolled_user_id) AS count
                FROM event_edition_enrolled_users eeeu
                JOIN users u ON u.user_id = eeeu.user_id
                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.user_secure_id usi ON usi.secure_id = u.geek_user_id
                JOIN \`${process.env.DB_USER_GEEK_SCHEMA}\`.users gu ON gu.user_id = usi.user_id
                WHERE eeeu.event_edition_id = ?
                GROUP BY gu.gender_id
            `;

            db.query(queryStates, [eventEditionId], function (errStates, resStates) {
                db.query(queryTeams, [eventEditionId], function (errTeams, resTeams) {
                    db.query(queryGender, [eventEditionId], function (errGender, resGender) {
                        let states = (resStates && Array.isArray(resStates)) ? resStates : [];
                        let totalStates = states.length;
                        let teams = (resTeams && Array.isArray(resTeams)) ? resTeams : [];
                        let totalTeams = teams.length;

                        let femaleCount = 0;
                        let maleCount = 0;

                        if (resGender && resGender.length > 0) {
                            resGender.forEach(row => {
                                if (Number(row.gender_id) === 1) {
                                    femaleCount = Number(row.count || 0);
                                } else if (Number(row.gender_id) === 2) {
                                    maleCount = Number(row.count || 0);
                                }
                            });
                        }

                        let genderTotal = femaleCount + maleCount;
                        let femalePercent = genderTotal > 0 ? Math.round((femaleCount / genderTotal) * 100) : 0;
                        let malePercent = genderTotal > 0 ? (100 - femalePercent) : 0;

                        resolve({
                            totalEnrolled: realTotal,
                            states: states,
                            totalStates: totalStates,
                            gender: {
                                femaleCount: femaleCount,
                                femalePercent: femalePercent,
                                maleCount: maleCount,
                                malePercent: malePercent,
                                genderTotal: genderTotal
                            },
                            teams: teams,
                            totalTeams: totalTeams
                        });
                    });
                });
            });
        });
    }).catch(function (error) {
        console.log("Error in eventStatistics:", error);
        return {
            totalEnrolled: 0,
            states: [],
            gender: {
                femaleCount: 0,
                femalePercent: 0,
                maleCount: 0,
                malePercent: 0,
                genderTotal: 0
            },
            teams: [],
            totalTeams: 0
        };
    });
};

const getTermCategories = () => {
    return new Promise(function (resolve, reject) {
        const queryString = `
            SELECT term_category_id, code, name, display_order, is_active
            FROM term_categories
            WHERE is_active = 1
            ORDER BY display_order ASC;
        `;
        db.query(queryString, function (err, result) {
            if (err) {
                console.error("Error in getTermCategories:", err);
                return reject(err);
            }
            resolve(result || []);
        });
    });
};

const getEditionTerms = (params) => {
    return new Promise(function (resolve, reject) {
        let eventEditionId = params[0];
        let langId = params[1] || 'esp';

        const queryString = `
            SELECT 
                eet.event_edition_term_id,
                eet.event_edition_id,
                eet.term_category_id,
                tc.code AS category_code,
                tc.name AS category_name,
                eet.title,
                eet.summary,
                eet.content,
                eet.is_required,
                eet.applies_to,
                eet.lang_id,
                eet.version,
                eet.display_order
            FROM event_edition_terms eet
            INNER JOIN term_categories tc ON tc.term_category_id = eet.term_category_id
            WHERE eet.event_edition_id = ?
              AND (eet.lang_id = ? OR eet.lang_id IS NULL OR eet.lang_id = 'esp')
              AND tc.is_active = 1
            ORDER BY eet.display_order ASC, tc.display_order ASC;
        `;
        db.query(queryString, [eventEditionId, langId], function (err, result) {
            if (err) {
                console.error("Error in getEditionTerms:", err);
                return reject(err);
            }
            resolve(result || []);
        });
    });
};

const recordAcceptedTerms = async (enrolledUserId, eventEditionId, acceptedTermsInput, geekUserId, ipAddress, userAgent) => {
    try {
        if (!enrolledUserId || !eventEditionId) return;

        let acceptedTerms = [];
        if (typeof acceptedTermsInput === 'string') {
            try {
                acceptedTerms = JSON.parse(acceptedTermsInput);
            } catch (e) {
                acceptedTerms = [];
            }
        } else if (Array.isArray(acceptedTermsInput)) {
            acceptedTerms = acceptedTermsInput;
        }

        let numericUserId = null;
        try {
            const [uRows] = await db.promise().query(
                'SELECT user_id FROM users WHERE geek_user_id = ? OR user_id = ? LIMIT 1',
                [geekUserId, geekUserId]
            );
            if (uRows && uRows.length > 0) {
                numericUserId = uRows[0].user_id;
            }
        } catch (uErr) {
            console.error("Error obteniendo numericUserId para term acceptances:", uErr);
        }

        const [editionTerms] = await db.promise().query(
            `SELECT event_edition_term_id, title, content, is_required
             FROM event_edition_terms
             WHERE event_edition_id = ?`,
            [eventEditionId]
        );

        if (!editionTerms || editionTerms.length === 0) {
            return;
        }

        const acceptedMap = new Map();
        acceptedTerms.forEach(item => {
            if (typeof item === 'object' && item !== null) {
                const termId = item.termId || item.event_edition_term_id || item.id;
                const accepted = item.isAccepted !== undefined ? Boolean(item.isAccepted) : true;
                if (termId) acceptedMap.set(Number(termId), accepted);
            } else if (typeof item === 'number' || typeof item === 'string') {
                acceptedMap.set(Number(item), true);
            }
        });

        for (const term of editionTerms) {
            const termId = Number(term.event_edition_term_id);
            const isAccepted = acceptedMap.has(termId) ? acceptedMap.get(termId) : (term.is_required ? true : false);

            if (isAccepted) {
                await db.promise().query(
                    `INSERT INTO event_edition_enrolled_user_terms (
                        event_edition_enrolled_user_id,
                        event_edition_term_id,
                        user_id,
                        is_accepted,
                        accepted_content_snapshot,
                        ip_address,
                        user_agent,
                        accepted_at
                    ) VALUES (?, ?, ?, 1, ?, ?, ?, NOW())`,
                    [
                        enrolledUserId,
                        termId,
                        numericUserId,
                        term.content,
                        ipAddress ? String(ipAddress).slice(0, 45) : null,
                        userAgent ? String(userAgent).slice(0, 255) : null
                    ]
                );
            }
        }
    } catch (err) {
        console.error("Error al registrar aceptación de términos:", err);
    }
};

const getEnrolledUserAcceptedTerms = (enrolledUserId) => {
    return new Promise(function (resolve, reject) {
        const queryString = `
            SELECT 
                eeut.enrolled_term_acceptance_id,
                eeut.event_edition_enrolled_user_id,
                eeut.event_edition_term_id,
                eeut.user_id,
                eeut.is_accepted,
                eeut.accepted_content_snapshot,
                eeut.ip_address,
                eeut.user_agent,
                eeut.accepted_at,
                eet.title AS term_title,
                tc.code AS category_code,
                tc.name AS category_name
            FROM event_edition_enrolled_user_terms eeut
            LEFT JOIN event_edition_terms eet ON eet.event_edition_term_id = eeut.event_edition_term_id
            LEFT JOIN term_categories tc ON tc.term_category_id = eet.term_category_id
            WHERE eeut.event_edition_enrolled_user_id = ?
            ORDER BY eeut.enrolled_term_acceptance_id ASC;
        `;
        db.query(queryString, [enrolledUserId], function (err, result) {
            if (err) {
                console.error("Error in getEnrolledUserAcceptedTerms:", err);
                return reject(err);
            }
            resolve(result || []);
        });
    });
};

const formatSpanishEventDate = (rawDate) => {
    if (!rawDate) return '';
    const d = new Date(rawDate);
    if (isNaN(d.getTime())) return '';
    const months = [
        'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
    ];
    return `${d.getDate()} de ${months[d.getMonth()]} de ${d.getFullYear()}`;
};

const getEventSeoMeta = async (slug, eventEditionId = null) => {
    const cleanSlug = slug ? String(slug).trim() : '';
    const cleanEditionId = (eventEditionId && /^\d+$/.test(String(eventEditionId).trim()))
        ? parseInt(String(eventEditionId).trim(), 10)
        : null;

    if (!cleanSlug && !cleanEditionId) return null;

    const whereParts = [];
    const params = [];
    if (cleanSlug) {
        whereParts.push('e.slug = ?');
        params.push(cleanSlug);
    }
    if (cleanEditionId) {
        whereParts.push('ee.event_edition_id = ?');
        params.push(cleanEditionId);
    }
    const whereClause = whereParts.join(' AND ');

    let rows = [];
    try {
        const [res] = await db.promise().query(
            `SELECT e.event_id, e.slug, e.title, e.short_description,
                    ee.event_edition_id, ee.description AS edition,
                    ee.meta_title, ee.meta_description,
                    ee.featured_image, ee.banner_image,
                    ee.distances, ee.departure_date, ee.departure_place_name, ee.arrival_place_name
             FROM events e
             INNER JOIN event_edition ee ON ee.event_id = e.event_id
             WHERE ${whereClause}
             ORDER BY ee.event_edition_id DESC
             LIMIT 1`,
            params
        );
        rows = res;
    } catch (err) {
        // Fallback por si las columnas meta_title / meta_description aún no se han creado en BD
        if (err && err.code === 'ER_BAD_FIELD_ERROR') {
            const [res] = await db.promise().query(
                `SELECT e.event_id, e.slug, e.title, e.short_description,
                        ee.event_edition_id, ee.description AS edition,
                        NULL AS meta_title, NULL AS meta_description,
                        ee.featured_image, ee.banner_image,
                        ee.distances, ee.departure_date, ee.departure_place_name, ee.arrival_place_name
                 FROM events e
                 INNER JOIN event_edition ee ON ee.event_id = e.event_id
                 WHERE ${whereClause}
                 ORDER BY ee.event_edition_id DESC
                 LIMIT 1`,
                params
            );
            rows = res;
        } else {
            throw err;
        }
    }

    if (!rows || rows.length === 0) return null;

    const row = rows[0];
    const apiPublic = String(process.env.API_PUBLIC || 'https://api.sumandokilometros.com.ve').replace(/\/+$/, '');
    const appPublic = String(process.env.APP_URL || 'https://sumandokilometros.com.ve').replace(/\/+$/, '');

    const eventTitle = String(row.title || 'Evento').trim();
    const edition = row.edition ? String(row.edition).trim() : '';
    const distances = row.distances ? String(row.distances).trim() : '';
    const departureDateStr = formatSpanishEventDate(row.departure_date);
    const departurePlace = row.departure_place_name ? String(row.departure_place_name).trim() : '';
    const shortDesc = row.short_description ? String(row.short_description).trim() : '';

    const defaultTitle = `${eventTitle}${edition ? ` (${edition})` : ''} | Sumando Kilómetros`;

    let defaultDescription = '';
    if (shortDesc) {
        defaultDescription = shortDesc;
    } else {
        const parts = [`Inscríbete en ${eventTitle}${edition ? ` ${edition}` : ''}.`];
        if (distances) parts.push(`Distancias: ${distances}.`);
        if (departureDateStr) parts.push(`Fecha: ${departureDateStr}.`);
        if (departurePlace) parts.push(`Salida: ${departurePlace}.`);
        parts.push('¡Asegura tu cupo en Sumando Kilómetros!');
        defaultDescription = parts.join(' ');
    }

    const finalTitle = (row.meta_title && String(row.meta_title).trim() !== '')
        ? String(row.meta_title).trim()
        : defaultTitle;
    const finalDescription = (row.meta_description && String(row.meta_description).trim() !== '')
        ? String(row.meta_description).trim()
        : defaultDescription;

    const hasImage = Boolean(
        (row.featured_image && String(row.featured_image).trim() !== '') ||
        (row.banner_image && String(row.banner_image).trim() !== '')
    );

    const ogImageUrl = hasImage
        ? `${apiPublic}/events/og-image/${row.event_edition_id}`
        : `${apiPublic}/images/banners/baner_hiking.webp`;

    const rawImagePath = row.featured_image || row.banner_image || '';
    const rawImageUrl = rawImagePath
        ? `${apiPublic}/images/events/${String(rawImagePath).replace(/^\/+/, '')}`
        : `${apiPublic}/images/banners/baner_hiking.webp`;

    const canonicalUrl = `${appPublic}/event/${encodeURIComponent(row.slug)}${cleanEditionId ? `?eventEditionId=${row.event_edition_id}` : ''}`;

    return {
        eventId: row.event_id,
        eventEditionId: row.event_edition_id,
        slug: row.slug,
        eventTitle,
        edition,
        title: finalTitle,
        description: finalDescription,
        image: ogImageUrl,
        rawImage: rawImageUrl,
        imageType: hasImage ? 'image/jpeg' : 'image/webp',
        imageWidth: 1200,
        imageHeight: 630,
        url: canonicalUrl,
        siteName: 'Sumando Kilómetros'
    };
};

const getEventOgImagePath = async (eventEditionId) => {
    const cleanId = parseInt(eventEditionId, 10);
    if (isNaN(cleanId)) return null;
    const [rows] = await db.promise().query(
        `SELECT featured_image, banner_image FROM event_edition WHERE event_edition_id = ? LIMIT 1`,
        [cleanId]
    );
    if (!rows || rows.length === 0) return null;
    return rows[0].featured_image || rows[0].banner_image || null;
};

module.exports = {
    activeEvents,
    checkPermissionSeeParticipantsList,
    checkPoint,
    donationEventParticipantsList,
    eventAdditionalAccessories,
    eventDataForStorage,
    eventDetail,
    eventEditionContacts,
    eventEditionCurrencies,
    eventEditionUserKitItems,
    eventEditionUserPurchasedAccessories,
    eventEditionPaymethods,
    eventEditionPaymethodDetail,
    eventModalities,
    eventModalityKits,
    getEditionAccessoriesList,
    getEventEditionPurchasedAccessoriesMap,
    getEventOgImagePath,
    getEventSeoMeta,
    kitItems,
    kitItemsExchange,
    payEventParticipantsList,
    updateUserEnrollmentInstallments,
    calculateInstallmentsBreakdown,
    userEnroll,
    userEnrolled,
    userEnrolledQRCode,
    eventStatistics,
    getTermCategories,
    getEditionTerms,
    recordAcceptedTerms,
    getEnrolledUserAcceptedTerms
}