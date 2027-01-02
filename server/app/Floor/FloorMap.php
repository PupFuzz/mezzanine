<?php

namespace App\Floor;

/**
 * A room's Tiled map, read for the facts the rest of the system needs from it: **`S`, the number of desk slots it
 * declares**, and **its GRID, which is the room's footprint on a planned floor** (`docs/design/FLOOR.md § 4.6`, § 10.3).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE MAP IS THE ONE HOME OF BOTH, AND NEITHER IS STORED BESIDE IT. § 10.3: "The map declares an object layer named
 * `desks` whose objects are the slots of § 3.2, and `S` is their count in `id` order." A `slot_count` column would
 * disagree with it the first time a map was replaced. The GRID is the same argument for a room's SIZE: § 4.6's floor
 * plan "places the grid and never sizes it".
 *
 * ⛔ THIS CLASS ENFORCES `§ 10.1` CLAUSE 3 WHERE THE REPOSITORY'S GATE DOES NOT REACH. `bin/asset-provenance.py` runs
 * over the files in the REPOSITORY, and a map pasted into the console is not one. What clause 3 protects is that **an
 * asset has a path, therefore a row, therefore a provenance**: a base64 tile layer or an embedded tileset image puts
 * image bytes where nothing can attribute them from, in a database column as much as in a file. So the same structural
 * reads happen here, at the write, and a `tilesets[]` entry naming a file the repository does not ship is refused.
 *
 * ⚠ WHAT IS DELIBERATELY NOT TAKEN FROM THAT GATE: clause 2's base64-run HEURISTIC. It measures a run of the base64
 * alphabet against a ceiling, and § 10.1 records that the verdict turns on which tile the artist placed. A map that
 * stores its layers plainly and embeds no image leaves it nothing to judge, and `MAX_BYTES` bounds the paste.
 *
 * ⚠ ONE SPELLING, `.tmj`. § 10.1 admits both of Tiled's spellings because "the choice between them is the
 * implementer's". The store holds the JSON one, read by the parser PHP already has: admitting the XML one too would
 * mean two parsers holding one set of rules. The refusal says so by name rather than failing as "invalid".
 *
 * ⭐ THE SAME READS SERVE THE FLOOR'S `hallway`, which § 10.3 reads "by this table too, with one row inverted":
 * `hallway()` below is every rule here except that an object layer named `desks` is the refusal instead of the
 * requirement, "because a hallway seats nobody and § 3.2's function runs per room".
 */
final class FloorMap
{
    /**
     * The largest document the store will accept, and it is a BOUNDARY guard rather than a property of Tiled: a
     * 100 × 100 CSV map with four-digit GIDs is ~50 KB, so this is an order of magnitude of headroom over any floor
     * this product draws, and it stops a paste into a textarea becoming a multi-megabyte row.
     *
     * ⭐ IT IS THE CONSOLE'S WRITE BOUND FOR EVERY AUTHORED DOCUMENT, NOT THE MAP'S ALONE —
     * `docs/design/FLEET-STATE.md § 6.11` — so `App\Building\BuildingLayout` measures the layout against THIS constant.
     */
    public const MAX_BYTES = 512 * 1024;

    /** § 10.3's grid members — the room's pixel size, and the whole of what states it. */
    private const GRID_MEMBERS = ['width', 'height', 'tilewidth', 'tileheight'];

    private function __construct(
        /** The document exactly as it was authored — never re-encoded. */
        public readonly string $document,
        /** § 3.2's `S`. */
        public readonly int $slots,
        /**
         * § 10.3's grid: `width`, `height`, `tilewidth`, `tileheight`, each a positive integer.
         *
         * @var array{width: int, height: int, tilewidth: int, tileheight: int}
         */
        public readonly array $grid,
        /**
         * The `desks` layer's objects, in the order the layer lists them, each with the name a refusal calls it by
         * (`id 3`, or `object #3 (it declares no `id`)`) and its geometry in pixels, at the position Tiled draws it —
         * its own `x`/`y` plus the summed `offsetx`/`offsety` of the `desks` layer and every `group` above it.
         * `App\Floor\DeskSlots` judges these very objects, so nothing parses them a second time.
         *
         * @var list<array{name: string, x: float, y: float, w: float, h: float}>
         */
        public readonly array $desks,
        /**
         * The ONE `desks` object carrying `reserved_for`, named by its Tiled `id` as a refusal names it (`id 3`),
         * with the role it is reserved for; `null` when the map reserves none. The server only reads and reports it:
         * which seat sits there is the client's slot function (`docs/design/FLOOR.md § 3.2`).
         *
         * @var array{name: string, role: string}|null
         */
        public readonly ?array $reserved,
    ) {}

    /**
     * A stored document, parsed — or `null` where there is none to read: a REMOVAL's
     * `document NULL` (`docs/design/FLEET-STATE.md § 6.11`), a layout revision, or a map from before
     * a rule tightened. The one place a reader turns a refusal into *this revision can no longer be
     * read*, so § 3.2's `S` in the console's revisions list and in its diff, and the reservation the
     * list shows beside it, are read the same way.
     */
    public static function readable(?string $document): ?self
    {
        if ($document === null) {
            return null;
        }

        try {
            return self::parse($document);
        } catch (InvalidFloorMap) {
            return null;
        }
    }

    /**
     * How the console states a map's reservation — `id 3 for pm`, or `none`. One spelling for the revisions list and
     * the save result, so the two cannot describe one map two ways.
     */
    public function reservationLabel(): string
    {
        return $this->reserved === null
            ? 'none'
            : $this->reserved['name'].' for '.$this->reserved['role'];
    }

    /** § 4.6: the room's FOOTPRINT on a planned floor — `width × tilewidth` pixels. */
    public function pixelWidth(): int
    {
        return $this->grid['width'] * $this->grid['tilewidth'];
    }

    /** § 4.6: the room's FOOTPRINT on a planned floor — `height × tileheight` pixels. */
    public function pixelHeight(): int
    {
        return $this->grid['height'] * $this->grid['tileheight'];
    }

    /**
     * A ROOM's map: every rule § 10.3's table states, with the `desks` layer REQUIRED.
     *
     * @throws InvalidFloorMap when the document is one this store will not hold, naming why
     */
    public static function parse(string $document): self
    {
        $bytes = strlen($document);

        if ($bytes > self::MAX_BYTES) {
            throw new InvalidFloorMap(sprintf(
                'This map is %s bytes and the store accepts at most %s. A floor map is CSV text '
                .'(docs/design/FLOOR.md § 10.1 clause 3), so a document this large is carrying '
                .'something other than a room.',
                number_format($bytes),
                number_format(self::MAX_BYTES),
            ));
        }

        // ⛔ DECODED IN OBJECT MODE: a JSON object is a `stdClass` and a JSON array is a PHP list, everywhere in the
        // tree. `json_decode(…, true)` decodes `{}` and `[]` to the same PHP value, and this reader asks LIST questions
        // — `layers` (a group's included), `tilesets`, a layer's `data`, the `desks` layer's `objects` — where `[]` is
        // a legal list and `{}` is not one. A floor's `hallway` arrives decoded this way too
        // (`App\Building\BuildingLayout`), which is what lets one `structure()` read both.
        try {
            $decoded = json_decode($document, false, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new InvalidFloorMap(self::notJsonMessage($document, $e->getMessage()), previous: $e);
        }

        // `{}` is a `stdClass`, so it passes here and reaches the refusal that names what it lacks: *not a Tiled MAP*.
        if (! $decoded instanceof \stdClass) {
            throw new InvalidFloorMap(self::notAnObjectMessage($decoded));
        }

        $grid = self::structure($decoded, 'This map');

        [$desks, $reserved] = DeskLayer::read($decoded->layers, $grid);

        return new self($document, count($desks), $grid, $desks, $reserved);
    }

    /**
     * A FLOOR's `hallway` — § 4.6's member, read by § 10.3's table "with one row inverted": a `desks` layer PRESENT is
     * the refusal.
     *
     * ⚠ IT TAKES A DECODED DOCUMENT AND RETURNS NOTHING, unlike `parse()` above, because the hallway lives INSIDE the
     * layout document: it has no bytes of its own to hold, no `S` (it declares no slots) and no revision (the layout's
     * is its). Its size is covered by the layout's write bound. The document is OBJECT-mode decoded, as `parse()`
     * decodes a room's.
     *
     * @throws InvalidFloorMap naming the clause, in the same words a room's map earns
     */
    public static function hallway(\stdClass $decoded): void
    {
        self::structure($decoded, "This floor's hallway");

        $desks = DeskLayer::all($decoded->layers);

        if ($desks !== []) {
            throw new InvalidFloorMap(sprintf(
                'This hallway declares an object layer named `%s`. A hallway seats nobody: '
                .'docs/design/FLOOR.md § 3.2\'s slot function runs per ROOM against that room\'s '
                .'own `S`, so a slot outside every room would be a desk no install owns '
                .'(§ 4.6, § 10.3). Draw the corridor\'s tiles here and the desks in the rooms\' '
                .'own maps.',
                DeskLayer::NAME,
            ));
        }
    }

    /**
     * Every read § 10.3's table makes of a Tiled document REGARDLESS of whether it is a room's
     * map or a floor's hallway, in one place so the two can never be checked differently.
     *
     * @param  string  $what  how the refusals name this document to the operator
     * @return array{width: int, height: int, tilewidth: int, tileheight: int}
     */
    private static function structure(\stdClass $decoded, string $what): array
    {
        if (($decoded->type ?? null) !== 'map') {
            throw new InvalidFloorMap(sprintf(
                '%s is not a Tiled MAP: its `type` must be "map" and this document declares '
                .'%s. A tileset is referenced BY the map (docs/design/FLOOR.md § 10.1 clause 3), '
                .'not stored in its place.',
                $what,
                isset($decoded->type) && is_scalar($decoded->type)
                    ? '"'.$decoded->type.'"'
                    : 'none',
            ));
        }

        if (($decoded->infinite ?? false) === true) {
            throw new InvalidFloorMap(sprintf(
                '%s is INFINITE, so Tiled stores its tile data in `chunks` rather than in '
                .'each layer\'s `data` — an encoding this check does not read, and § 10.1 clause 3 '
                .'is explicit that "a file this clause cannot parse is a RED, never a skip". '
                .'Export it as a fixed-size map.',
                $what,
            ));
        }

        self::refuseEmbeddedBytes($decoded);
        self::refuseUnshippedTilesets($decoded, $what);

        // A PHP array IS a JSON list in this decode, so `{}` — empty or keyed — is refused here.
        $layers = $decoded->layers ?? null;

        if (! is_array($layers)) {
            throw new InvalidFloorMap($what.' declares no `layers` array, so it declares no room at all.');
        }

        self::refuseUnreadableLayerData($layers);

        return self::grid($decoded, $what);
    }

    /** A document that did not PARSE — the JSON error is real here, and is the whole of the news. */
    private static function notJsonMessage(string $document, string $error): string
    {
        if (str_starts_with(ltrim($document), '<')) {
            return 'This is the `.tmx` (XML) spelling of a Tiled map. The store holds the JSON '
                .'spelling: in Tiled, File → Export As → JSON map files (`.tmj`). Both are valid '
                .'Tiled (docs/design/FLOOR.md § 10.1 clause 1); this store reads one of them, so '
                .'that one rule lives in one parser.';
        }

        return 'This is not JSON ('.$error.'). Export the floor from Tiled as a JSON map '
            .'(`.tmj`) and paste the whole file.';
    }

    /**
     * A document that PARSED and is not an object. Separate from the message above because the decode succeeded, so
     * there is no JSON error to report.
     */
    private static function notAnObjectMessage(mixed $decoded): string
    {
        return sprintf(
            'This is %s, and a Tiled map is a JSON object. Export the floor from Tiled as a JSON '
            .'map (`.tmj`) and paste the whole file.',
            is_array($decoded) ? 'a JSON array' : 'a JSON '.get_debug_type($decoded),
        );
    }

    /**
     * ⛔ § 10.3's GRID ROW: what the renderer draws the room at, and the room's FOOTPRINT on a planned floor (§ 4.6 —
     * "extent lives in the room, position lives on the floor, and nothing lives in both"). A map with no readable grid
     * has no extent to check a floor plan against, and the refusal is here rather than at the plan because the plan is
     * the document that does NOT get to say how big a room is.
     *
     * `orientation` is checked in the same pass: the floor is drawn under § 10.4's one projection over an orthogonal
     * grid, so a map in another projection is refused by name rather than drawn flat.
     *
     * @return array{width: int, height: int, tilewidth: int, tileheight: int}
     */
    private static function grid(\stdClass $decoded, string $what): array
    {
        $orientation = $decoded->orientation ?? null;

        if ($orientation !== 'orthogonal') {
            throw new InvalidFloorMap(sprintf(
                '%s declares the orientation %s. docs/design/FLOOR.md § 10.3 admits `orthogonal` '
                .'and nothing else: the floor is drawn under one projection over an orthogonal grid, '
                .'and an isometric map recedes along two axes — a different projection, '
                .'refused by name rather than drawn flat.',
                $what,
                is_scalar($orientation) ? '`'.$orientation.'`' : 'none',
            ));
        }

        $grid = [];

        foreach (self::GRID_MEMBERS as $member) {
            $value = $decoded->$member ?? null;

            // Tiled writes these as JSON numbers, so an integer-valued float (`10.0`) is the
            // same authored value and is normalised rather than refused; anything that is not a
            // whole positive number is a grid this store cannot compute a footprint from.
            if (! is_int($value) && ! (is_float($value) && $value === floor($value))) {
                throw new InvalidFloorMap(sprintf(
                    '%s declares `%s` as %s. docs/design/FLOOR.md § 10.3: the grid is `width`, '
                    .'`height`, `tilewidth` and `tileheight`, each a positive integer — it is the '
                    .'room\'s pixel size, and since card#9292 it is also the room\'s FOOTPRINT on '
                    .'a planned floor (§ 4.6), which is why a map that does not state it is '
                    .'refused rather than stored.',
                    $what,
                    $member,
                    isset($decoded->$member) && is_scalar($value) ? '`'.$value.'`' : 'nothing at all',
                ));
            }

            if ((int) $value < 1) {
                throw new InvalidFloorMap(sprintf(
                    '%s declares `%s` as %d, and the grid\'s four members are each a POSITIVE '
                    .'integer (docs/design/FLOOR.md § 10.3). A room of no width draws nothing and '
                    .'occupies no footprint on a planned floor (§ 4.6).',
                    $what,
                    $member,
                    (int) $value,
                ));
            }

            $grid[$member] = (int) $value;
        }

        return $grid;
    }

    /**
     * ⛔ CLAUSE 3's SECOND HALF — "embeds no tileset image" — in the form the JSON spelling makes
     * checkable. TMX embeds bytes by putting `<data>` inside `<image>`; TMJ has no such element,
     * so the same act is a `data:` URI in the value of `image`. The walk is over the WHOLE
     * document rather than over `tilesets` alone, because the property being protected is not
     * "the tileset is clean" — it is that no image reaches this store without a path (§ 10.1
     * clause 2: "an asset embedded inside another file has no path of its own, therefore no
     * manifest row, therefore no provenance"), and a `data:` URI in a tile property or a custom
     * property is that same asset.
     *
     * @param  array<mixed>|\stdClass  $node  a JSON array or a JSON object — the walk reads both
     */
    private static function refuseEmbeddedBytes(array|\stdClass $node, string $path = ''): void
    {
        foreach ($node as $key => $value) {
            $here = $path === '' ? (string) $key : $path.'.'.$key;

            if (is_array($value) || $value instanceof \stdClass) {
                self::refuseEmbeddedBytes($value, $here);

                continue;
            }

            if (is_string($value) && preg_match('/^\s*data:/i', $value) === 1) {
                throw new InvalidFloorMap(sprintf(
                    '`%s` carries a `data:` URI — an image embedded in the map itself. An embedded '
                    .'image has no path, so nothing can record where it came from '
                    .'(docs/design/FLOOR.md § 10.1 clauses 2 and 3). Reference the tileset by '
                    .'`source` and keep its image a file.',
                    $here,
                ));
            }
        }
    }

    /**
     * ⛔ § 10.3's `tilesets[]` ROW: every entry's `source` resolves "to a tileset **the repository ships** under
     * `resources/floor/`". A room whose tileset is not in the tree draws as nothing at all, and the operator who
     * pasted it is the only person who can fix it.
     *
     * ⚠ The path is resolved UNDER the asset root and is refused if it leaves it — a `source` is authored text arriving
     * from a form, and `../../server/.env` is a path like any other. `App\Floor\FloorAssets::resolve()` owns that
     * containment. What no check here can do is say that the picture in the file is the one its manifest row describes.
     */
    private static function refuseUnshippedTilesets(\stdClass $decoded, string $what): void
    {
        $tilesets = $decoded->tilesets ?? [];

        if (! is_array($tilesets)) {
            throw new InvalidFloorMap($what.' declares `tilesets` as something other than a list of tilesets.');
        }

        foreach ($tilesets as $position => $tileset) {
            if (! $tileset instanceof \stdClass) {
                throw new InvalidFloorMap(sprintf('%s declares a `tilesets` entry (#%s) that is not an object.', $what, (string) $position));
            }

            // An entry with no `source` is an EMBEDDED tileset. It is refused for its image by
            // the walk above when it carries one; refusing it here as well would name the wrong
            // clause for a tileset that merely declares its tiles inline, which § 10.3 does not
            // ask this table to refuse.
            if (! property_exists($tileset, 'source')) {
                continue;
            }

            $source = $tileset->source;

            if (! is_string($source) || $source === '') {
                throw new InvalidFloorMap(sprintf(
                    '%s declares a `tilesets` entry (#%s) whose `source` is not a path. '
                    .'docs/design/FLOOR.md § 10.3: a tileset is referenced by `source`, and the '
                    .'reference must name a tileset this repository ships under `resources/floor/`.',
                    $what,
                    (string) $position,
                ));
            }

            $suffix = strtolower(substr($source, (int) strrpos($source, '.')));

            if (! in_array($suffix, FloorAssets::TILESET_SPELLINGS, true)) {
                throw new InvalidFloorMap(sprintf(
                    '%s names the tileset `%s`, whose suffix is none of Tiled\'s tileset '
                    .'spellings (%s). docs/design/FLOOR.md § 10.1 clause 1 admits both, and a '
                    .'`source` that is neither cannot be a tileset this repository ships.',
                    $what,
                    $source,
                    '`'.implode('`, `', FloorAssets::TILESET_SPELLINGS).'`',
                ));
            }

            if (FloorAssets::resolve($source) === null) {
                throw new InvalidFloorMap(sprintf(
                    '%s names the tileset `%s`, which this repository does not ship under '
                    .'`resources/floor/`. docs/design/FLOOR.md § 10.3 requires every `source` to '
                    .'resolve to a vendored tileset — one the two asset gates have a manifest row '
                    .'for (§ 10.1) — because a map whose tiles nothing serves draws as an empty '
                    .'room and says nothing about why. The tileset shipped today is '
                    .'`tiles/floor-plane.tsx`.',
                    $what,
                    $source,
                ));
            }
        }
    }

    /**
     * ⛔ CLAUSE 3's FIRST HALF — every tile layer stores its data "plainly, as CSV". The check
     * reads what the layer says about ITSELF (`compression`, then `encoding`, then the shape of
     * `data`), which is § 10.1's own posture: "every verdict is a value the file states about
     * itself, so nothing in this clause turns on a measurement that can move".
     *
     * ⚠ IT RECURSES INTO `group` LAYERS. Tiled nests layers, and a check that walked the top level alone would admit,
     * one level down, the very layer it exists to refuse.
     *
     * @param  array<mixed>  $layers
     */
    private static function refuseUnreadableLayerData(array $layers): void
    {
        foreach ($layers as $layer) {
            if (! $layer instanceof \stdClass) {
                throw new InvalidFloorMap('A layer in this map is not an object — the document is not a Tiled map.');
            }

            $type = $layer->type ?? null;
            $name = is_scalar($layer->name ?? null) ? (string) $layer->name : '(unnamed)';

            if ($type === 'group') {
                self::refuseUnreadableLayerData(self::groupLayers($layer, $name));
            } elseif ($type === 'tilelayer') {
                self::refuseUnreadableTileData($layer, $name);
            }
        }
    }

    /**
     * ⛔ A GROUP's `layers` IS A LIST, and a JSON object in its place is refused by name: read as an empty group, a
     * keyed `{"k": …}` would hide every layer in it from the checks a top-level one meets.
     *
     * @return array<mixed>
     */
    private static function groupLayers(\stdClass $group, string $name): array
    {
        $children = $group->layers ?? [];

        if (! is_array($children)) {
            throw new InvalidFloorMap(sprintf(
                'Group layer "%s" stores its `layers` as %s rather than as the list of layers '
                .'a group carries. docs/design/FLOOR.md § 10.3 reads `layers` as a JSON array '
                .'at every level Tiled nests it, so a layer inside a group is held to every '
                .'rule a top-level one is.',
                $name,
                InvalidFloorMap::shapeOf($children),
            ));
        }

        return $children;
    }

    /** One tile layer's `compression`, then its `encoding`, then the shape of its `data`. */
    private static function refuseUnreadableTileData(\stdClass $layer, string $name): void
    {
        $compression = is_scalar($layer->compression ?? null) ? (string) $layer->compression : '';

        if ($compression !== '') {
            throw new InvalidFloorMap(sprintf(
                'Tile layer "%s" declares compression "%s". A floor map stores its tile data '
                .'plainly, as CSV (docs/design/FLOOR.md § 10.1 clause 3): in Tiled, Map → Map '
                .'Properties → Tile Layer Format → CSV.',
                $name,
                $compression,
            ));
        }

        $encoding = is_scalar($layer->encoding ?? null) ? (string) $layer->encoding : 'csv';

        if ($encoding !== 'csv') {
            throw new InvalidFloorMap(sprintf(
                'Tile layer "%s" declares encoding "%s". A floor map stores its tile data '
                .'plainly, as CSV (docs/design/FLOOR.md § 10.1 clause 3): in Tiled, Map → Map '
                .'Properties → Tile Layer Format → CSV.',
                $name,
                $encoding,
            ));
        }

        $data = $layer->data ?? null;

        if (! is_array($data)) {
            // The sentence names what the layer DOES carry: a string is the base64 or compressed form under
            // another name.
            throw new InvalidFloorMap(sprintf(
                'Tile layer "%s" stores its `data` as %s rather than as the array a CSV '
                .'layer carries%s. docs/design/FLOOR.md § 10.1 clause 3 admits one layer form '
                .'per format, and for JSON that form is the array.',
                $name,
                InvalidFloorMap::shapeOf($data),
                is_string($data) ? ' — a base64 or compressed layer under another name' : '',
            ));
        }
    }
}
