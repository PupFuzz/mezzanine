<?php

namespace Tests\Feature;

use Illuminate\Foundation\DevCommands;
use Tests\TestCase;

/**
 * `composer dev` runs `artisan dev`, and the framework adds an `npm run dev` process to it wherever a
 * package.json exists, whether or not that file declares a `dev` script. npm refuses to run one that is
 * not declared.
 */
class TheDevCommandRunsOnlyDeclaredNpmScriptsTest extends TestCase
{
    public function test_every_npm_script_artisan_dev_runs_is_declared_in_package_json(): void
    {
        $package = json_decode((string) file_get_contents(base_path('package.json')), true, flags: JSON_THROW_ON_ERROR);
        $commands = array_column(DevCommands::commands(), 'command', 'name');

        $this->assertArrayHasKey('server', $commands, 'artisan dev registered no processes, so this checked nothing');

        foreach ($commands as $name => $command) {
            if (preg_match('/^npm run (\S+)/', $command, $script)) {
                $this->assertArrayHasKey($script[1], $package['scripts'] ?? [],
                    "artisan dev's `{$name}` process runs `{$command}`, which package.json does not declare");
            }
        }
    }
}
