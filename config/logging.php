<?php

use App\Support\Workspace;
use Monolog\Handler\StreamHandler;

return [
    'default' => Workspace::isCloud() ? 'stderr' : 'daily',
    'channels' => [
        'daily' => ['driver' => 'daily', 'path' => storage_path('logs/laravel.log'), 'level' => 'warning', 'days' => 3, 'replace_placeholders' => true],
        'stderr' => ['driver' => 'monolog', 'level' => 'warning', 'handler' => StreamHandler::class, 'with' => ['stream' => 'php://stderr']],
    ],
];
