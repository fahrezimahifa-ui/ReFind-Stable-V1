<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;

/**
 * Shared DB-backed state bucket for rate limiters and visual budget in cloud mode.
 */
final class CloudBucketStore
{
    /**
     * Executes $body($state): [$newState, $result] under a distributed cache lock.
     */
    public static function locked(string $bucketName, callable $body, int $ttlSeconds = 86400): mixed
    {
        return Cache::lock('refind_lock_'.$bucketName, 10)->block(5, function () use ($bucketName, $body, $ttlSeconds) {
            $key = 'refind_bucket_'.$bucketName;
            $state = Cache::get($key);
            if (! is_array($state)) {
                $state = [];
            }
            [$nextState, $result] = $body($state);
            Cache::put($key, $nextState, $ttlSeconds);

            return $result;
        });
    }
}
