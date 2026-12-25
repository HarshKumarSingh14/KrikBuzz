export default function LeaderboardTab({
  leaderboard,
  loading,
  error,
  currentUserId,
  onRetry,
}) {
  if (loading && leaderboard.length === 0) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="h-14 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-center">
        <p className="text-sm font-medium text-rose-300">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-xl bg-rose-500/20 px-4 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
        >
          Retry
        </button>
      </div>
    );
  }

  if (leaderboard.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
        <p className="text-sm font-medium text-slate-300">No predictions on the board yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Predict the next over&apos;s run bucket to claim #1 when the over finishes!
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
      <div className="border-b border-slate-800 px-4 py-3">
        <h2 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
          Live Fan Leaderboard
        </h2>
      </div>

      <ul className="divide-y divide-slate-800/80">
        {leaderboard.map((entry) => {
          const isMe = currentUserId && entry.userId === currentUserId;
          const rankBadge =
            entry.rank === 1
              ? 'bg-amber-400 text-slate-950'
              : entry.rank === 2
              ? 'bg-slate-300 text-slate-950'
              : entry.rank === 3
              ? 'bg-amber-700 text-amber-100'
              : 'bg-slate-800 text-slate-300';

          return (
            <li
              key={entry.userId}
              className={`flex items-center justify-between gap-3 px-4 py-3 ${
                isMe ? 'bg-emerald-500/10' : ''
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${rankBadge}`}
                >
                  {entry.rank}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">
                    {entry.name}
                    {isMe && (
                      <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        YOU
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {entry.exactHits} exact • {entry.adjacentHits} close • {entry.predictionsCount}{' '}
                    picks
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <div className="text-base font-extrabold text-emerald-400 tabular-nums">
                  {entry.points}
                </div>
                <div className="text-[10px] font-medium text-slate-500 uppercase">pts</div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
