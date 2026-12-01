<?php
// api/config.php
header("Content-Type: application/json; charset=UTF-8");

$origenesPermitidos = [
    "https://davidparadix.github.io",
    "http://localhost:5500",
    "http://127.0.0.1:5500"
];

$origin = $_SERVER["HTTP_ORIGIN"] ?? "";
if (in_array($origin, $origenesPermitidos, true)) {
    header("Access-Control-Allow-Origin: {$origin}");
} else {
    header("Access-Control-Allow-Origin: https://davidparadix.github.io");
}

header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");

if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
    http_response_code(200);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    http_response_code(405);
    echo json_encode(["ok" => false, "error" => "Método no permitido. Usa POST."]);
    exit;
}

define("GEMINI_API_KEY", getenv("GEMINI_API_KEY") ?: "");
define("GEMINI_MODEL", "gemini-2.5-flash");
