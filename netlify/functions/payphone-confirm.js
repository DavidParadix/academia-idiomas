const PAYPHONE_CONFIRM_URL =
  "https://pay.payphonetodoesposible.com/api/button/V2/Confirm";

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const token = process.env.PAYPHONE_TOKEN;
    if (!token) {
      return {
        statusCode: 500,
        body: JSON.stringify({ error: "Falta PAYPHONE_TOKEN en Netlify." }),
      };
    }

    const { id, clientTxId } = JSON.parse(event.body || "{}");
    if (!id || !clientTxId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Faltan id y clientTxId." }),
      };
    }

    const resp = await fetch(PAYPHONE_CONFIRM_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: Number(id), clientTxId: String(clientTxId) }),
    });

    const data = await resp.json().catch(() => ({}));
    return {
      statusCode: resp.status,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: resp.ok,
        aprobado: data.transactionStatus === "Approved",
        estado: data.transactionStatus || "Unknown",
        data,
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || "Error confirmando pago." }),
    };
  }
};
