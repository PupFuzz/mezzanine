<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ServesAClosedRead;
use App\Read\ReadRefusal;
use App\Stats\Agents;
use App\Stats\Grid;
use App\Stats\Series;
use App\Stats\SeriesQuery;
use App\Stats\StatsRefused;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The stats read API — `docs/design/plan-16028-stats.md § 9`: what each agent and its helpers did, over any
 * stretch of the record. Every signed-in account reads it; what an observer is not told is `Agents`' to decide.
 */
class StatsController extends Controller
{
    use ServesAClosedRead;

    /** One measure or several, bucket by bucket: in total, by agent, or by one breakdown. */
    public function series(Request $request): JsonResponse
    {
        return $this->answer($request, fn (Agents $agents): array => Series::read(SeriesQuery::from($request->query(), $agents), $agents));
    }

    /** The agents the page's filter lists: those with anything recorded between `from` and `to`, to the hour. */
    public function agents(Request $request): JsonResponse
    {
        return $this->answer($request, fn (Agents $agents): array => [
            'agents' => Series::agents(Grid::of('1h', ...SeriesQuery::range($request->query()), zone: new \DateTimeZone('UTC')), $agents),
        ]);
    }

    /** @param  \Closure(Agents): array<string, mixed>  $build */
    private function answer(Request $request, \Closure $build): JsonResponse
    {
        return $this->serve(function () use ($request, $build): array|ReadRefusal {
            try {
                return $build(Agents::seenBy($request->user()->can('operate')));
            } catch (StatsRefused $e) {
                return ReadRefusal::badStatsQuery($e->getMessage(), $e->longerStep);
            }
        });
    }
}
