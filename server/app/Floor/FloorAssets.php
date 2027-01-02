<?php

namespace App\Floor;

/**
 * ⛔ THE ONE PLACE THAT KNOWS WHERE THE REPOSITORY'S ASSETS LIVE — `resources/floor/` and `resources/characters/`
 * beside it (`docs/design/FLOOR.md § 10.3`, § 10.1). Every caller that needs a path under either tree asks here and
 * none spells one for itself, the **asset route** (`App\Http\Controllers\ArtController`, `/art/floor/{path}` and
 * `/art/characters/{path}`) included, which serves both trees to the browser through `served()` below.
 *
 * ⛔ BOTH TREES ARE NAMED IN THIS ONE CLASS, because the `realpath` containment below is the one path test in this
 * application, and a second class holding a second copy of it is a second place for `../` to get through.
 *
 * ⚠ IT IS OUTSIDE THE LARAVEL APPLICATION, and deliberately: the asset root is the REPOSITORY's
 * (`docs/design/FLOOR.md § 10.1`'s two gates run over it, and `docs/ATTRIBUTION.md` carries its
 * rows), while `server/` is one deployable inside that repository. This application's own process SERVES it (the
 * asset route): no deploy-time copy into `server/public/`, no web-server alias, nothing that needs root.
 *
 * ⚠ AND THE ROOT MAY NOT EXIST, or may lack a file. Nothing here fails when it does: the callers each answer in their
 * own terms — a map naming a tileset is refused, a room with no authored map has no extent to read
 * (`App\Building\RoomExtents`), and the asset route answers 404.
 */
final class FloorAssets
{
    /**
     * § 10.1 clause 1's two TILESET spellings. The repository's own is the XML `.tsx`; a map naming a vendored `.tsj`
     * must not be refused for a reason the document does not have.
     */
    public const TILESET_SPELLINGS = ['.tsx', '.tsj'];

    /**
     * The two asset trees, by the name the asset route mounts each at. The floor's is the default of every method below.
     */
    public const TREES = [
        'floor' => '../resources/floor',
        'characters' => '../resources/characters',
    ];

    /**
     * § 10.1 clause 1's file types — the files Gate 1 has judged — each with the media type the
     * asset route serves it as. A file under either tree whose extension is not a key here is
     * NOT SERVED, whatever it is: "a file the gate never saw cannot be served".
     *
     * ⛔ THIS IS A RESTATEMENT OF § 10.1 CLAUSE 1's LIST AND IT IS GUARDED, NOT TRUSTED:
     * `Tests\Feature\Floor\TheArtRouteServesOnlyWhatTheGatesJudgedTest` re-derives the list from
     * the document on every run and set-differences it against these keys in both directions, so
     * widening the clause without widening this map — or the reverse — reds by name.
     *
     * ⚠ `.tsx` is Tiled's tileset XML here (§ 10.1's own ⚠), so it is served as XML and never as
     * a script; `.ts` is the generator's source and no browser runs it, so it is served as text. `.glb` is glTF
     * binary, the 3-D floor's model format, served as the type IANA registers for it.
     */
    public const SERVED = [
        '.ts' => 'text/plain; charset=utf-8',
        '.js' => 'text/javascript; charset=utf-8',
        '.md' => 'text/markdown; charset=utf-8',
        '.svg' => 'image/svg+xml',
        '.png' => 'image/png',
        '.tmx' => 'application/xml',
        '.tmj' => 'application/json',
        '.tsx' => 'application/xml',
        '.tsj' => 'application/json',
        '.glb' => 'model/gltf-binary',
    ];

    /** One tree's root, whether or not it exists on this checkout. The floor's by default. */
    public static function root(string $tree = 'floor'): string
    {
        return base_path(self::TREES[$tree] ?? throw new \InvalidArgumentException("no asset tree named `{$tree}`"));
    }

    /**
     * The absolute path of `$relative` under one tree's root, or `null` when `$relative` does not
     * NAME a file under it — which is the whole of what a caller may ask, and is deliberately not
     * two questions. `realpath()` resolves `..`, symlinks and duplicated separators before the
     * containment test, so a `source` of `../../server/.env` answers `null` here rather than
     * reaching a caller that only checked the suffix.
     */
    public static function resolve(string $relative, string $tree = 'floor'): ?string
    {
        $root = realpath(self::root($tree));

        if ($root === false) {
            return null;
        }

        $resolved = realpath($root.DIRECTORY_SEPARATOR.$relative);

        if ($resolved === false || ! is_file($resolved)) {
            return null;
        }

        return str_starts_with($resolved, $root.DIRECTORY_SEPARATOR) ? $resolved : null;
    }

    /**
     * What the asset route serves for `/art/{tree}/{path}`: the file and its media type, or
     * `null` — a 404 — when the path names no file inside the tree (`resolve()`'s containment) or
     * names one whose extension § 10.1 clause 1 does not admit.
     *
     * ⛔ THE EXTENSION IS READ OFF THE RESOLVED FILE, NOT OFF THE REQUEST. A symlink named
     * `x.png` inside the tree that resolves to a `.php` file is the file it resolves to; judging
     * the name the browser asked for would serve that.
     *
     * @return array{path: string, type: string}|null
     */
    public static function served(string $tree, string $path): ?array
    {
        $resolved = self::resolve($path, $tree);

        if ($resolved === null) {
            return null;
        }

        $dot = strrpos(basename($resolved), '.');
        $extension = $dot === false ? '' : strtolower(substr(basename($resolved), $dot));

        return isset(self::SERVED[$extension]) ? ['path' => $resolved, 'type' => self::SERVED[$extension]] : null;
    }
}
