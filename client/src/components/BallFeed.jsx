function getBallBadge(ball) {
  if (ball.isWicket) {
    return {
      label: 'W',
      classes: 'bg-rose-500 text-white border-rose-400/50',
      tag: ball.wicketType ? ball.wicketType.toUpperCase() : 'WICKET',
      tagClasses: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    };
  }
  if (ball.extras === 'wide') {
    return {
      label: `${ball.runs}WD`,
      classes: 'bg-amber-500 text-slate-950 border-amber-300/50',
      tag: 'WIDE',
      tagClasses: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  if (ball.extras === 'no-ball') {
    return {
      label: `${ball.runs}NB`,
      classes: 'bg-amber-500 text-slate-950 border-amber-300/50',
      tag: 'NO BALL',
      tagClasses: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  if (ball.batterRuns === 6) {
    return {
      label: '6',
      classes: 'bg-purple-500 text-white border-purple-400/50',
      tag: 'SIX',
      tagClasses: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    };
  }
  if (ball.batterRuns === 4) {
    return {
      label: '4',
      classes: 'bg-emerald-500 text-slate-950 border-emerald-300/50',
      tag: 'FOUR',
      tagClasses: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    };
  }
  return {
    label: String(ball.runs),
    classes: 'bg-slate-800 text-slate-200 border-slate-700',
    tag: null,
    tagClasses: '',
  };
}

function formatDeliveryNotation(ball) {
  if (ball.isLegal && ball.ballInOver != null) {
    return `${ball.over}.${ball.ballInOver}`;
  }
  return `${ball.over}.${ball.extras === 'wide' ? 'WD' : 'NB'}`;
}

export default function BallFeed({ balls, loading }) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="h-20 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70"
          />
        ))}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
        <p className="text-sm font-medium text-slate-300">Waiting for the next delivery…</p>
        <p className="mt-1 text-xs text-slate-500">
          Live balls stream here automatically as they are bowled.
        </p>
      </div>
    );
  }

  const newestBall = balls[0];

  return (
    <div className="space-y-2.5">
      {newestBall && (
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          Over {formatDeliveryNotation(newestBall)}, {newestBall.bowler} to {newestBall.batsman},{' '}
          {newestBall.isWicket
            ? `Wicket (${newestBall.wicketType})`
            : `${newestBall.runs} run${newestBall.runs === 1 ? '' : 's'}`}
          . {newestBall.commentary || ''}
        </div>
      )}
      {balls.map((ball) => {
        const badge = getBallBadge(ball);
        return (
          <article
            key={ball.seq}
            className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/80 p-3.5 transition hover:border-slate-700"
          >
            {/* Score Badge */}
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-sm font-extrabold tabular-nums ${badge.classes}`}
            >
              {badge.label}
            </div>

            {/* Delivery Details */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-950 px-2 py-0.5 text-xs font-bold text-slate-300 tabular-nums">
                    Ov {formatDeliveryNotation(ball)}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    Inn {ball.innings}
                  </span>
                  {badge.tag && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${badge.tagClasses}`}
                    >
                      {badge.tag}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums">#{ball.seq}</span>
              </div>

              <p className="mt-1.5 text-sm font-medium text-slate-100">
                <span className="text-sky-300">{ball.bowler}</span> to{' '}
                <span className="text-white">{ball.batsman}</span>
              </p>

              <p className="mt-0.5 text-xs text-slate-300">
                {ball.commentary ? (
                  ball.commentary
                ) : (
                  <span className="text-slate-400">
                    {ball.isWicket
                      ? `OUT (${ball.wicketType}) — ${ball.dismissedPlayer || ball.batsman} departs!`
                      : ball.extras
                      ? `${ball.extras === 'wide' ? 'Wide ball' : 'No-ball'}, ${ball.runs} run${
                          ball.runs === 1 ? '' : 's'
                        } added.`
                      : ball.runs === 0
                      ? 'Dot ball, solid defence.'
                      : `${ball.runs} run${ball.runs === 1 ? '' : 's'} scored.`}{' '}
                    <span className="ml-1 italic text-slate-500">Generating AI commentary…</span>
                  </span>
                )}
              </p>
            </div>
          </article>
        );
      })}
    </div>
  );
}
