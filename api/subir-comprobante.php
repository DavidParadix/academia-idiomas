<?php
// api/subir-comprobante.php
require_once __DIR__ . "/config.php";

if (!isset($_FILES["comprobante"]) || $_FILES["comprobante"]["error"] !== UPLOAD_ERR_OK) {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "Archivo no recibido o con error."]);
    exit;
}

$archivo = $_FILES["comprobante"];
$maxBytes = 5 * 1024 * 1024; // 5 MB

if ($archivo["size"] > $maxBytes) {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "El comprobante supera los 5 MB."]);
    exit;
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = $finfo->file($archivo["tmp_name"]);

$permitidos = [
    "image/jpeg" => "jpg",
    "image/png"  => "png",
    "image/webp" => "webp",
    "application/pdf" => "pdf"
];

if (!isset($permitidos[$mime])) {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "Solo se permiten imágenes JPG, PNG, WEBP o PDF."]);
    exit;
}

$carpetaDestino = __DIR__ . "/../uploads/comprobantes/";
if (!is_dir($carpetaDestino)) {
    mkdir($carpetaDestino, 0755, true);
}

$nombreSeguro = "comp_" . uniqid("", true) . "." . $permitidos[$mime];
$rutaFinal = $carpetaDestino . $nombreSeguro;

if (!move_uploaded_file($archivo["tmp_name"], $rutaFinal)) {
    http_response_code(500);
    echo json_encode(["ok" => false, "error" => "No se pudo guardar el archivo en el servidor."]);
    exit;
}

$protocolo = (!empty($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] !== "off") ? "https" : "http";
$host = $_SERVER["HTTP_HOST"] ?? "localhost";
$urlPublica = "{$protocolo}://{$host}/uploads/comprobantes/{$nombreSeguro}";

echo json_encode([
    "ok" => true,
    "url" => $urlPublica
]);