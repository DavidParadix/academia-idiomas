<?php
// api/payphone-confirm.php
require_once __DIR__ . "/config.php";

define("PAYPHONE_TOKEN", getenv("PAYPHONE_TOKEN") ?: "TU_PAYPHONE_TOKEN");

$raw = file_get_contents("php://input");
$input = json_decode($raw, true);

$id = intval($input["id"] ?? 0);
$clientTxId = trim($input["clientTxId"] ?? "");

if ($id <= 0 || $clientTxId === "") {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "Faltan parámetros id o clientTxId."]);
    exit;
}

$ch = curl_init("https://pay.payphonetodoesposible.com/api/button/V2/Confirm");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        "Content-Type: application/json",
        "Authorization: Bearer " . PAYPHONE_TOKEN
    ],
    CURLOPT_POSTFIELDS => json_encode([
        "id" => $id,
        "clientTxId" => $clientTxId
    ]),
    CURLOPT_TIMEOUT => 25
]);

$res = curl_exec($ch);
$err = curl_error($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($res === false) {
    http_response_code(502);
    echo json_encode(["ok" => false, "error" => "Error al confirmar con PayPhone: " . $err]);
    exit;
}

$data = json_decode($res, true);
$aprobado = (($data["transactionStatus"] ?? 0) === 3) || (($data["statusCode"] ?? 0) === 3);

echo json_encode([
    "ok" => true,
    "aprobado" => $aprobado,
    "estadoTexto" => $data["transactionStatusDescription"] ?? ($aprobado ? "Approved" : "Pending/Rejected"),
    "autorizacion" => $data["authorizationCode"] ?? null,
    "raw" => $data
]);