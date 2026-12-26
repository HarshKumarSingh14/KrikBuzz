export default function ScoreboardCard({ match, connectionStatus }) {
  if (!match) return null;

  const { title, format, status, scoreboard, result, currentInnings } = match;
  const isLiveConn = connectionStatus === 'live';

  return (
    <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-4 shadow-xl sm:p-5">
      {/* Top row: Format, Match Title & Connection Status */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold tracking-wider text-slate-300 uppercase">
            {format || 'T20'}
          </span>
          <h1 className="text-sm font-semibold text-slate-200 sm:text-base">{title}</h1>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
            isLiveConn
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isLiveConn ? 'animate-pulse bg-emerald-400' : 'animate-ping bg-amber-400'
            }`}
          />
          {isLiveConn ? 'Live' : 'Reconnecting'}
        </span>
      </div>

      {/* Main Score */}
      <div
        className="flex items-end justify-between gap-4 border-b border-slate-800/80 pb-4"
        aria-live="polite"
      >
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tracking-wider text-emerald-400 uppercase">
              {scoreboard.battingTeamShort || scoreboard.battingTeam} • Innings {currentInnings}
            </span>
            {status === 'completed' && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                Final
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-5xl">
              {scoreboard.runs}/{scoreboard.wickets}
            </span>
            <span className="text-base font-medium text-slate-400 tabular-nums sm:text-lg">
              ({scoreboard.overs} ov)
            </span>
          </div>
        </div>

        <div className="text-right">
          <div className="text-xs text-slate-400">CRR</div>
          <div className="text-lg font-bold text-white tabular-nums">
            {Number(scoreboard.currentRunRate || 0).toFixed(2)}
          </div>
          {scoreboard.target != null && (
            <div className="mt-0.5 text-xs text-amber-300 tabular-nums">
              Target {scoreboard.target}
              {scoreboard.requiredRunRate != null && ` • RRR ${scoreboard.requiredRunRate.toFixed(2)}`}
            </div>
          )}
        </div>
      </div>

      {/* Innings 1 summary when in Innings 2 */}
      {scoreboard.innings2 && scoreboard.innings1 && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
          <span>
            1st Inn ({scoreboard.innings1.battingTeamShort}):{' '}
            <strong className="text-white tabular-nums">
              {scoreboard.innings1.runs}/{scoreboard.innings1.wickets}
            </strong>{' '}
            ({scoreboard.innings1.overs} ov)
          </span>
          {result ? (
            <span className="font-semibold text-emerald-400">{result}</span>
          ) : (
            <span className="text-amber-300 tabular-nums">
              Need {Math.max(0, scoreboard.target - scoreboard.runs)} runs
            </span>
          )}
        </div>
      )}

      {/* Crease & Bowler Strip */}
      <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-2 sm:block">
          <span className="text-slate-400">Striker</span>
          <div className="font-semibold text-white">{scoreboard.striker}*</div>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-2 sm:block">
          <span className="text-slate-400">Non-Striker</span>
          <div className="font-medium text-slate-200">{scoreboard.nonStriker}</div>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-2 sm:block">
          <span className="text-slate-400">Bowler</span>
          <div className="font-semibold text-sky-300">{scoreboard.bowler}</div>
        </div>
      </div>
    </section>
  );
}
