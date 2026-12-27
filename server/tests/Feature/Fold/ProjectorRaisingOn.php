<?php

namespace Tests\Feature\Fold;

use App\Fold\FoldEvent;
use App\Fold\Projector;

/** The shipped projector, except that it cannot project one event kind: that kind raises every time, before it writes anything. */
final class ProjectorRaisingOn extends Projector
{
    public function __construct(private readonly string $kind) {}

    public function apply(FoldEvent $e): void
    {
        if ($e->kind === $this->kind) {
            throw new \RuntimeException('unprojectable');
        }

        parent::apply($e);
    }
}
