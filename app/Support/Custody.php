<?php

namespace App\Support;

use App\Exceptions\ContractError;

/**
 * SD-01 'Stored at' (IS301 research, 4 Dec 2026): where a Found item is now. The finder records it on the Found report;
 * Building Management records desk intake and the storage spot. NULL in the database means "not recorded".
 */
final class Custody
{
    public const CHOICES = ['WITH_FINDER', 'AT_OTHER_DESK', 'AT_BM_DESK'];

    private static function field(string $key, string $message): never
    {
        throw new ContractError($message, 422, 'validation_error', [$key => $message]);
    }

    /** True when the request names a custody value at all. */
    public static function sent(array $data): bool
    {
        return isset($data['custody']) || isset($data['custody_location']);
    }

    /**
     * Validated [status, place]. A place is required at another desk or post, optional at the BM desk (the storage
     * spot) and dropped while the finder still has the item.
     */
    public static function parse(array $data): array
    {
        foreach (['custody' => 20, 'custody_location' => 120] as $key => $max) {
            $value = $data[$key] ?? '';
            if (! is_string($value) || ! mb_check_encoding($value, 'UTF-8')) {
                self::field($key, 'Invalid value.');
            }
            if (mb_strlen(trim($value)) > $max) {
                self::field($key, 'Use at most '.$max.' characters.');
            }
        }
        $status = strtoupper(trim($data['custody'] ?? ''));
        if (! in_array($status, self::CHOICES, true)) {
            self::field('custody', 'Choose where the item is now.');
        }
        $place = trim($data['custody_location'] ?? '');
        if ($status === 'AT_OTHER_DESK' && mb_strlen($place) < 3) {
            self::field('custody_location', 'Name the desk or post, for example Pos Security Lobi C.');
        }

        return [$status, $status === 'WITH_FINDER' || $place === '' ? null : $place];
    }
}
