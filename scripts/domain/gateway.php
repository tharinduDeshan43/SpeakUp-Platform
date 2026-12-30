<?php
declare(strict_types=1);
// SPEAKUP_EMAIL_OTP — landing pages are public, staff sessions require emailed codes.
// The app and database still listen only on private Unix sockets.
const HOST = 'preview.example.invalid';
const ORIGIN = 'https://' . HOST;
const PREFIX = '/speakup-test/';
const ROOT = '/home/test-account/speakup-test';
const SITES = [
    'website' => ['market', 'http://127.0.0.1:45100'],
    'company' => ['staff', 'http://127.0.0.2:45101'],
    'report' => ['portal', 'http://127.0.0.3:45102'],
    'platform' => ['platform', 'http://127.0.0.4:45103'],
];
umask(0077);
header('Cache-Control: private, no-store');
// Native form POSTs need an Origin for the same-site check below.
header('Referrer-Policy: same-origin');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow, noarchive');
header('X-Frame-Options: DENY');
header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
header("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'");

function fail(int $status, string $message): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error'=>$message]);
    exit;
}

if (($_SERVER['HTTPS'] ?? '') !== 'on' || ($_SERVER['HTTP_HOST'] ?? '') !== HOST)
    fail(404,'Unavailable.');
$uri = explode('?',$_SERVER['REQUEST_URI'] ?? '',2)[0];
if (!str_starts_with($uri,PREFIX)) fail(404,'Unavailable.');
$route = substr($uri,strlen(PREFIX));
$method = $_SERVER['REQUEST_METHOD'];
if (!in_array($method,['GET','HEAD','POST'],true)) fail(405,'Request refused.');
if ($method === 'POST' && ($_SERVER['HTTP_ORIGIN'] ?? '') !== ORIGIN)
    fail(403,'Request refused.');
if (intval($_SERVER['CONTENT_LENGTH'] ?? 0) > 7340032) fail(413,'Body too large.');
// Keep previously shared operator bookmarks working. Never redirect API requests.
if (($method === 'GET' || $method === 'HEAD') && in_array($route, ['intalent', 'intalent/'], true)) {
    header('Location: '.PREFIX.'platform', true, 308);
    exit;
}
$api = preg_match('~^(website|company|report|platform)/api/([a-z][a-z0-9-]{0,48})$~D',$route,$match);
$asset = in_array($route,['preview.js','preview.css'],true);
$page = $route === '' || preg_match('~^(website|company|report|platform)(/[a-zA-Z0-9_-]+)*/?$~D',$route);
if (!$page && !$asset && !$api) fail(404,'Unavailable.');
if (str_contains($route,'/api/') && !$api) fail(404,'Unavailable.');
if (!$api && $method === 'POST') fail(405,'Request refused.');
if ($asset) {
    header('Content-Type: '.($route === 'preview.js'?'application/javascript':'text/css').'; charset=utf-8');
    readfile(__DIR__.'/'.$route);
    exit;
}
if (!$api) {
    header('Content-Type: text/html; charset=utf-8');
    ?><!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>SpeakUp | Test</title>
    <link rel="stylesheet" href="<?=PREFIX?>preview.css">
    <script src="<?=PREFIX?>preview.js" defer></script></head>
    <body><div id="app"></div></body></html><?php
    exit;
}
if ($method !== 'POST' || ($_SERVER['HTTP_X_SPEAK'] ?? '') !== '1') fail(403,'Request refused.');
[$surface,$origin]=SITES[$match[1]];
$op=$match[2];
$type=strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE'] ?? '')[0]));
$rawUpload=$type==='application/json' && (($surface==='portal' && $op==='mail') || ($surface==='staff' && $op==='case'));
if ($rawUpload) {
    $body=file_get_contents('php://input',false,null,0,7340033);
    if (!is_string($body)) fail(400,'Invalid upload.');
} else {
    if ($type!=='application/x-www-form-urlencoded') fail(403,'Request refused.');
    $body=$_POST['payload'] ?? null;
    if (!is_string($body) || array_keys($_POST)!==['payload']) fail(400,'Check the form.');
}
if (strlen($body)>7340032) fail(413,'Body too large.');
$input=json_decode($body,true,64);
if (!is_array($input)) fail(400,'Check the request.');
if ($rawUpload && ($input['action'] ?? '') !== 'upload') fail(403,'Expected an upload.');
$account=in_array($op,['register','login','challenge','contact'],true) ||
    ($op==='manage' && ($input['action']??'')==='invite');
if ($account) {
    $email=is_string($input['email']??null)?strtolower(trim($input['email'])):'';
    if (!filter_var($email,FILTER_VALIDATE_EMAIL)) fail(400,'Enter a valid email address.');
    if ($op==='contact' && !str_ends_with($email,'.invalid'))
        fail(400,'This test site only accepts fictional emails ending in .invalid.');
}
$staff=in_array($surface,['staff','platform'],true);
if ($staff) {
    // Use a new namespace so no previous shared-password session grants access.
    ini_set('session.use_strict_mode','1');
    ini_set('session.use_only_cookies','1');
    ini_set('session.use_trans_sid','0');
    ini_set('session.gc_maxlifetime','1800');
    session_cache_limiter('');
    session_save_path(__DIR__.'/sessions');
    session_name('SPEAKUPEMAIL');
    session_set_cookie_params(['path'=>PREFIX,'secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
    if (isset($_COOKIE[session_name()]) && !session_start()) fail(503,'Session unavailable.');
    if (session_status() === PHP_SESSION_ACTIVE) {
        if (time()-($_SESSION['active']??0) >= 1800 || time()-($_SESSION['opened']??0) >= 28800)
            $_SESSION=[];
        if ($op!=='chat') $_SESSION['active']=time();
    }
    $open=in_array($op,['challenge','login','health','plans'],true) ||
        ($surface==='staff' && in_array($op,['register','email-mode'],true));
    if (!$open && !isset($_SESSION[$surface])) fail(401,'Please sign in.');
}
// Only server-side session storage holds the private upstream cookie.
$curl=curl_init($origin.'/api/'.$op);
$headers=['Content-Type: application/json','Origin: '.$origin,'X-Speak: 1','Expect:'];
if ($staff && isset($_SESSION[$surface])) $headers[]='Cookie: speak_'.$surface.'='.$_SESSION[$surface];
$cookie=null;
curl_setopt_array($curl,[
    CURLOPT_UNIX_SOCKET_PATH=>ROOT.'/.local/'.$surface.'.sock',
    CURLOPT_PROXY=>'', CURLOPT_FOLLOWLOCATION=>false, CURLOPT_RETURNTRANSFER=>true,
    CURLOPT_CONNECTTIMEOUT=>3,CURLOPT_TIMEOUT=>25,CURLOPT_POST=>true,
    CURLOPT_POSTFIELDS=>$body,CURLOPT_HTTPHEADER=>$headers,
    CURLOPT_HEADERFUNCTION=>static function($c,$line)use(&$cookie,$surface){
        if (preg_match('~^Set-Cookie:\s*speak_'.$surface.'=([^;\r\n]*)~i',$line,$m)) $cookie=$m[1];
        return strlen($line);
    }
]);
$result=curl_exec($curl);
$status=curl_getinfo($curl,CURLINFO_RESPONSE_CODE);
if ($result === false || $status<200 || $status>=600 || !str_starts_with((string)curl_getinfo($curl,CURLINFO_CONTENT_TYPE),'application/json'))
    fail(503,'Private test application unavailable.');
if ($staff && $op==='challenge' && $status===200) {
    $channel=json_decode($result,true)['delivery'] ?? '';
    if ($channel!=='resend-test' && !($surface==='staff' && $channel==='email'))
        fail(503,'Email sign-in unavailable.');
    // Send only a receipt to the browser, even if the upstream response changes.
    $result=json_encode(['requested'=>true,'delivery'=>$channel]);
}
if ($staff && $op==='login' && $status===200) {
    if (!$cookie || (session_status() !== PHP_SESSION_ACTIVE && !session_start()) ||
        !session_regenerate_id(true)) fail(503,'Session unavailable.');
    $_SESSION['opened'] ??= time();
    $_SESSION['active']=time();
    $_SESSION[$surface]=$cookie;
}
if ($staff && session_status() === PHP_SESSION_ACTIVE) {
    if ($op==='logout') unset($_SESSION[$surface]);
    if (!isset($_SESSION['staff']) && !isset($_SESSION['platform'])) {
        session_destroy();
        setcookie(session_name(),'', ['expires'=>1,'path'=>PREFIX,'secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
    } else session_write_close();
}
header('Content-Type: application/json; charset=utf-8');
http_response_code($status);
echo $result;
