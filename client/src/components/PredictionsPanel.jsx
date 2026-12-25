import { useState } from 'react';

const BUCKETS = [
  { id: '0-5', label: '0–5', hint: 'Quiet over' },
  { id: '6-10', label: '6–10', hint: 'Steady scoring' },
  { id: '11+', label: '11+', hint: 'Big over!' },
];

export default function PredictionsPanel({
  match,
  balls,
  user,
  predictions,
  loading,
  onSubmitPrediction,
  onRequireAuth,
}) {
  const [submittingBucket, setSubmittingBucket] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!match) return null;

  const currentCycle = match.currentCycle;
  const currentInnings = match.currentInnings;
  const legalBalls = match.scoreboard?.legalBalls ?? 0;
  const currentOver = Math.floor(legalBalls / 6);

  const hasCurrentOverStarted = balls.some(
    (b) => b.cycle === currentCycle && b.innings === currentInnings && b.over === currentOver
  );

  const upcomingOver = hasCurrentOverStarted ? currentOver + 1 : currentOver;
  const isMatchEnded = match.status === 'completed';
  const hasUpcomingOver = !isMatchEnded && upcomingOver < match.maxOvers;

  const currentOverPred = predictions.find(
    (p) => p.cycle === currentCycle && p.innings === currentInnings && p.over === currentOver
  );
  const upcomingOverPred = predictions.find(
    (p) => p.cycle === currentCycle && p.innings === currentInnings && p.over === upcomingOver
  );

  async function handlePredict(bucket) {
    setError('');
    setSuccessMsg('');

    if (!user) {
      onRequireAuth();
      return;
    }

    setSubmittingBucket(bucket);
    try {
      await onSubmitPrediction({
        innings: currentInnings,
        over: upcomingOver,
        bucket,
      });
      setSuccessMsg(`Locked in "${bucket}" for Innings ${currentInnings}, Over ${upcomingOver + 1}!`);
    } catch (err) {
      setError(err.message || 'Could not submit prediction');
    } finally {
      setSubmittingBucket(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Scoring Rules Info */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs text-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-white">Over Runs Challenge</span>
          <span className="text-slate-400">
            Exact: <strong className="text-emerald-400">+10 pts</strong> • Adjacent:{' '}
            <strong className="text-amber-300">+3 pts</strong>
          </span>
        </div>
      </div>

      {/* Active / Locked Over Status */}
      {hasCurrentOverStarted && currentOver < match.maxOvers && !isMatchEnded && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold tracking-wide text-amber-300 uppercase">
                Innings {currentInnings} • Over {currentOver + 1}
              </span>
              <p className="mt-0.5 text-xs text-slate-400">
                Over in progress — predictions locked
              </p>
            </div>
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 uppercase">
              Locked
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 opacity-75">
            {BUCKETS.map((b) => {
              const isSelected = currentOverPred?.bucket === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled
                  className={`cursor-not-allowed rounded-xl border py-2 text-center text-xs font-bold ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-950/60 text-slate-500'
                  }`}
                >
                  {b.label}
                  {isSelected && ' ✓'}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Upcoming Predictable Over Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        {isMatchEnded ? (
          <div className="py-4 text-center">
            <p className="text-sm font-semibold text-white">Match completed</p>
            <p className="mt-1 text-xs text-slate-400">
              Next match cycle begins shortly — stay tuned!
            </p>
          </div>
        ) : !hasUpcomingOver ? (
          <div className="py-4 text-center">
            <p className="text-sm font-semibold text-white">Final over of the innings</p>
            <p className="mt-1 text-xs text-slate-400">
              Next innings predictions open as soon as this innings ends.
            </p>
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Predict Innings {currentInnings} • Over {upcomingOver + 1}
                </h2>
                <p className="text-xs text-slate-400">
                  How many total runs in Over {upcomingOver + 1}? (Locks on 1st ball)
                </p>
              </div>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 uppercase">
                {upcomingOverPred ? 'Submitted' : 'Open'}
              </span>
            </div>

            {error && (
              <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {successMsg}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              {BUCKETS.map((b) => {
                const isSelected = upcomingOverPred?.bucket === b.id;
                const isDisabled = Boolean(upcomingOverPred) || submittingBucket !== null;

                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handlePredict(b.id)}
                    className={`rounded-xl border px-2 py-3 text-center transition ${
                      isSelected
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-sm'
                        : isDisabled
                        ? 'cursor-not-allowed border-slate-800 bg-slate-950/50 text-slate-500'
                        : 'border-slate-700 bg-slate-950 text-white hover:border-emerald-500/60 hover:bg-emerald-500/10 active:scale-[0.98]'
                    }`}
                  >
                    <div className="text-base font-extrabold tabular-nums">
                      {submittingBucket === b.id ? '…' : b.label}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{b.hint}</div>
                  </button>
                );
              })}
            </div>

            {!user && (
              <button
                type="button"
                onClick={onRequireAuth}
                className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 py-2 text-xs font-semibold text-emerald-300 transition hover:border-emerald-500/50 hover:bg-slate-800"
              >
                Sign in or create an account to lock in your prediction
              </button>
            )}
          </>
        )}
      </div>

      {/* User's Cycle Predictions History */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-2.5 text-xs font-bold tracking-wider text-slate-400 uppercase">
          Your Predictions (Cycle #{currentCycle})
        </h3>

        {!user ? (
          <p className="text-xs text-slate-500">Sign in to track your predictions and points.</p>
        ) : loading ? (
          <div className="h-14 animate-pulse rounded-xl bg-slate-800/70" />
        ) : predictions.length === 0 ? (
          <p className="text-xs text-slate-500">
            No predictions yet this match. Pick a bucket above before the next over starts!
          </p>
        ) : (
          <div className="space-y-2">
            {[...predictions].reverse().map((p) => {
              const isInProgress =
                p.status === 'pending' &&
                p.innings === currentInnings &&
                balls.some(
                  (b) => b.cycle === p.cycle && b.innings === p.innings && b.over === p.over
                );

              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-white">
                      Inn {p.innings} • Ov {p.over + 1}
                    </span>
                    <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">
                      {p.bucket}
                    </span>
                    {p.status === 'scored' && (
                      <span className="ml-2 text-slate-400">
                        (Actual: {p.actualRuns} runs / {p.actualBucket})
                      </span>
                    )}
                  </div>

                  {p.status === 'scored' ? (
                    <span
                      className={`rounded-full px-2 py-0.5 font-bold tabular-nums ${
                        p.points === 10
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : p.points === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      +{p.points} pts
                    </span>
                  ) : (
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        isInProgress
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {isInProgress ? 'Locked' : 'Pending'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
