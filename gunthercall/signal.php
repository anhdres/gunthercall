<?php
// Gunthercall handshake. Introduces the browsers in a room to each other, then
// stays out of the way: audio and video never pass through this file.
declare(strict_types=1);

const SEAT_TTL = 25;          // seconds without contact before a seat frees up
const MAX_BODY = 262144;
const MAX_SEATS = 4;
const MAX_QUEUE = 600;
const MAX_ROOMS = 300;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-LiteSpeed-Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');

function reply(array $body, int $code = 200): never {
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_SLASHES);
    exit;
}

$config = is_file(__DIR__ . '/config.php') ? (array) require __DIR__ . '/config.php' : [];
$dir = __DIR__ . '/data';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    // Opening signal.php in a browser gives a quick health check.
    $writable = (is_dir($dir) || @mkdir($dir, 0700)) && is_writable($dir);
    reply([
        'gunthercall' => $writable ? 'ok' : 'the data folder is not writable',
        'php' => PHP_VERSION,
        'relay' => relay_kind($config) ?? 'not set up',
    ]);
}

$raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if ($raw === false || strlen($raw) > MAX_BODY) reply(['error' => 'too_big'], 413);
$in = json_decode($raw, true);
if (!is_array($in)) reply(['error' => 'bad_request'], 400);

$room = $in['room'] ?? '';
$key  = $in['key'] ?? '';
$sid  = $in['sid'] ?? '';
$act  = $in['act'] ?? 'sync';
if (!is_string($room) || !preg_match('/^[a-z0-9-]{4,64}$/D', $room)
    || !is_string($key) || !preg_match('/^[a-z0-9]{16,64}$/D', $key)
    || !is_string($sid) || !preg_match('/^[a-z0-9]{8,64}$/D', $sid)) {
    reply(['error' => 'bad_request'], 400);
}
$allowed = $config['allowed_rooms'] ?? [];
if ($allowed && !in_array($room, $allowed, true)) reply(['state' => 'not_allowed']);

if (!is_dir($dir)) @mkdir($dir, 0700);
if (!is_writable($dir)) reply(['error' => 'data_not_writable'], 500);

$file = $dir . '/room-' . hash('sha256', $room) . '.json';
$now = time();

if (!is_file($file)) {
    if ($act === 'leave') reply(['state' => 'left']);
    $rooms = glob($dir . '/room-*.json') ?: [];
    // Files are only ever a few hours of handshake leftovers.
    foreach ($rooms as $i => $f) {
        if ((int) @filemtime($f) < $now - 21600) { @unlink($f); unset($rooms[$i]); }
    }
    if (count($rooms) >= MAX_ROOMS) reply(['error' => 'busy'], 503);
}

$fh = fopen($file, 'c+');
if (!$fh || !flock($fh, LOCK_EX)) reply(['error' => 'storage'], 500);
$s = json_decode(stream_get_contents($fh) ?: '', true);
if (!is_array($s)) $s = ['seats' => [], 'n' => 0, 'msgs' => []];

foreach ($s['seats'] as $id => $seat) {
    if ($seat['seen'] < $now - SEAT_TTL) unset($s['seats'][$id]);
}

$state = 'ok';
$out = ['state' => 'ok', 'locked' => (bool) $allowed];
$joined = false;

if ($act === 'leave') {
    if (isset($s['seats'][$sid]) && hash_equals($s['seats'][$sid]['key'], $key)) unset($s['seats'][$sid]);
    $state = 'left';
} elseif (!isset($s['seats'][$sid])) {
    // The same browser tab coming back after a refresh takes its old seat.
    $old = null;
    foreach ($s['seats'] as $id => $seat) if (hash_equals($seat['key'], $key)) $old = $id;
    if ($old !== null && $act === 'join') { unset($s['seats'][$old]); $old = null; }
    if ($old !== null) $state = 'replaced';
    elseif (count($s['seats']) >= MAX_SEATS) $state = 'full';
    else { $s['seats'][$sid] = ['key' => $key, 'seen' => $now, 'last' => 0]; $joined = true; }
} elseif (!hash_equals($s['seats'][$sid]['key'], $key)) {
    $state = 'full';
}

$s['msgs'] = array_values(array_filter($s['msgs'],
    fn($m) => isset($s['seats'][$m['to']], $s['seats'][$m['from']])));

if ($state === 'ok') {
    $me = &$s['seats'][$sid];
    $me['seen'] = $now;
    $peers = [];
    foreach ($s['seats'] as $id => $_) if ((string) $id !== $sid) $peers[] = (string) $id;

    // Each message has a rising number from its sender, so a retried request
    // never delivers anything twice.
    foreach (is_array($in['out'] ?? null) ? $in['out'] : [] as $m) {
        if (!is_array($m) || !is_int($m['m'] ?? null) || $m['m'] <= $me['last']) continue;
        $me['last'] = $m['m'];
        if (!in_array($m['to'] ?? null, $peers, true) || count($s['msgs']) >= MAX_QUEUE) continue;
        $s['msgs'][] = ['n' => ++$s['n'], 'to' => $m['to'], 'from' => $sid, 'd' => $m['d'] ?? null];
    }
    $ack = is_int($in['ack'] ?? null) ? $in['ack'] : 0;
    $s['msgs'] = array_values(array_filter($s['msgs'], fn($m) => $m['to'] !== $sid || $m['n'] > $ack));

    $out['peers'] = $peers;
    $out['got'] = $me['last'];
    $out['msgs'] = [];
    foreach ($s['msgs'] as $m) if ($m['to'] === $sid) $out['msgs'][] = ['n' => $m['n'], 'from' => $m['from'], 'd' => $m['d']];
    unset($me);
}
$out['state'] = $state;

rewind($fh);
ftruncate($fh, 0);
fwrite($fh, json_encode($s, JSON_UNESCAPED_SLASHES));
fflush($fh);
flock($fh, LOCK_UN);
fclose($fh);

if ($state === 'ok' && ($joined || !empty($in['wantIce']))) $out += ice_servers($config, $dir, $room);
reply($out);

// ---------------------------------------------------------------------------

function relay_kind(array $c): ?string {
    if (!empty($c['cloudflare_key_id']) && !empty($c['cloudflare_api_token'])) return 'cloudflare';
    if (!empty($c['metered_domain']) && !empty($c['metered_api_key'])) return 'metered';
    if (!empty($c['turn_servers'])) return 'custom';
    return null;
}

function ice_servers(array $c, string $dir, string $room): array {
    $stun = [['urls' => ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302']]];
    $kind = relay_kind($c);
    $only = $c['relay_rooms'] ?? [];
    if ($only && !in_array($room, $only, true)) $kind = null;
    if ($kind === null) return ['ice' => $stun, 'relay' => 'none'];
    if ($kind === 'custom') return ['ice' => array_merge($stun, $c['turn_servers']), 'relay' => 'ok'];

    // Credentials are fetched here so the secret never reaches a browser.
    $cache = $dir . '/relay-' . md5(json_encode($c)) . '.json';
    if (is_file($cache) && filemtime($cache) > time() - 3600) {
        $list = json_decode((string) file_get_contents($cache), true);
        if ($list) return ['ice' => array_merge($stun, $list), 'relay' => 'ok'];
    }
    if ($kind === 'cloudflare') {
        $res = http('https://rtc.live.cloudflare.com/v1/turn/keys/' . rawurlencode($c['cloudflare_key_id'])
            . '/credentials/generate-ice-servers', $c['cloudflare_api_token'], '{"ttl":86400}');
        $list = $res['iceServers'] ?? null;
        if (isset($list['urls'])) $list = [$list];
    } else {
        $list = http('https://' . $c['metered_domain'] . '/api/v1/turn/credentials?apiKey='
            . rawurlencode($c['metered_api_key']));
    }
    $clean = [];
    foreach (is_array($list) ? $list : [] as $srv) {
        if (!is_array($srv) || empty($srv['username']) || empty($srv['credential'])) continue;
        // Browsers block port 53, and trying it only slows the connection down.
        $urls = array_values(array_filter((array) ($srv['urls'] ?? $srv['url'] ?? []),
            fn($u) => is_string($u) && !preg_match('/:53(\?|$)/', $u)));
        if ($urls) $clean[] = ['urls' => $urls, 'username' => $srv['username'], 'credential' => $srv['credential']];
    }
    if (!$clean) return ['ice' => $stun, 'relay' => 'error'];
    @file_put_contents($cache, json_encode($clean), LOCK_EX);
    return ['ice' => array_merge($stun, $clean), 'relay' => 'ok'];
}

function http(string $url, ?string $bearer = null, ?string $post = null): ?array {
    $headers = ['Accept: application/json'];
    if ($bearer) $headers[] = 'Authorization: Bearer ' . $bearer;
    if ($post !== null) $headers[] = 'Content-Type: application/json';
    $opts = ['method' => $post !== null ? 'POST' : 'GET', 'header' => implode("\r\n", $headers), 'timeout' => 5];
    if ($post !== null) $opts['content'] = $post;
    if (function_exists('curl_init')) {
        $h = curl_init($url);
        curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 5, CURLOPT_HTTPHEADER => $headers]);
        if ($post !== null) curl_setopt($h, CURLOPT_POSTFIELDS, $post);
        $body = curl_exec($h);
    } else {
        $body = @file_get_contents($url, false, stream_context_create(['http' => $opts]));
    }
    $json = is_string($body) ? json_decode($body, true) : null;
    return is_array($json) ? $json : null;
}
