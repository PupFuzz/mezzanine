<?php

namespace App\Admin;

/**
 * ⛔ THE CONSOLE'S MODULE LIST — ONE PLACE, BECAUSE USERS ARE THE FIRST MODULE AND NOT THE ONLY
 * ONE. Card#9070's operator direction is an admin console covering **users, agents and floors**,
 * split across three cards in dependency order; card#9070 built the shell and the first two
 * modules; `card#9085` added floors with the schema that card owns; card#12331 added seat tokens.
 *
 * A module is added by adding an entry HERE — the navigation, the console's landing page and the
 * "which module am I in" highlight all read this list. The alternative, and the reason this class
 * exists at all, is a nav hand-written into the layout: the next module would then be added in
 * the layout, the landing page and wherever else a link happened to be, and the three would drift
 * the first time one was missed.
 *
 * ⚠ NO MODULE IS LISTED BEFORE IT EXISTS, because a nav item pointing at nothing is a
 * statement to the operator that is false. There was deliberately no `floors` entry with a
 * "coming soon" flag while that module was somebody else's card; the entry below arrived in
 * card#9085, in the same change as its routes.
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
