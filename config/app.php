<?php

use App\Support\Workspace;

$p = Workspace::profile();
$env = Workspace::isCloud()
    ? (getenv('APP_ENV') ?: 'production')
    : ($p['profile'] === 'academic-test' || (in_array($p['profile'], ['phase6-dev', 'phase7-dev', 'phase8-dev'], true) && getenv('APP_ENV') === 'testing') ? 'testing' : 'local');

return ['name' => 'ReFind', 'env' => $env, 'debug' => false, 'url' => $p['url'], 'timezone' => 'UTC', 'locale' => 'en', 'fallback_locale' => 'en', 'faker_locale' => 'en_US', 'cipher' => 'AES-256-CBC', 'key' => $p['key'], 'previous_keys' => [], 'maintenance' => ['driver' => 'file']];
