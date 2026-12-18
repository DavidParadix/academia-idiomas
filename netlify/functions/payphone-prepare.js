const crypto = require("crypto");

const PAYPHONE_PREPARE_URL =
  "https://pay.payphonetodoesposible.com/api/button/Prepare";

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      },
      body: "",
    };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const token = process.env.PAYPHONE_TOKEN;
    const storeId = process.env.PAYPHONE_STORE_ID;
    const returnUrl =
      process.env.PAYPHONE_RETURN_URL ||
      "https://tu-sitio.netlify.app/pages/estudiante_3.html?payphone=return";

    if (!token || !storeId) {
      return {
        statusCode: 500,
        body: JSON.stringify({
          error: "Faltan PAYPHONE_TOKEN o PAYPHONE_STORE_ID en Netlify.",
        }),
      };
    }

    const body = JSON.parse(event.body || "{}");
    const montoUsd = Number(body.monto);
    if (!Number.isFinite(montoUsd) || montoUsd <= 0) {
      return { statusCode: 400, body: JSON.stringify({ error: "Monto inválido." }) };
    }

    const amount = Math.round(montoUsd * 100);
    const taxRate = Number(process.env.PAYPHONE_TAX_RATE || 0); // ej. 0.15 si aplica IVA
    const tax = Math.round(amount * taxRate);
    const amountWithoutTax = Math.max(0, amount - tax);

    const clientTxId = `LIYA-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

    const payload = {
      amount,
      amountWithoutTax,
      tax,
      currency: "USD",
      clientTransactionId: clientTxId,
      responseUrl: returnUrl,
      cancellationUrl: returnUrl,
      reference: String(body.concepto || "LIYA Academy Tuition").slice(0, 100),
      storeId,
    };

    const resp = await fetch(PAYPHONE_PREPARE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        statusCode: resp.status,
        body: JSON.stringify({
          error: data.message || "Error al preparar el pago en PayPhone.",
          detalle: data,
        }),
      };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: true,
        clientTransactionId: clientTxId,
        transactionId: data.transactionId || null,
        payWithCardUrl: data.payWithCardUrl || data.url || null,
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || "Error interno." }),
    };
  }
};
