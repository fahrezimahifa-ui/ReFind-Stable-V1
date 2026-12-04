<?php

namespace App\Foundation;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Private Vercel Blob REST adapter used when REFIND_RUNTIME=vercel.
 */
final class BlobMediaStore
{
    private string $token;

    private string $storeId;

    public function __construct(?string $token = null, ?string $storeId = null)
    {
        $rawToken = $token ?? (string) getenv('BLOB_READ_WRITE_TOKEN');
        if ($rawToken === '') {
            throw new RuntimeException('BLOB_READ_WRITE_TOKEN is required in vercel runtime.');
        }
        $rawStoreId = $storeId ?? (getenv('BLOB_STORE_ID') ?: null);
        $this->token = $rawToken;
        $this->storeId = self::parseStoreId($rawToken, is_string($rawStoreId) && $rawStoreId !== '' ? $rawStoreId : null);
    }

    public static function parseStoreId(string $token, ?string $explicitStoreId = null): string
    {
        if (is_string($explicitStoreId) && $explicitStoreId !== '') {
            return strtolower(trim($explicitStoreId));
        }
        if (preg_match('/^vercel_blob_rw_([a-zA-Z0-9]+)_/', $token, $m)) {
            return strtolower($m[1]);
        }
        throw new RuntimeException('Unable to resolve Vercel Blob store ID.');
    }

    public function storeUrl(string $relative): string
    {
        return 'https://'.$this->storeId.'.private.blob.vercel-storage.com/'.ltrim($relative, '/');
    }

    public function put(string $relative, string $bytes, string $contentType): void
    {
        $path = ltrim($relative, '/');
        $response = Http::withToken($this->token)
            ->withHeaders([
                'x-api-version' => '13',
                'x-content-type' => $contentType,
                'x-add-random-suffix' => '0',
                'x-allow-overwrite' => '1',
                'x-vercel-blob-access' => 'private',
            ])
            ->timeout(20)
            ->withBody($bytes, $contentType)
            ->put('https://vercel.com/api/blob/?pathname='.rawurlencode($path));
        if (! $response->successful()) {
            throw new RuntimeException('Private blob upload failed (HTTP '.$response->status().').');
        }
    }

    public function get(string $relative): ?string
    {
        $response = Http::withToken($this->token)
            ->timeout(20)
            ->get($this->storeUrl($relative));
        if ($response->status() === 404) {
            return null;
        }
        if (! $response->successful()) {
            throw new RuntimeException('Private blob fetch failed (HTTP '.$response->status().').');
        }

        return $response->body();
    }

    public function delete(string $relative): void
    {
        $response = Http::withToken($this->token)
            ->withHeaders(['x-api-version' => '13'])
            ->acceptJson()
            ->asJson()
            ->timeout(15)
            ->post('https://vercel.com/api/blob/delete', [
                'urls' => [$this->storeUrl($relative)],
            ]);
        if (! $response->successful() && $response->status() !== 404) {
            throw new RuntimeException('Private blob delete failed (HTTP '.$response->status().').');
        }
    }
}
