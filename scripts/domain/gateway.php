<?php
declare(strict_types=1);
// Private test client. The running app and database remain on their own Unix sockets.
const HOST = 'preview.example.invalid';
const ORIGIN = 'https://' . HOST;
const PREFIX = '/speakup-test/';
const ROOT = '/home/test-account/speakup-test';
const SITES = [
    'website' => ['market', 'http://127.0.0.1:45100'],
    'company' => ['staff', 'http://127.0.0.2:45101'],
    'report' => ['portal', 'http://127.0.0.3:45102'],
    'intalent' => ['platform', 'http://127.0.0.4:45103'],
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

function lockPage(bool $bad): never {
    if ($bad) http_response_code(401);
    header('Content-Type: text/html; charset=utf-8');
    ?>
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Private test | InTalent SpeakUp</title>
<style>
*{box-sizing:border-box}body{margin:0;display:grid;min-height:100vh;place-items:center;background:#f6f7fc;color:#181737;font:16px/1.5 system-ui,sans-serif;padding:20px}
main{width:min(100%,450px)}form{border:1px solid #dedff1;padding:clamp(22px,6vw,38px);background:white;border-radius:22px;box-shadow:0 12px 35px #30226708}
header{display:flex;align-items:center;gap:11px;font-size:27px;font-weight:750;line-height:1;letter-spacing:-1px;margin:0 0 22px}header small{display:block;font-size:13px;letter-spacing:0;margin-bottom:3px}
span{color:#6641e8}h1{font-size:30px;letter-spacing:-1px;margin:0}p{font-size:15px;color:#515370;margin:8px 0 25px}label{font-size:14px;font-weight:600}
input,button{display:block;width:100%;font:inherit;border-radius:10px;padding:13px 14px}input{border:1px solid #bdc0df;margin-top:7px}button{border:0;margin-top:20px;background:#633ee7;color:#fff;font-weight:600;cursor:pointer}
input:focus,button:focus-visible{outline:3px solid #b7a8fa;outline-offset:2px}button:hover{background:#502dcb}p[role]{color:#a51634;margin:12px 0}
</style></head><body><main><header>
<svg width="42" height="44" viewBox="0 0 40 42" aria-hidden="true"><path d="M20 1 38 8v11q0 14-18 22Q2 33 2 19V8Z" fill="#6844ef"/><path d="M2 8 20 1l18 7-18 7Z" fill="#906dff"/><path d="M10 15a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-6l-6 5v-5a4 4 0 0 1-4-4Z" fill="white"/><path d="m15.5 18 3 3 6-6" stroke="#6944eb" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>
<div><small>InTalent</small>Speak<span>Up</span></div></header>
<form method="post" autocomplete="off"><h1>Private test site</h1>
<p>For invited testers only. Use fictional information and reports.</p>
<label>Test password<input name="access" type="password" autocomplete="off" required maxlength="80"></label>
<?php if ($bad): ?><p role="alert">Check the test password and try again.</p><?php endif; ?>
<button type="submit">Open test site &rarr;</button></form></main></body></html>
<?php exit;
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
$api = preg_match('~^(website|company|report|intalent)/api/([a-z][a-z0-9-]{0,48})$~D',$route,$match);
$asset = in_array($route,['preview.js','preview.css'],true);
$page = $route === '' || preg_match('~^(website|company|report|intalent)(/[a-zA-Z0-9_-]+)*/?$~D',$route);
if (!$page && !$asset && $route !== 'lock') fail(404,'Unavailable.');
if (str_contains($route,'/api/') && !$api) fail(404,'Unavailable.');
$verifier = trim((string)@file_get_contents(__DIR__.'/access.sha256'));
if (!preg_match('/^[a-f0-9]{64}$/D',$verifier)) fail(503,'Test site unavailable.');
ini_set('session.use_strict_mode','1');
ini_set('session.use_only_cookies','1');
ini_set('session.use_trans_sid','0');
ini_set('session.gc_maxlifetime','1800');
session_cache_limiter('');
session_save_path(__DIR__.'/sessions');
session_name('SPEAKUPTEST');
session_set_cookie_params(['path'=>PREFIX,'secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
$unlock = !$api && $page && $method === 'POST';
if ($unlock) {
    $provided = $_POST['access'] ?? '';
    if (!is_string($provided) || !hash_equals($verifier,hash('sha256',$provided))) lockPage(true);
    if (!session_start() || !session_regenerate_id(true)) fail(503,'Test session unavailable.');
    $_SESSION = ['opened'=>time(),'active'=>time(),'tag'=>$verifier];
    session_write_close();
    header('Location: '.ORIGIN.$uri,true,303);
    exit;
}
if (isset($_COOKIE[session_name()]) && !session_start()) fail(503,'Session unavailable.');
$authenticated = ($_SESSION['tag'] ?? '') === $verifier &&
    time()-($_SESSION['active'] ?? 0) < 1800 && time()-($_SESSION['opened'] ?? 0) < 28800;
if ($route === 'lock' && $method === 'POST') {
    if (session_status() === PHP_SESSION_ACTIVE) session_destroy();
    setcookie(session_name(),'', ['expires'=>1,'path'=>PREFIX,'secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
    header('Location: '.ORIGIN.PREFIX,true,303);
    exit;
}
if (!$authenticated) {
    if (session_status() === PHP_SESSION_ACTIVE) session_destroy();
    if ($api || $asset) {
        header('X-Preview-Locked: 1');
        fail(401,'Test sign-in required.');
    }
    lockPage(false);
}
$_SESSION['active']=time();
if ($asset) {
    session_write_close();
    header('Content-Type: '.($route === 'preview.js'?'application/javascript':'text/css').'; charset=utf-8');
    readfile(__DIR__.'/'.$route);
    exit;
}
if (!$api) {
    session_write_close();
    header('Content-Type: text/html; charset=utf-8');
    ?><!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>InTalent SpeakUp | Private test</title>
    <link rel="stylesheet" href="<?=PREFIX?>preview.css">
    <script src="<?=PREFIX?>preview.js" defer></script></head>
    <body><div id="app"></div></body></html><?php
    exit;
}
if ($method !== 'POST' || ($_SERVER['HTTP_X_SPEAK'] ?? '') !== '1' ||
    strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/x-www-form-urlencoded')
    fail(403,'Request refused.');
[$surface,$origin]=SITES[$match[1]];
$op=$match[2];
$body=$_POST['payload'] ?? null;
if (!is_string($body) || array_keys($_POST)!==['payload']) fail(400,'Check the form.');
if (strlen($body)>7340032) fail(413,'Body too large.');
$input=json_decode($body,true,64);
if (!is_array($input)) fail(400,'Check the request.');
$account=in_array($op,['register','login','challenge','contact'],true) ||
    ($op==='manage' && ($input['action']??'')==='invite');
if ($account) {
    $email=is_string($input['email']??null)?strtolower(trim($input['email'])):'';
    if (!preg_match('/^[a-z0-9_.+@-]+\.invalid$/D',$email) || !filter_var($email,FILTER_VALIDATE_EMAIL))
        fail(400,'This test site only accepts fictional emails ending in .invalid.');
}
// Never expose the host, cookies or headers of the private upstream to the browser.
$curl=curl_init($origin.'/api/'.$op);
$headers=['Content-Type: application/json','Origin: '.$origin,'X-Speak: 1','Expect:'];
if (isset($_SESSION[$surface])) $headers[]='Cookie: speak_'.$surface.'='.$_SESSION[$surface];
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
$start=time();
$result=curl_exec($curl);
$status=curl_getinfo($curl,CURLINFO_RESPONSE_CODE);
if ($result === false || $status<200 || $status>=600 || !str_starts_with((string)curl_getinfo($curl,CURLINFO_CONTENT_TYPE),'application/json'))
    fail(503,'Private test application unavailable.');
if ($op==='logout') unset($_SESSION[$surface]);
if ($op==='login' && $status===200 && $cookie) $_SESSION[$surface]=$cookie;
session_write_close();
// Only show a newly issued local fixture code for the requested fictional account.
if ($op==='challenge' && $status===200 && in_array($surface,['staff','platform'],true)) {
    $site=$surface==='platform'?'platform':strtolower(trim($input['slug']??''));
    $env=parse_ini_file(ROOT.'/.env',false,INI_SCANNER_RAW);
    if (isset($env['AUDIT_KEY'])) {
        $mail=ROOT.'/.local/mail/'.hash_hmac('sha256',$site.':'.$email,$env['AUDIT_KEY']).'.txt';
        if (is_file($mail) && filemtime($mail)>=$start) {
            $parts=file($mail, FILE_IGNORE_NEW_LINES);
            if (($parts[0]??'')===$email && preg_match('/^[0-9]{8}$/D',$parts[1]??''))
                $result=json_encode(['requested'=>true,'testCode'=>$parts[1]]);
        }
    }
}
header('Content-Type: application/json; charset=utf-8');
http_response_code($status);
echo $result;
