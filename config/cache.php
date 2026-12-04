<?php

use App\Support\Workspace;

return [
    'default' => Workspace::isCloud() ? 'database' : 'file',
    'stores' => [
        'file' => ['driver' => 'file', 'path' => storage_path('framework/cache/data'), 'lock_path' => storage_path('framework/cache/data')],
        'database' => ['driver' => 'database', 'connection' => 'mariadb', 'table' => 'cache', 'lock_connection' => 'mariadb', 'lock_table' => 'cache_locks'],
    ],
    'prefix' => 'refind_laravel_'.Workspace::profile()['profile'],
];
