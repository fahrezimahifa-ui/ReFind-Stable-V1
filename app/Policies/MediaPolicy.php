<?php

namespace App\Policies;

use App\Models\User;

final class MediaPolicy
{
    public function privateEvidence(User $user): bool
    {
        return $user->role === 'BUILDING_MANAGEMENT';
    }

    public function itemPrivatePhoto(User $user, int $reporterUserId): bool
    {
        return $user->role === 'BUILDING_MANAGEMENT' || (int) $user->user_id === $reporterUserId;
    }
}
