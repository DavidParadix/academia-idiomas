<?php
// api/payphone-init.php
require_once __DIR__ . "/config.php";

define("PAYPHONE_TOKEN", getenv("PAYPHONE_TOKEN") ?: "TU_PAYPHONE_TOKEN");
define("PAYPHONE_STORE_ID", getenv("PAYPHONE_STORE_ID") ?: "TU_STORE_ID");

$raw = file_get_contents("php://input");
$input = json_decode($raw, true);

if (!is_array($input)) {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "JSON inválido."]);
    exit;
}

// Montos en PayPhone suelen expresarse en centavos (ej. $25.00 => amount: 2500, amountWithoutTax: 2500)
$montoDolares = floatval($input["monto"] ?? 0);
$concepto = trim($input["concepto"] ?? "Mensualidad Academia de Idiomas");
$clientTxId = preg_replace("/[^a-zA-Z0-9_-]/", "", $input["clientTxId"] ?? "");

if ($montoDolares <= 0 || $clientTxId === "") {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "Monto o identificador de transacción inválido."]);
    exit;
}

$centavos = (int) round($montoDolares * 100);
$protocolo = (!empty($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] !== "off") ? "https" : "http";
$host = $_SERVER["HTTP_HOST"] ?? "localhost";
$responseUrl = filter_var($input["responseUrl"] ?? "", FILTER_VALIDATE_URL)
    ?: "https://davidparadix.github.io/academia-idiomas/panel/estudiante.html";

$payload = [
    "amount" => $centavos,
    "amountWithoutTax" => $centavos,
    "amountWithTax" => 0,
    "tax" => 0,
    "service" => 0,
    "tip" => 0,
    "currency" => "USD",
    "clientTransactionId" => $clientTxId,
    "storeId" => PAYPHONE_STORE_ID,
    "reference" => substr($concepto, 0, 100),
    "responseUrl" => $responseUrl
];

$ch = curl_init("https://pay.payphonetodoesposible.com/api/button/Prepare");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        "Content-Type: application/json",
        "Authorization: Bearer " . PAYPHONE_TOKEN
    ],
    CURLOPT_POSTFIELDS => json_encode($payload),
    CURLOPT_TIMEOUT => 25
]);

$res = curl_exec($ch);
$err = curl_error($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($res === false) {
    http_response_code(502);
    echo json_encode(["ok" => false, "error" => "Error de red con PayPhone: " . $err]);
    exit;
}

$data = json_decode($res, true);
if ($code < 200 || $code >= 300 || empty($data["payWithCard"])) {
    http_response_code(502);
    echo json_encode([
        "ok" => false,
        "error" => $data["message"] ?? "No se pudo iniciar el pago con tarjeta.",
        "detalle" => $data
    ]);
    exit;
}

echo json_encode([
    "ok" => true,
    "paymentId" => $data["paymentId"] ?? null,
    "payWithCardUrl" => $data["payWithCard"]
]);
