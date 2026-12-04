<?php

namespace App\Visual;

use Illuminate\Support\Facades\DB;

/**
 * Database-backed photo-search index using `item_photo_embeddings` when REFIND_RUNTIME=vercel.
 */
final class DbIndexStore
{
    /**
     * @param  array<int,string>  $wanted  photo_id => file_path
     * @return array<int,string>
     */
    public function indexedIds(string $modelKey, array $wanted): array
    {
        if ($wanted === []) {
            return [];
        }
        $indexed = [];
        foreach (DB::select('SELECT photo_id, file_path FROM item_photo_embeddings WHERE model_key=?', [$modelKey]) as $row) {
            $id = (int) $row->photo_id;
            if (($wanted[$id] ?? null) === $row->file_path) {
                $indexed[$id] = $row->file_path;
            }
        }

        return $indexed;
    }

    /**
     * @param  array<int,string>  $wanted  photo_id => file_path
     */
    public function vectors(string $modelKey, array $wanted): \Generator
    {
        if ($wanted === []) {
            return;
        }
        foreach (DB::select('SELECT photo_id, file_path, dimensions, embedding FROM item_photo_embeddings WHERE model_key=?', [$modelKey]) as $row) {
            $id = (int) $row->photo_id;
            if (($wanted[$id] ?? null) !== $row->file_path) {
                continue;
            }
            $vector = Vector::unpack((string) $row->embedding, (int) $row->dimensions);
            if ($vector !== null) {
                yield [$id, $vector];
            }
        }
    }

    /** @param list<float|int> $vector */
    public function upsert(int $photoId, string $modelKey, string $filePath, string $fileSha256, array $vector): void
    {
        $unit = Vector::normalize($vector, count($vector));
        $packed = Vector::pack($unit);
        $dims = count($unit);
        DB::statement(
            'INSERT INTO item_photo_embeddings (photo_id, model_key, file_path, file_sha256, dimensions, embedding)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               file_path = VALUES(file_path),
               file_sha256 = VALUES(file_sha256),
               dimensions = VALUES(dimensions),
               embedding = VALUES(embedding),
               indexed_at = UTC_TIMESTAMP()',
            [$photoId, $modelKey, $filePath, $fileSha256, $dims, $packed]
        );
    }

    /**
     * Best-effort inline indexing for newly uploaded public item photos in cloud mode.
     */
    public function indexInline(int $photoId, string $filePath, string $rawBytes): void
    {
        try {
            if (! VisualConfig::ready()) {
                return;
            }
            $config = VisualConfig::current();
            if ($config === null || ! ($config['auto_index'] ?? false)) {
                return;
            }
            $budget = Budget::forProfile($config);
            if ($budget->reserve(null, 1) > 0) {
                return;
            }
            $jpeg = Preprocess::prepare($rawBytes);
            $provider = VisualConfig::makeProvider($config);
            $vectors = $provider->embed([$jpeg]);
            if (! isset($vectors[0])) {
                return;
            }
            $this->upsert($photoId, $provider->modelKey(), $filePath, hash('sha256', $rawBytes), $vectors[0]);
        } catch (\Throwable) {
            // Best-effort only: report creation must never fail because of external embedding availability.
        }
    }
}
