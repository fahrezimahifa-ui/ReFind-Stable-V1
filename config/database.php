<?php

use App\Support\Workspace;

$p = Workspace::profile();
$options = [
    PDO::ATTR_EMULATE_PREPARES => false,
    PDO::ATTR_STRINGIFY_FETCHES => false,
    PDO::ATTR_PERSISTENT => ! Workspace::isCloud() && PHP_SAPI === 'cli-server',
];
if (Workspace::isCloud()) {
    $caPem = getenv('DB_SSL_CA_PEM');
    if (is_string($caPem) && trim($caPem) !== '') {
        $caPath = Workspace::storage().'/db-ca.pem';
        $pem = str_replace('\n', "\n", $caPem);
        if (! is_file($caPath) || file_get_contents($caPath) !== $pem) {
            file_put_contents($caPath, $pem);
        }
        $options[PDO::MYSQL_ATTR_SSL_CA] = $caPath;
        $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = true;
    } elseif (is_file('/etc/ssl/certs/ca-certificates.crt')) {
        $options[PDO::MYSQL_ATTR_SSL_CA] = '/etc/ssl/certs/ca-certificates.crt';
    }
}

return ['default' => 'mariadb', 'connections' => ['mariadb' => ['driver' => 'mariadb', 'host' => Workspace::isCloud() ? $p['host'] : '127.0.0.1', 'port' => Workspace::isCloud() ? $p['port'] : 3307, 'database' => $p['database'], 'username' => $p['username'], 'password' => $p['password'], 'unix_socket' => '', 'charset' => 'utf8mb4', 'collation' => 'utf8mb4_unicode_ci', 'prefix' => '', 'prefix_indexes' => true, 'strict' => false, 'modes' => ['NO_ZERO_IN_DATE', 'NO_ZERO_DATE', 'NO_ENGINE_SUBSTITUTION'], 'timezone' => '+00:00', 'isolation_level' => 'REPEATABLE READ', 'engine' => 'InnoDB', 'options' => $options]], 'migrations' => ['table' => 'migrations', 'update_date_on_publish' => false]];
