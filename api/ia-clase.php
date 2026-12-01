<?php
// api/ia-clase.php
require_once __DIR__ . "/config.php";

$rawInput = file_get_contents("php://input");
$data = json_decode($rawInput, true);

if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "JSON inválido."]);
    exit;
}

$idioma = trim($data["idioma"] ?? "");
$nivel = trim($data["nivel"] ?? "");
$tema = trim($data["tema"] ?? "");
$tipoActividad = trim($data["tipoActividad"] ?? "guia_clase");
$instruccionesExtra = trim($data["instruccionesExtra"] ?? "");

if ($idioma === "" || $nivel === "" || $tema === "") {
    http_response_code(400);
    echo json_encode([
        "ok" => false,
        "error" => "Debes indicar idioma, nivel y tema."
    ]);
    exit;
}

if (GEMINI_API_KEY === "TU_GEMINI_API_KEY" || GEMINI_API_KEY === "") {
    http_response_code(500);
    echo json_encode([
        "ok" => false,
        "error" => "Falta configurar GEMINI_API_KEY en el servidor."
    ]);
    exit;
}

$promptSistema = "Eres un asistente pedagógico experto en enseñanza de idiomas. "
    . "Crea materiales claros, prácticos y listos para usar en una clase en vivo o para compartir con estudiantes. "
    . "Usa formato Markdown limpio con títulos, viñetas y soluciones al final cuando haya ejercicios.";

$promptUsuario = "Idioma objetivo: {$idioma}\n"
    . "Nivel del estudiante: {$nivel}\n"
    . "Tipo de recurso solicitado: {$tipoActividad}\n"
    . "Tema de la clase o tarea: {$tema}\n"
    . ($instruccionesExtra !== "" ? "Indicaciones adicionales del profesor: {$instruccionesExtra}\n" : "")
    . "Genera el recurso completo adaptando el vocabulario y la complejidad gramatical al nivel {$nivel}.";

$payload = [
    "systemInstruction" => [
        "parts" => [
            ["text" => $promptSistema]
        ]
    ],
    "contents" => [
        [
            "parts" => [
                ["text" => $promptUsuario]
            ]
        ]
    ],
    "generationConfig" => [
        "temperature" => 0.7,
        "maxOutputTokens" => 2048
    ]
];

$url = "https://generativelanguage.googleapis.com/v1beta/models/"
    . GEMINI_MODEL
    . ":generateContent?key="
    . urlencode(GEMINI_API_KEY);

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ["Content-Type: application/json"],
    CURLOPT_POSTFIELDS => json_encode($payload),
    CURLOPT_TIMEOUT => 30
]);

$response = curl_exec($ch);
$curlError = curl_error($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($response === false) {
    http_response_code(502);
    echo json_encode(["ok" => false, "error" => "Error de conexión con la IA: " . $curlError]);
    exit;
}

$decoded = json_decode($response, true);

if ($httpCode < 200 || $httpCode >= 300) {
    $msg = $decoded["error"]["message"] ?? "Error en la respuesta de Gemini (HTTP {$httpCode}).";
    http_response_code(502);
    echo json_encode(["ok" => false, "error" => $msg]);
    exit;
}

$textoGenerado = $decoded["candidates"][0]["content"]["parts"][0]["text"] ?? "";

if ($textoGenerado === "") {
    http_response_code(502);
    echo json_encode(["ok" => false, "error" => "La IA no devolvió contenido."]);
    exit;
}

echo json_encode([
    "ok" => true,
    "tituloSugerido" => "{$idioma} ({$nivel}) - {$tema}",
    "idioma" => $idioma,
    "nivel" => $nivel,
    "tipoActividad" => $tipoActividad,
    "contenido" => $textoGenerado
]);