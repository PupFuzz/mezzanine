<?php

namespace App\Admin;

/**
 * ⛔ THE CONSOLE'S MODULE LIST, IN ONE PLACE: the navigation, the console's landing page and the "which module am I in"
 * highlight all read it, so a module is added by adding an entry HERE, in the same change as its routes.
 *
 * ⚠ NO MODULE IS LISTED BEFORE IT EXISTS: a nav item pointing at nothing is a false statement to the operator.
 */
final class ConsoleModules
{
    /**
     * @return list<array{key: string, label: string, route: string, blurb: string}>
     */
    public static function all(): array
    {
        return [
            [
                'key' => 'users',
                'label' => 'Users',
                'route' => 'admin.users.index',
                'blurb' => 'Accounts that can sign in: add, edit and retire.',
            ],
            [
                'key' => 'building',
                'label' => 'Floors',
                'route' => 'admin.building.index',
                'blurb' => 'Name a floor, choose its theme, and put rooms on it.',
            ],
            [
                'key' => 'floors',
                'label' => 'Room maps',
                'route' => 'admin.floors.index',
                'blurb' => 'The map each room takes its desks from. Rooms without one use the standard map.',
            ],
            [
                'key' => 'layout',
                'label' => 'Building layout',
                'route' => 'admin.layout.edit',
                'blurb' => 'Which rooms share a floor and where each is drawn. Every save can be restored.',
            ],
            [
                'key' => 'rooms',
                'label' => 'Rooms',
                'route' => 'admin.rooms.index',
                'blurb' => 'Create, rename and retire the rooms agents sit in.',
            ],
            [
                'key' => 'agents',
                'label' => 'Agents',
                'route' => 'admin.agents.index',
                'blurb' => 'Who reports to this install, the room each sits in, and retiring one.',
            ],
            [
                'key' => 'tokens',
                'label' => 'Agent tokens',
                'route' => 'admin.tokens.index',
                'blurb' => 'Add an agent by issuing its reporter token; revoke one later. Asks for your password first.',
            ],
        ];
    }
}
