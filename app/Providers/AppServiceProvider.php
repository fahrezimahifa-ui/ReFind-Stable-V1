<?php

namespace App\Providers;

use App\Database\PinnedMariaDbConnection;
use App\Foundation\WriteCoordinator;
use App\Http\Controllers\PageController;
use App\Services\AuthService;
use App\Services\ReportEffects;
use App\Services\RuleMatcher;
use App\Services\WorkflowEffects;
use App\Session\ReFindSessionManager;
use App\Support\ReportQueryCounter;
use App\Support\Workspace;
use Illuminate\Database\Connectors\MariaDbConnector;
use Illuminate\Database\Connectors\MySqlConnector;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        config(['database.connections' => ['mariadb' => config('database.connections.mariadb')], 'filesystems.disks' => ['refind_private' => ['driver' => 'local', 'root' => Workspace::media(), 'visibility' => 'private', 'serve' => false, 'throw' => true]]]);
        // Resolve only the manager. A cached connection here is a fatal ordering error.
        $manager = $this->app->make('db');
        if ($manager->getConnections() !== []) {
            throw new \RuntimeException('Database connection resolved before guarded driver registration.');
        }
        $manager->extend('mariadb', function ($config, $name) {
            Workspace::assertDatabase($config);
            $pdo = function () use ($config) {
                Workspace::assertDatabase($config);
                if (Workspace::isCloud()) {
                    return (new MySqlConnector)->connect($config);
                }
                $pdo = (new MariaDbConnector)->connect($config);
                $check = $pdo->query('SELECT @@port AS port,@@datadir AS datadir,(SELECT workspace_id FROM _workspace_owner LIMIT 1) AS workspace_id')->fetch(\PDO::FETCH_ASSOC);
                if ((int) ($check['port'] ?? 0) !== 3307 || Workspace::norm((string) ($check['datadir'] ?? '')) !== Workspace::norm(Workspace::ROOT.'/state/mariadb-data')) {
                    throw new \RuntimeException('Unexpected database instance.');
                }
                if (($check['workspace_id'] ?? null) !== Workspace::profile()['workspace_id']) {
                    throw new \RuntimeException('Database ownership mismatch.');
                }

                return $pdo;
            };

            return new PinnedMariaDbConnection($pdo, $config['database'], '', $config);
        });
        $this->app->singleton('session', fn ($app) => new ReFindSessionManager($app));
        $this->app->scoped(AuthService::class);
        $this->app->scoped(ReportQueryCounter::class);
        $this->app->scoped(WriteCoordinator::class, fn () => new WriteCoordinator(DB::connection()));
        $this->app->scoped(ReportEffects::class, fn ($app) => new ReportEffects(DB::connection(), $app->make(RuleMatcher::class)));
        $this->app->scoped(WorkflowEffects::class, fn ($app) => new WorkflowEffects(DB::connection(), $app->make(RuleMatcher::class)));

    }

    public function boot(): void
    {
        View::share('asset', static fn (string $path): string => PageController::asset($path));
        // Listening on the dispatcher must never resolve the default connection.
        $this->app['events']->listen(QueryExecuted::class, function (QueryExecuted $query): void {
            if (config('refind.query_metrics')) {
                $this->app->make(ReportQueryCounter::class)->record((float) $query->time);
            }
        });
    }
}
