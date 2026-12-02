<?php

// phase6-dev workers listen on 8016/8017, phase7-dev on 8018/8019; the accepted academic profiles keep 8013-8015.
$ports = match (getenv('REFIND_PROFILE')) { 'phase6-dev' => '801[67]', 'phase7-dev' => '801[89]', 'phase8-dev' => '802[01]', 'demo' => '803[01]', default => '801[345]' };
if (! in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true) || ! preg_match('/^(?:127\.0\.0\.1|localhost):'.$ports.'$/i', $_SERVER['HTTP_HOST'] ?? '')) {
    http_response_code(403);
    header('Content-Type: application/json');
    echo '{"ok":false,"code":"forbidden","message":"Local isolated access only."}';

    return true;
}
$uri = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/');
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
if ($uri === '/speculation-rules.json' && ($method === 'GET' || $method === 'HEAD')) {
    $body = '{"prefetch":[{"where":{"href_matches":"/*.html"},"eagerness":"moderate"}]}';
    header('Content-Type: application/speculationrules+json');
    header('Cache-Control: no-store, private');
    header('Pragma: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header('X-Frame-Options: DENY');
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    header('Content-Length: '.strlen($body));
    if ($method !== 'HEAD') {
        echo $body;
    }

    return true;
}
$public = realpath(__DIR__.'/../public');
$file = realpath($public.$uri);
if ($file && is_file($file) && str_starts_with(strtolower(str_replace('\\', '/', $file)), strtolower(str_replace('\\', '/', $public)).'/') && preg_match('/\.(css|js|svg|png|jpe?g|webp|gif|ico|woff2?|txt)$/i', $file, $extMatch) && ! preg_match('~(?:^|/)\.~', $uri)) {
    if ($method !== 'GET' && $method !== 'HEAD') {
        http_response_code(405);
        header('Allow: GET, HEAD');

        return true;
    }
    $ext = strtolower($extMatch[1]);
    $mime = match ($ext) {
        'css' => 'text/css; charset=UTF-8',
        'js' => 'application/javascript; charset=UTF-8',
        'svg' => 'image/svg+xml',
        'png' => 'image/png',
        'jpg', 'jpeg' => 'image/jpeg',
        'webp' => 'image/webp',
        'gif' => 'image/gif',
        'ico' => 'image/x-icon',
        'woff' => 'font/woff',
        'woff2' => 'font/woff2',
        'txt' => 'text/plain; charset=UTF-8',
        default => 'application/octet-stream',
    };
    $mtime = filemtime($file) ?: 0;
    $size = filesize($file);
    $etag = '"'.dechex($mtime).'-'.dechex((int) $size).'"';
    $ver = $_GET['v'] ?? null;
    if (is_string($ver) && preg_match('/^[A-Za-z0-9._-]{1,32}$/', $ver)) {
        header('Cache-Control: public, max-age=31536000, immutable');
    } elseif ($ext === 'css' || $ext === 'js') {
        header('Cache-Control: no-cache');
    } else {
        header('Cache-Control: public, max-age=86400');
    }
    header('ETag: '.$etag);
    header('X-Content-Type-Options: nosniff');
    if (trim((string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
        http_response_code(304);

        return true;
    }
    header('Content-Type: '.$mime);
    if ($size !== false) {
        header('Content-Length: '.$size);
    }
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'HEAD') {
        readfile($file);
    }

    return true;
}
require $public.'/index.php';
