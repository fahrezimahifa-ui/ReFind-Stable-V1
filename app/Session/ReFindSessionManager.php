<?php

namespace App\Session;

use App\Support\Workspace;
use Illuminate\Session\SessionManager;

final class ReFindSessionManager extends SessionManager
{
    protected function buildSession($handler)
    {
        $driver = $this->config->get('session.driver');
        $allowed = Workspace::isCloud() ? ['file', 'database'] : ['file'];
        if (! in_array($driver, $allowed, true) || $this->config->get('session.encrypt')) {
            throw new \RuntimeException('Only the isolated file session profile is enabled.');
        }

        return new ReFindSessionStore($this->config->get('session.cookie'), $handler, null, 'json');
    }
}
