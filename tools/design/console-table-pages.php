<?php

/**
 * The console pages that hold a table, each with an invented record for `render-floor-view.php` to render it over:
 * what the page's controller hands its view, with every column filled, a long address, name and reason among them.
 *
 * @return array<string, array{view: string, data: array<string, mixed>}> by the name `render-floor-view.php` takes
 */

use App\Models\User;
use App\Support\Slug;

$at = '2026-08-23 14:23:14.201';
$by = 'averyverylongname.surname@some-company.example';
$reason = 'Replaced by a new agent on another machine, which reports under its own id';

$seat = static fn (string $id, array $facts = []): object => (object) ($facts + [
    'seat_id' => $id, 'install_id' => 'aimla', 'species' => 'red-panda', 'species_drawn_at' => null,
    'render_state' => 'working', 'link_state' => 'live', 'last_activity_received_at' => $at,
    'retired_at' => null, 'retired_by' => null, 'retired_reason' => null,
]);

$user = static fn (int $id, string $email, array $facts = []): User => (new User)->forceFill($facts + [
    'id' => $id, 'name' => 'Viewer '.$id, 'email' => $email, 'role' => User::OPERATOR, 'two_factor_confirmed_at' => $at,
]);

$token = static fn (string $prefix, array $facts = []): object => (object) ($facts + [
    'seat_ref' => 1, 'seat_id' => 'a-long-named-agent-of-ops', 'install_id' => 'aimla', 'seat_retired_at' => null,
    'prefix' => $prefix, 'created_at' => $at, 'created_by' => $by, 'last_used_at' => $at, 'revoked_at' => null, 'revoked_by' => null,
]);

$room = static fn (string $key, array $facts = []): array => $facts + [
    'key' => $key, 'name' => 'The long named room of ops', 'floor' => 'main', 'seats' => ['aimla-pm', 'a-long-named-agent-of-ops'],
    'map_version' => 12, 'retired_at' => null,
];

$map = static fn (string $room, array $facts = []): array => $facts + [
    'install_id' => $room, 'floor' => 'main', 'form' => 'a wing', 'seats' => 9, 'renders' => true, 'authored' => true,
    'map_version' => 12, 'slots' => 8, 'unreadable' => null, 'fails_the_box' => [], 'retired_art' => [], 'short_by' => 1,
    'updated_at' => $at, 'updated_by' => $by,
];

$revision = static fn (int $number, array $facts = []): array => $facts + [
    'revision' => $number, 'removal' => false, 'restored_from' => null, 'authored_by' => $by, 'authored_at' => $at,
    'slots' => 8, 'reserved' => 'none', 'floors' => 3, 'bytes' => 48213,
];

return [
    'agents' => ['view' => 'console.seats.index', 'data' => [
        'active' => 'agents',
        'seats' => collect([
            $seat('a-long-named-agent-of-ops', ['server_badges' => '["update_required"]']),
            $seat('aimla-new', ['install_id' => 'unassigned', 'render_state' => 'unknown', 'last_activity_received_at' => null]),
        ]),
        'retired' => collect([$seat('aimla-old', [
            'species_drawn_at' => $at, 'retired_at' => $at, 'retired_by' => $by, 'retired_reason' => $reason,
        ])]),
        'rooms' => ['aimla' => 'The long named room of ops'],
        'unassigned' => 'unassigned',
    ]],
    'users' => ['view' => 'console.users.index', 'data' => [
        'active' => 'users',
        'users' => collect([
            $user(1, $by),
            $user(2, 'a@b.co', ['retired_at' => $at, 'retired_by' => $by, 'retired_reason' => $reason]),
        ]),
        'activeCount' => 1,
    ]],
    'tokens' => ['view' => 'console.tokens.index', 'data' => [
        'active' => 'tokens',
        'issued' => null,
        'tokenFileIngestUrl' => null,
        'issueKey' => 'fixture-issue-key',
        'tokens' => collect([$token('mzn_FIXTURE1'), $token('mzn_FIXTURE2', ['last_used_at' => null, 'revoked_at' => $at, 'revoked_by' => $by])]),
        'seats' => collect(['aimla-pm']),
        'seatPattern' => Slug::SEAT_ID,
    ]],
    'rooms' => ['view' => 'console.rooms.index', 'data' => [
        'active' => 'rooms',
        'rooms' => [$room('aimla'), $room('old-room', ['floor' => null, 'seats' => [], 'map_version' => null, 'retired_at' => $at])],
        'floors' => [['key' => 'main', 'name' => 'Main']],
        'unreadable' => null,
        'nameMax' => 64,
    ]],
    'room-maps' => ['view' => 'console.floors.index', 'data' => [
        'active' => 'floors',
        'rows' => [$map('aimla'), $map('new-room', ['authored' => false, 'map_version' => null, 'slots' => null, 'short_by' => 0, 'updated_at' => null, 'updated_by' => null])],
        'unreadable' => null,
    ]],
    'map-revisions' => ['view' => 'console.floors.revisions', 'data' => [
        'active' => 'floors',
        'installId' => 'aimla',
        'current' => (object) ['map_version' => 3, 'updated_at' => $at, 'updated_by' => $by],
        'revisions' => [$revision(3), $revision(2, ['removal' => true]), $revision(1, ['restored_from' => 1])],
    ]],
    'layout-revisions' => ['view' => 'console.layout.revisions', 'data' => [
        'active' => 'layout',
        'version' => 2,
        'revisions' => [$revision(2), $revision(1)],
    ]],
];
