<?php
/**
 * Tele90: nube propia para la sección TV (listas, favoritos, guías, canales por
 * apartado y canales de repuesto de todos los perfiles).
 *
 * - Cada «nube» tiene un código aleatorio (t90-xxxx-xxxx-xxxx-xxxx, 80 bits). Quien
 *   tiene el código puede leerla y guardarla: no se comparte con nadie más.
 * - Los datos se guardan comprimidos FUERA de la carpeta pública de la web
 *   (../../tele90-data), así que al publicar una versión nueva no se borran.
 * - Se guarda también la versión anterior (.bak) por si acaso.
 * - El código se recuerda en una cookie del servidor (10 años): si el navegador
 *   borra los datos de la web, la app lo recupera y restaura todo sola.
 *
 * GET  sync.php?ping=1            → { ok, code }   (code: el de la cookie, si hay)
 * GET  sync.php?id=CODE&meta=1    → { savedAt, size } o 404
 * GET  sync.php?id=CODE           → la nube (JSON) o 404
 * POST sync.php?id=CODE  (JSON)   → { ok, savedAt }
 * GET  sync.php?forget=1          → borra la cookie de este navegador
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const COOKIE = 't90nube';
const CODE_RE = '/^t90-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/';
const MAX_BYTES = 40 * 1024 * 1024;

function out(int $status, array $data): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function remember(string $code): void
{
    setcookie(COOKIE, $code, [
        'expires' => time() + 10 * 365 * 86400,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

$dir = dirname(__DIR__, 2) . '/tele90-data';
if (!is_dir($dir) && !@mkdir($dir, 0700, true)) {
    out(500, ['error' => 'No se puede crear la carpeta de datos.']);
}

if (isset($_GET['ping'])) {
    $c = $_COOKIE[COOKIE] ?? '';
    out(200, ['ok' => true, 'code' => is_string($c) && preg_match(CODE_RE, $c) ? $c : null]);
}

if (isset($_GET['forget'])) {
    setcookie(COOKIE, '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    out(200, ['ok' => true]);
}

$id = is_string($_GET['id'] ?? null) ? $_GET['id'] : '';
if (!preg_match(CODE_RE, $id)) {
    out(400, ['error' => 'Código no válido.']);
}
$file = "$dir/$id.json.gz";
$meta = "$dir/$id.meta.json";

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if (!is_file($file)) {
        out(404, ['error' => 'No hay nada guardado con ese código.']);
    }
    remember($id);
    if (isset($_GET['meta'])) {
        $m = is_file($meta) ? json_decode((string) file_get_contents($meta), true) : null;
        out(200, is_array($m) ? $m : ['savedAt' => gmdate('c', (int) filemtime($file))]);
    }
    $raw = gzdecode((string) file_get_contents($file));
    if ($raw === false) {
        out(500, ['error' => 'La copia guardada está dañada.']);
    }
    http_response_code(200);
    echo $raw;
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($len <= 0 || $len > MAX_BYTES) {
        out(413, ['error' => 'Demasiado grande (máximo 40 MB).']);
    }
    $raw = (string) file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data) || ($data['app'] ?? '') !== 'tele90' || ($data['kind'] ?? '') !== 'nube-tv' || !is_array($data['profiles'] ?? null)) {
        out(400, ['error' => 'Eso no es una nube de Tele90.']);
    }
    $savedAt = is_string($data['savedAt'] ?? null) ? $data['savedAt'] : gmdate('c');
    // Cuántas listas trae: una nube con listas no se pisa con una vacía (salvo ?force=1)
    $lists = 0;
    foreach ($data['profiles'] as $p) {
        $l = $p['data']['tv-lists'] ?? null;
        if (is_array($l)) {
            $lists += count($l);
        }
    }
    $prev = is_file($meta) ? json_decode((string) file_get_contents($meta), true) : null;
    if ($lists === 0 && is_array($prev) && ($prev['lists'] ?? 0) > 0 && !isset($_GET['force'])) {
        out(409, ['error' => 'La nube tiene listas y esto viene vacío: no se sobrescribe.']);
    }
    $tmp = "$file.tmp";
    if (@file_put_contents($tmp, gzencode($raw, 6), LOCK_EX) === false) {
        out(500, ['error' => 'No se pudo guardar.']);
    }
    if (is_file($file)) {
        @copy($file, "$dir/$id.bak.json.gz");
    }
    rename($tmp, $file);
    file_put_contents($meta, json_encode(['savedAt' => $savedAt, 'size' => strlen($raw), 'lists' => $lists]), LOCK_EX);
    remember($id);
    out(200, ['ok' => true, 'savedAt' => $savedAt]);
}

out(405, ['error' => 'Método no permitido.']);
