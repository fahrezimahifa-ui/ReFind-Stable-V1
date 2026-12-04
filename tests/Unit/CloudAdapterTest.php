<?php

namespace Tests\Unit;

use App\Foundation\BlobMediaStore;
use App\Support\Workspace;
use App\Visual\Vector;
use PHPUnit\Framework\TestCase;

/** Cloud runtime helpers (pure unit checks; no DB or network). */
final class CloudAdapterTest extends TestCase
{
    public function test_workspace_cloud_mode_is_off_by_default(): void
    {
        if (getenv('REFIND_RUNTIME') === 'vercel') {
            $this->markTestSkipped('Cloud mode is explicitly active in environment.');
        }
        $this->assertFalse(Workspace::isCloud());
    }

    public function test_blob_media_store_parses_store_id_and_builds_private_url(): void
    {
        $token = 'vercel_blob_rw_AbCdEf123456_randomsecret';
        $this->assertSame('abcdef123456', BlobMediaStore::parseStoreId($token));
        $store = new BlobMediaStore($token);
        $this->assertSame(
            'https://abcdef123456.private.blob.vercel-storage.com/items/abc.jpg',
            $store->storeUrl('/items/abc.jpg')
        );
        $this->assertSame('customid', BlobMediaStore::parseStoreId($token, 'CustomId'));
    }

    public function test_vector_packing_matches_embedding_byte_length_check(): void
    {
        $dims = 768;
        $raw = array_fill(0, $dims, 1.0);
        $unit = Vector::normalize($raw, $dims);
        $packed = Vector::pack($unit);
        $this->assertSame($dims * 4, strlen($packed));
    }
}
