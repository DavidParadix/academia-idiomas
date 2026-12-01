<?php
// api/config.php
header("Content-Type: application/json; charset=UTF-8");
header("Access-Control-Allow-Origin: *"); // En producción, cámbialo al dominio de tu web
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

// Mejor aún: leer desde variable de entorno del servidor/panel si está disponible
define("GEMINI_API_KEY", getenv("GEMINI_API_KEY") ?: "TU_GEMINI_API_KEY");
define("GEMINI_MODEL", "gemini-2.5-flash");