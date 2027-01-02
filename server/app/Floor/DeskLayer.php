<?php

namespace App\Floor;

use App\Support\Anchored;
use App\Support\Slug;

/**
 * A room map's `desks` layer, read into its desk slots and the one reservation (`docs/design/FLOOR.md § 3.2`, § 10.3).
 *
 * `App\Floor\FloorMap` reads the rest of the document first and hands over its layers and its grid, so every layer
 * here is an object, and every group's `layers` is a list.
 */
final class DeskLayer
{
    /** § 10.3's object layer: "an object layer named `desks` whose objects are the slots". */
    public const NAME = 'desks';

    /**
     * § 10.3's allowlist for a `desks` object's `properties`: ONE name. A desk may be reserved for a ROLE; it may
     * never name a seat.
     */
    private const RESERVED_FOR = 'reserved_for';

    /**
     * § 3.2's `S` and the one reservation, refusing every way a `desks` layer can fail to state them. Objects are
     * judged in the order the layer lists them, and each is judged whole before the next; that the reserved desk's
     * `id` is its alone is asked last, because it is a question about all of them.
     *
     * @param  array<mixed>  $layers
     * @param  array{width: int, height: int, tilewidth: int, tileheight: int}  $grid
     * @return array{0: list<array{name: string, x: float, y: float, w: float, h: float}>, 1: array{name: string, role: string}|null}
     */
    public static function read(array $layers, array $grid): array
    {
        $deskLayer = self::only($layers);
        $objects = self::objects($deskLayer['layer']);
        $offset = self::offset($deskLayer);

        $slots = [];
        $ids = [];
        $reserved = null;
        $reservedId = null;

        foreach ($objects as $index => $object) {
            $id = self::idOf($object);
            $named = $id !== null ? 'id '.$id : 'object #'.($index + 1).' (it declares no `id`)';

            if (! $object instanceof \stdClass) {
                throw new InvalidFloorMap(sprintf('The `%s` layer carries %s, which is not an object.', self::NAME, $named));
            }

            $role = self::reservedFor($object, $named);

            if ($role !== null) {
                self::refuseReservation($reserved, $id, $named);

                $reserved = ['name' => $named, 'role' => $role];
                $reservedId = $id;
            }

            if ($id !== null) {
                $ids[] = $id;
            }

            $slots[] = self::slot($object, $named, $offset, $grid);
        }

        if ($reserved !== null && count(array_keys($ids, $reservedId, true)) > 1) {
            throw new InvalidFloorMap(sprintf(
                'Desk slot %s is reserved, and another desk slot declares `id` %s too; a reserved '
                .'desk is found by its Tiled id, so it must be the only one. Give each desk slot its '
                .'own id and save again.',
                $reserved['name'],
                $reservedId,
            ));
        }

        return [$slots, $reserved];
    }

    /**
     * The map's one `desks` layer: none is a room with no slots, and two are two answers to `S`.
     *
     * @param  array<mixed>  $layers
     * @return array{layer: \stdClass, groups: list<\stdClass>}
     */
    private static function only(array $layers): array
    {
        $found = self::all($layers);

        if ($found === []) {
            throw new InvalidFloorMap(sprintf(
                'This map declares no object layer named `%s`, so it declares no desk slots. '
                .'docs/design/FLOOR.md § 10.3: "The map declares an object layer named `desks` '
                .'whose objects are the slots of § 3.2".',
                self::NAME,
            ));
        }

        if (count($found) > 1) {
            throw new InvalidFloorMap(sprintf(
                'This map declares %d object layers named `%s`. `S` — the number of desk slots the '
                .'floor has — would have %d answers, and the seat-to-slot function of '
                .'docs/design/FLOOR.md § 3.2 takes exactly one.',
                count($found),
                self::NAME,
                count($found),
            ));
        }

        return $found[0];
    }

    /** @return non-empty-list<mixed> the `desks` layer's objects, in the order it lists them, each still to be judged */
    private static function objects(\stdClass $layer): array
    {
        $objects = $layer->objects ?? null;

        if ($objects !== null && ! is_array($objects)) {
            throw new InvalidFloorMap(sprintf(
                'The `%s` layer stores its `objects` as %s rather than as the list of slots '
                .'docs/design/FLOOR.md § 10.3 counts.',
                self::NAME,
                InvalidFloorMap::shapeOf($objects),
            ));
        }

        if ($objects === null || $objects === []) {
            throw new InvalidFloorMap(sprintf(
                'The `%s` layer declares no objects, so this floor has no desk slots at all and '
                .'every seat on it would be in § 3.2\'s overflow row.',
                self::NAME,
            ));
        }

        return $objects;
    }

    /** A desk object's Tiled `id` in its string form, or `null` when it declares none that can be written down. */
    private static function idOf(mixed $object): ?string
    {
        return $object instanceof \stdClass && isset($object->id) && is_scalar($object->id)
            ? (string) $object->id
            : null;
    }

    /**
     * A room has ONE reserved desk, and it declares an `id`: the client resolves the reservation by it.
     *
     * @param  array{name: string, role: string}|null  $already  the reservation an earlier object made
     */
    private static function refuseReservation(?array $already, ?string $id, string $named): void
    {
        if ($already !== null) {
            throw new InvalidFloorMap(sprintf(
                'Desk slots %s and %s are both reserved; a room has one reserved desk. '
                .'Unreserve one and save again.',
                $already['name'],
                $named,
            ));
        }

        if ($id === null) {
            throw new InvalidFloorMap(sprintf(
                'Desk slot %s is reserved and declares no `id`; a reserved desk is found by '
                .'its Tiled id. Give it one and save again.',
                $named,
            ));
        }
    }

    /**
     * One desk where Tiled SHOWS it — its own `x`/`y` plus `offset()`'s sum — refused when any of it lies outside the
     * grid: the grid is the room's footprint (§ 4.6), and a desk drawn past it would overhang a neighbour the
     * footprint check had passed.
     *
     * @param  array{x: float, y: float}  $offset
     * @param  array{width: int, height: int, tilewidth: int, tileheight: int}  $grid
     * @return array{name: string, x: float, y: float, w: float, h: float}
     */
    private static function slot(\stdClass $object, string $named, array $offset, array $grid): array
    {
        $x = $offset['x'] + self::objectNumber($object, 'x', $named);
        $y = $offset['y'] + self::objectNumber($object, 'y', $named);
        $width = self::objectNumber($object, 'width', $named);
        $height = self::objectNumber($object, 'height', $named);

        $pixelWidth = $grid['width'] * $grid['tilewidth'];
        $pixelHeight = $grid['height'] * $grid['tileheight'];

        if ($x < 0 || $y < 0 || $x + $width > $pixelWidth || $y + $height > $pixelHeight) {
            throw new InvalidFloorMap(sprintf(
                'Desk slot %s is not wholly inside this room\'s grid: it spans %g–%g × %g–%g '
                .'and the grid is %d × %d pixels (%d × %d tiles of %d × %d). '
                .'docs/design/FLOOR.md § 10.3 refuses it by name since card#9292, because the '
                .'grid is the room\'s FOOTPRINT on a planned floor (§ 4.6) and a desk drawn '
                .'past it would overhang a neighbour the footprint check had passed, silently.',
                $named,
                $x, $x + $width, $y, $y + $height,
                $pixelWidth, $pixelHeight,
                $grid['width'], $grid['height'], $grid['tilewidth'], $grid['tileheight'],
            ));
        }

        return ['name' => $named, 'x' => $x, 'y' => $y, 'w' => $width, 'h' => $height];
    }

    /**
     * ⛔ § 10.3's ALLOWLIST OF ONE for a desk object's `properties`: a desk may be reserved for a ROLE, by the one
     * property `reserved_for`, a Tiled `string` holding a role name of the protocol agent name's shape
     * (`App\Support\Slug::AGENT_NAME`). Every other property is refused by its name — the one an author reaches for is
     * a seat's, and a slot that named a seat would be a stored position, where § 3.2 puts a seat at a desk by a
     * function of the seats themselves.
     *
     * These refusals and the reservation ones above are on-screen wording that cites no design document.
     *
     * @return string|null the role this desk is reserved for, or `null` when it carries no reservation
     */
    private static function reservedFor(\stdClass $object, string $named): ?string
    {
        if (! property_exists($object, 'properties')) {
            return null;
        }

        // Tiled writes `properties` as a JSON ARRAY of `{name, type, value}` objects.
        if (! is_array($object->properties)) {
            throw new InvalidFloorMap(sprintf(
                'Desk slot %s stores its `properties` as %s rather than as the list of '
                .'properties Tiled writes.',
                $named,
                InvalidFloorMap::shapeOf($object->properties),
            ));
        }

        $role = null;

        foreach ($object->properties as $property) {
            $name = $property instanceof \stdClass ? ($property->name ?? null) : null;

            if ($name !== self::RESERVED_FOR) {
                throw new InvalidFloorMap(sprintf(
                    'Desk slot %s carries property %s; a desk slot may carry only `%s`.',
                    $named,
                    is_string($name) ? '`'.$name.'`' : 'with no name',
                    self::RESERVED_FOR,
                ));
            }

            if ($role !== null) {
                throw new InvalidFloorMap(sprintf(
                    'Desk slot %s carries `%s` twice; a desk is reserved for one role.',
                    $named,
                    self::RESERVED_FOR,
                ));
            }

            // Tiled's JSON map format documents `type` as `string (default)`: absent is a string.
            $type = property_exists($property, 'type') ? $property->type : 'string';
            $value = $property->value ?? null;

            if ($type !== 'string') {
                throw new InvalidFloorMap(sprintf(
                    'Desk slot %s\'s `%s` is a Tiled %s property; it must be a role name such as `pm`.',
                    $named,
                    self::RESERVED_FOR,
                    is_string($type) ? '`'.$type.'`' : 'untyped',
                ));
            }

            if (! is_string($value) || preg_match(Anchored::pattern(Slug::AGENT_NAME), $value) !== 1) {
                throw new InvalidFloorMap(sprintf(
                    'Desk slot %s\'s `%s` is %s; it must be a role name such as `pm`.',
                    $named,
                    self::RESERVED_FOR,
                    is_string($value) ? '`'.$value.'`' : InvalidFloorMap::shapeOf($value),
                ));
            }

            $role = $value;
        }

        return $role;
    }

    /**
     * A Tiled object's geometry member. Tiled writes them as JSON numbers and a hand-edited map
     * may carry an integer, so both are read; anything else is a map this store cannot place a
     * desk from, which is a refusal rather than a zero.
     */
    private static function objectNumber(\stdClass $object, string $member, string $named): float
    {
        $value = $object->$member ?? 0;

        if (! is_int($value) && ! is_float($value)) {
            throw new InvalidFloorMap(sprintf(
                'Desk slot %s declares `%s` as %s rather than a number, so where it is drawn '
                .'cannot be read (docs/design/FLOOR.md § 10.3).',
                $named,
                $member,
                is_scalar($value) ? '`'.$value.'`' : get_debug_type($value),
            ));
        }

        return (float) $value;
    }

    /**
     * Every object layer named `desks`, at any depth, each with the `group` layers it sits inside,
     * outermost first — what `offset()` sums into where Tiled draws it.
     *
     * @param  list<\stdClass>  $layers
     * @param  list<\stdClass>  $groups  the groups enclosing `$layers`, outermost first
     * @return list<array{layer: \stdClass, groups: list<\stdClass>}>
     */
    public static function all(array $layers, array $groups = []): array
    {
        $found = [];

        foreach ($layers as $layer) {
            if (($layer->type ?? null) === 'group') {
                $found = array_merge($found, self::all($layer->layers ?? [], [...$groups, $layer]));

                continue;
            }

            if (($layer->type ?? null) === 'objectgroup' && ($layer->name ?? null) === self::NAME) {
                $found[] = ['layer' => $layer, 'groups' => $groups];
            }
        }

        return $found;
    }

    /**
     * Where Tiled draws a `desks` layer's objects relative to their own `x`/`y`: the summed `offsetx`/`offsety` of the
     * layer and of every `group` above it. An absent member is Tiled's default, `0`; one that is not a number is
     * refused by name, because a desk whose position cannot be read cannot be checked against the grid. Only the
     * layers a desk's position reads are judged — a group elsewhere in the tree is not the desks' to refuse.
     *
     * ⛔ THE SERVER'S FORM OF THE CLIENT'S `mapLayers()` SUM (`floor/floor-layout.js`), which adds the same members down
     * the same tree for the tiles and the desks alike — so the position the console judges at the write is the one the
     * floor draws.
     *
     * @param  array{layer: \stdClass, groups: list<\stdClass>}  $found  one `all()` entry
     * @return array{x: float, y: float}
     */
    private static function offset(array $found): array
    {
        $offset = ['x' => 0.0, 'y' => 0.0];

        foreach ([...$found['groups'], $found['layer']] as $layer) {
            foreach (['x' => 'offsetx', 'y' => 'offsety'] as $axis => $member) {
                $value = $layer->$member ?? 0;

                if (! is_int($value) && ! is_float($value)) {
                    throw new InvalidFloorMap(sprintf(
                        'Layer %s declares `%s` as %s rather than a number, so where the `%s` '
                        .'inside it are drawn cannot be read (docs/design/FLOOR.md § 10.3).',
                        isset($layer->name) && is_string($layer->name) ? '`'.$layer->name.'`' : 'with no name',
                        $member,
                        is_scalar($value) ? '`'.$value.'`' : InvalidFloorMap::shapeOf($value),
                        self::NAME,
                    ));
                }

                $offset[$axis] += (float) $value;
            }
        }

        return $offset;
    }
}
