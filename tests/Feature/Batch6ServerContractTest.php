<?php

namespace Tests\Feature;

use App\Repositories\ItemReadRepository;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

final class Batch6ServerContractTest extends TestCase
{
    use Phase6Harness;

    private function send(string $uri, array $data = [], array $files = []): TestResponse
    {
        return $this->call('POST', $uri, $data, [], $files, ['HTTP_X_CSRF_TOKEN' => self::TOKEN, 'HTTP_ACCEPT' => 'application/json']);
    }

    public function test_ux11_found_private_proof_and_flexible_verification(): void
    {
        $this->withSnapshot(function () {
            $today = app(ItemReadRepository::class)->campusToday();
            $base = [
                'action' => 'create',
                'type' => 'FOUND',
                'title' => 'UX11 Plain Black Charger',
                'description' => 'Found near lecture hall outlet.',
                'category_id' => '1',
                'location_id' => '38',
                'date' => $today,
                'time' => '',
                'clue' => '',
            ];
            $this->asUser($this->studentA);
            $this->assertError(
                $this->send('/api/items.php', $base),
                422,
                'validation_error',
                'Enter a private clue, attach a private photo, or check "No hidden mark visible".',
                'clue',
            );
            $this->assertError(
                $this->send('/api/items.php', ['clue' => 'short'] + $base, ['ownershipPhotos' => [$this->png()]]),
                422,
                'validation_error',
                'Give at least 8 characters for the private clue, or clear it and attach a private photo or check "No hidden mark visible".',
                'clue',
            );

            $withPhoto = $this->send('/api/items.php', $base, ['ownershipPhotos' => [$this->png()]])->assertCreated();
            $photoReportId = (int) $withPhoto->json('id');
            $row = $this->rows('SELECT verification_clue FROM items WHERE item_id=?', [$photoReportId])[0];
            $this->assertNull($row['verification_clue']);
            $ownershipPhotos = $this->rows("SELECT photo_id FROM item_photos WHERE item_id=? AND photo_kind='OWNERSHIP'", [$photoReportId]);
            $this->assertCount(1, $ownershipPhotos);

            $plain = $this->send('/api/items.php', ['no_hidden_mark' => '1'] + $base)->assertCreated();
            $plainRow = $this->rows('SELECT verification_clue FROM items WHERE item_id=?', [(int) $plain->json('id')])[0];
            $this->assertNull($plainRow['verification_clue']);

            // Removing the last private photo on update without clue or no_hidden_mark fails cleanly, while checking no_hidden_mark passes.
            $update = ['action' => 'update', 'id' => (string) $photoReportId, 'keep_photo_ids' => '[]', 'keep_ownership_ids' => '[]'] + $base;
            $this->assertError($this->send('/api/items.php', $update), 422, 'validation_error', null, 'clue');
            $this->send('/api/items.php', ['no_hidden_mark' => '1'] + $update)->assertOk();
            $this->assertSame([], $this->rows("SELECT photo_id FROM item_photos WHERE item_id=? AND photo_kind='OWNERSHIP'", [$photoReportId]));

            // Add private photo again so BM Claims and BM Reports surfaces can read Finder ownership_photos.
            $photo2 = $this->send('/api/items.php', $base, ['ownershipPhotos' => [$this->png()]])->assertCreated()->json('id');
            $this->asUser($this->studentB);
            $claim = $this->submit(['itemId' => (string) $photo2, 'answer' => 'Sticker underneath the adapter plug.'])->assertCreated()->json('id');
            $this->asUser($this->bm);
            $staffClaim = $this->getJson('/api/staff.php?resource=claims&id='.$claim)->assertOk();
            $this->assertCount(1, $staffClaim->json('claim.item.ownership_photos'));
            $staffReport = $this->getJson('/api/staff.php?resource=reports&id='.$photo2)->assertOk();
            $this->assertCount(1, $staffReport->json('report.ownership_photos'));
        });
    }

    public function test_ux12_future_date_validation_copy_matches_report_type(): void
    {
        $this->withSnapshot(function () {
            $tomorrow = (new \DateTimeImmutable(app(ItemReadRepository::class)->campusToday(), new \DateTimeZone('Asia/Jakarta')))
                ->modify('+1 day')->format('Y-m-d');
            $this->asUser($this->studentA);
            $common = [
                'action' => 'create',
                'title' => 'UX12 Future Date Item',
                'description' => 'Synthetic date test.',
                'category_id' => '1',
                'location_id' => '38',
                'date' => $tomorrow,
                'time' => '',
                'clue' => 'Synthetic secret ownership clue',
            ];
            $this->assertError($this->send('/api/items.php', ['type' => 'LOST'] + $common), 422, 'validation_error', 'Date lost cannot be in the future.', 'date');
            $this->assertError($this->send('/api/items.php', ['type' => 'FOUND'] + $common), 422, 'validation_error', 'Date found cannot be in the future.', 'date');
        });
    }
}
