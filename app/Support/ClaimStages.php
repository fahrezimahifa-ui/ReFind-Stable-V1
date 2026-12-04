<?php

namespace App\Support;

/**
 * Phase 6/7 claim and pickup write gates. Fail closed: only the disposable phase6-dev/phase7-dev profiles can
 * enable a stage. REFIND_PHASE6_STAGES may only narrow that profile's set (for gate testing); it can never enable a
 * stage in academic-dev, academic-test or any other profile, and it is deliberately not read from config.
 */
final class ClaimStages
{
    /** Hard-wired per disposable profile; every other profile (including both academic ones) gets none. */
    public const PROFILES = [
        'phase6-dev' => ['student', 'review', 'approval'],
        'phase7-dev' => ['student', 'review', 'approval', 'pickup'],
        // Phase 8 integration candidate: remaining native features (BM report status, notification read-marking,
        // account self-service and self-registration) on the disposable phase8-dev profile only.
        // 'visual' = photo search (owner decision 25 Nov 2026): phase8-dev first; the demo gets it only at promotion.
        'phase8-dev' => ['student', 'review', 'approval', 'pickup', 'status', 'notifications', 'account', 'registration', 'history', 'visual', 'custody'],
        // The persistent localhost demo shows every journey on its own synthetic schema (owner authorization, 20 November 2026).
        // 'visual' added at the Stable 1.4.0 promotion (owner go-ahead, 27 Nov 2026).
        // 'custody' = SD-01 'Stored at' UI (IS301 research, 4 Dec 2026); the demo gets its grants only at promotion.
        'demo' => ['student', 'review', 'approval', 'pickup', 'status', 'notifications', 'account', 'registration', 'history', 'visual', 'custody'],
    ];

    public const ALL = ['student', 'review', 'approval', 'pickup', 'status', 'notifications', 'account', 'registration', 'history', 'visual', 'custody'];

    public static function forProfile(string $profile, string|false|null $override): array
    {
        $base = $profile === 'vercel' && Workspace::isCloud() ? self::ALL : (self::PROFILES[$profile] ?? []);
        if ($base === [] || $override === false || $override === null) {
            return $base;
        }
        $requested = array_map('trim', explode(',', $override));

        return array_values(array_intersect($base, $requested));
    }

    public static function enabled(): array
    {
        return self::forProfile(Workspace::profile()['profile'], getenv('REFIND_PHASE6_STAGES'));
    }

    public static function has(string $stage): bool
    {
        return in_array($stage, self::enabled(), true);
    }

    public static function any(): bool
    {
        return self::enabled() !== [];
    }

    /** Native review decisions available under the enabled stages, in native drawer order. */
    public static function decisions(): array
    {
        $out = [];
        if (self::has('approval')) {
            $out[] = 'approved';
        }
        if (self::has('review')) {
            $out[] = 'rejected';
            $out[] = 'need_more_info';
        }

        return $out;
    }
}
