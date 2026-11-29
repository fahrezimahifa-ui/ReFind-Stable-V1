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

    public function test_ux14_report_creator_authorized_for_own_item_private_photos(): void
    {
        $this->withSnapshot(function () {
            $today = app(ItemReadRepository::class)->campusToday();
            $this->asUser($this->studentA);
            $created = $this->send('/api/items.php', [
                'action' => 'create',
                'type' => 'LOST',
                'title' => 'UX14 Creator Private Photo Item',
                'description' => 'Wallet with receipt photo.',
                'category_id' => '3',
                'location_id' => '35',
                'date' => $today,
                'time' => '',
                'clue' => 'Student card slot has small ink dot.',
            ], ['ownershipPhotos' => [$this->png(600, 400)]])->assertCreated();
            $itemId = (string) $created->json('id');
            $proofId = (string) $this->getJson('/api/items.php?id='.$itemId.'&editable=1')
                ->assertOk()->json('item.ownership_photo_ids.0');
            $thumbsBefore = glob(\App\Support\Workspace::media().'/thumbs/*') ?: [];

            $own = $this->get('/api/photos.php?kind=item&id='.$proofId)->assertOk();
            $this->assertStringContainsString('private', (string) $own->headers->get('Cache-Control'));
            $this->assertStringContainsString('no-cache', (string) $own->headers->get('Cache-Control'));
            $etags = [];
            foreach ([160, 480] as $width) {
                $thumb = $this->get('/api/photos.php?kind=item&id='.$proofId.'&w='.$width)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
                $this->assertStringContainsString('no-cache', (string) $thumb->headers->get('Cache-Control'));
                $this->assertStringNotContainsString('immutable', (string) $thumb->headers->get('Cache-Control'));
                $this->assertSame([$width, (int) round(400 * $width / 600)], array_slice(getimagesize($thumb->baseResponse->getFile()->getPathname()), 0, 2));
                $etags[$width] = $thumb->headers->get('ETag');
            }
            $thumbsAfter = glob(\App\Support\Workspace::media().'/thumbs/*') ?: [];
            $this->assertCount(2, array_diff($thumbsAfter, $thumbsBefore), 'OWNERSHIP thumbnails live in private media storage');

            $this->asUser($this->bm);
            $this->get('/api/photos.php?kind=item&id='.$proofId)->assertOk();
            foreach ([160, 480] as $width) {
                $this->get('/api/photos.php?kind=item&id='.$proofId.'&w='.$width)->assertOk();
                $this->get('/api/photos.php?kind=item&id='.$proofId.'&w='.$width, ['If-None-Match' => $etags[$width]])->assertStatus(304);
            }

            $this->asUser($this->studentB);
            $this->get('/api/photos.php?kind=item&id='.$proofId)->assertForbidden();
            foreach ([160, 480] as $width) {
                $this->get('/api/photos.php?kind=item&id='.$proofId.'&w='.$width, ['If-None-Match' => $etags[$width]])->assertForbidden();
            }
            $this->assertSame($thumbsAfter, glob(\App\Support\Workspace::media().'/thumbs/*') ?: [], 'Denied requests cannot create or change thumbnails');

            $found = $this->item($this->studentA, 'FOUND', 'OPEN', 3, 35, 'UX14 Claim Target');
            $this->asUser($this->studentB);
            $claimId = (string) $this->submit(['itemId' => (string) $found, 'answer' => 'Secret serial inside lining.'], [$this->png(600, 400)])->assertCreated()->json('id');
            $claimProofId = (string) $this->rows('SELECT claim_photo_id FROM claim_photos WHERE claim_id=?', [$claimId])[0]['claim_photo_id'];
            $this->get('/api/photos.php?kind=claim&id='.$claimProofId)->assertForbidden();
            foreach ([160, 480] as $width) {
                $this->get('/api/photos.php?kind=claim&id='.$claimProofId.'&w='.$width)->assertForbidden();
            }
            $this->asUser($this->bm);
            foreach ([160, 480] as $width) {
                $thumb = $this->get('/api/photos.php?kind=claim&id='.$claimProofId.'&w='.$width)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
                $this->assertStringContainsString('no-cache', (string) $thumb->headers->get('Cache-Control'));
                $this->assertSame([$width, (int) round(400 * $width / 600)], array_slice(getimagesize($thumb->baseResponse->getFile()->getPathname()), 0, 2));
            }
            foreach (['item' => $proofId, 'claim' => $claimProofId] as $kind => $photoId) {
                $this->get('/api/photos.php?kind='.$kind.'&id='.$photoId.'&w=320')->assertBadRequest();
            }

            $this->app['auth']->guard('web')->logout();
            $this->withSession([])->get('/api/photos.php?kind=item&id='.$proofId)->assertUnauthorized();
            foreach ([160, 480] as $width) {
                $this->get('/api/photos.php?kind=item&id='.$proofId.'&w='.$width, ['If-None-Match' => $etags[$width]])->assertUnauthorized();
                $this->get('/api/photos.php?kind=claim&id='.$claimProofId.'&w='.$width)->assertUnauthorized();
            }
        });
    }

    public function test_ux07_available_status_filter_excludes_handover_and_closed(): void
    {
        $this->withSnapshot(function () {
            $openId = (string) $this->item($this->studentA, 'FOUND', 'OPEN', 1, 35, 'UX07StatusProbe Open');
            $reviewId = (string) $this->item($this->studentA, 'FOUND', 'UNDER_REVIEW', 1, 35, 'UX07StatusProbe Review');
            $matchId = (string) $this->item($this->studentA, 'FOUND', 'POTENTIAL_MATCH', 1, 35, 'UX07StatusProbe Match');
            $verifId = (string) $this->item($this->studentA, 'FOUND', 'VERIFICATION', 1, 35, 'UX07StatusProbe Verif');
            $this->item($this->studentA, 'FOUND', 'HANDOVER', 1, 35, 'UX07StatusProbe Handover');
            $this->item($this->studentA, 'FOUND', 'RESOLVED', 1, 35, 'UX07StatusProbe Resolved');
            $this->item($this->studentA, 'FOUND', 'UNCLAIMED_CLOSED', 1, 35, 'UX07StatusProbe Closed');

            $this->asUser($this->studentB);
            $r = $this->getJson('/api/items.php?q=UX07StatusProbe&status=AVAILABLE&limit=48')->assertOk();
            $ids = array_column($r->json('items'), 'item_id');
            sort($ids);
            $expected = [$openId, $reviewId, $matchId, $verifId];
            sort($expected);
            $this->assertSame($expected, $ids);
            $this->getJson('/api/items.php?status=BOGUS')->assertBadRequest()->assertJsonPath('message', 'Invalid status filter.');
        });
    }

    public function test_ux21_automatic_match_writes_system_actor_and_plain_history_note(): void
    {
        $this->withSnapshot(function () {
            $today = app(ItemReadRepository::class)->campusToday();
            $shared = [
                'action' => 'create',
                'title' => 'UX21 Platinum Mechanical Keyboard Case',
                'description' => 'Brushed aluminum 65 percent keyboard carrying case.',
                'category_id' => '1',
                'location_id' => '35',
                'date' => $today,
                'time' => '',
                'clue' => 'Orange keycap puller tucked inside mesh pocket.',
            ];
            $this->asUser($this->studentA);
            $lostId = (string) $this->send('/api/items.php', ['type' => 'LOST'] + $shared)->assertCreated()->json('id');

            $this->asUser($this->studentB);
            $foundId = (string) $this->send('/api/items.php', ['type' => 'FOUND'] + $shared)->assertCreated()->json('id');

            $expectedNote = 'Possible matches were suggested automatically. Ownership is not verified.';
            foreach ([$lostId, $foundId] as $itemId) {
                $rows = $this->rows('SELECT changed_by_user_id,note FROM item_status_history WHERE item_id=? AND note=?', [$itemId, $expectedNote]);
                $this->assertCount(1, $rows);
                $this->assertNull($rows[0]['changed_by_user_id']);
            }

            $this->asUser($this->studentA);
            $history = $this->getJson('/api/items.php?id='.$lostId)->assertOk()->json('item.history');
            $autoEntries = array_values(array_filter($history, fn ($h) => $h['note'] === $expectedNote));
            $this->assertCount(1, $autoEntries);
            $this->assertSame('system', $autoEntries[0]['actor']);
        });
    }
}
