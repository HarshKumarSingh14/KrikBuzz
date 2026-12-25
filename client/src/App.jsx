import { useCallback, useEffect, useState } from 'react';
import AuthModal from './components/AuthModal';
import BallFeed from './components/BallFeed';
import LeaderboardTab from './components/LeaderboardTab';
import PredictionsPanel from './components/PredictionsPanel';
import ScoreboardCard from './components/ScoreboardCard';
import { useMatchSocket } from './hooks/useMatchSocket';
import {
  clearStoredAuth,
  fetchLeaderboard,
  fetchMatches,
  fetchMyPredictions,
  getStoredAuth,
  saveStoredAuth,
  submitPrediction,
} from './lib/api';

const MATCH_ID = 'demo';

export default function App() {
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [matchLoading, setMatchLoading] = useState(true);
  const [matchError, setMatchError] = useState('');

  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState('');

  const [predictions, setPredictions] = useState([]);
  const [predictionsLoading, setPredictionsLoading] = useState(false);

  const [mobileTab, setMobileTab] = useState('feed'); // 'feed' | 'predict' | 'leaderboard'
  const [desktopSideTab, setDesktopSideTab] = useState('predict'); // 'predict' | 'leaderboard'

  const loadMatch = useCallback(async () => {
    try {
      setMatchError('');
      const data = await fetchMatches();
      const demo = data.matches?.find((m) => m.id === MATCH_ID) || data.matches?.[0] || null;
      if (!demo) {
        setMatchError('Demo match not found');
      } else {
        setMatch(demo);
      }
    } catch (err) {
      setMatchError(err.message || 'Failed to load match scoreboard');
    } finally {
      setMatchLoading(false);
    }
  }, []);

  const loadLeaderboard = useCallback(async () => {
    try {
      setLeaderboardError('');
      const data = await fetchLeaderboard(MATCH_ID);
      setLeaderboard(data.leaderboard || []);
    } catch (err) {
      setLeaderboardError(err.message || 'Failed to load leaderboard');
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const loadPredictions = useCallback(async (token) => {
    if (!token) {
      setPredictions([]);
      return;
    }
    setPredictionsLoading(true);
    try {
      const data = await fetchMyPredictions(MATCH_ID, token);
      setPredictions(data.predictions || []);
    } catch (err) {
      if (err.status === 401) {
        clearStoredAuth();
        setAuth({ token: null, user: null });
        setPredictions([]);
      }
    } finally {
      setPredictionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatch();
    loadLeaderboard();
  }, [loadMatch, loadLeaderboard]);

  useEffect(() => {
    loadPredictions(auth.token);
  }, [auth.token, loadPredictions]);

  const handleSocketBall = useCallback(
    (msg) => {
      const incomingBall = msg.ball;
      if (!incomingBall) return;

      setBalls((prev) => {
        if (prev.some((b) => b.seq === incomingBall.seq)) {
          return prev;
        }
        // Keep newest at top, sorted descending by seq, capped to recent 150 balls
        const next = [incomingBall, ...prev];
        next.sort((a, b) => b.seq - a.seq);
        return next.slice(0, 150);
      });

      if (msg.scoreboard) {
        setMatch((prev) => {
          const cycleChanged = prev && prev.currentCycle !== msg.scoreboard.currentCycle;
          if (cycleChanged) {
            loadLeaderboard();
            if (auth.token) {
              loadPredictions(auth.token);
            }
          }
          return msg.scoreboard;
        });
      }
    },
    [auth.token, loadLeaderboard, loadPredictions]
  );

  const handleSocketLeaderboard = useCallback(
    (msg) => {
      if (Array.isArray(msg.leaderboard)) {
        setLeaderboard(msg.leaderboard);
      }
      if (auth.token) {
        loadPredictions(auth.token);
      }
    },
    [auth.token, loadPredictions]
  );

  const handleReconnectSync = useCallback(() => {
    loadMatch();
    loadLeaderboard();
    if (auth.token) {
      loadPredictions(auth.token);
    }
  }, [auth.token, loadLeaderboard, loadMatch, loadPredictions]);

  const { connectionStatus } = useMatchSocket(MATCH_ID, {
    onBall: handleSocketBall,
    onLeaderboard: handleSocketLeaderboard,
    onReconnectSync: handleReconnectSync,
  });

  function handleAuthenticated(token, user) {
    saveStoredAuth(token, user);
    setAuth({ token, user });
  }

  function handleLogout() {
    clearStoredAuth();
    setAuth({ token: null, user: null });
    setPredictions([]);
  }

  async function handleSubmitPrediction({ innings, over, bucket }) {
    const res = await submitPrediction(MATCH_ID, { innings, over, bucket }, auth.token);
    if (res.prediction) {
      setPredictions((prev) => [...prev, res.prediction]);
      loadLeaderboard();
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-sm font-black text-slate-950">
              KB
            </span>
            <div>
              <span className="text-base font-extrabold tracking-tight text-white">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
            </div>
          </div>

          {auth.user ? (
            <div className="flex items-center gap-2.5">
              <div className="text-right">
                <div className="text-xs font-semibold text-white">{auth.user.name}</div>
                <div className="text-[10px] font-medium text-emerald-400 uppercase">
                  {auth.user.role}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-slate-600 hover:text-white"
              >
                Logout
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Sign In / Sign Up
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4 pb-10">
        {matchLoading ? (
          <div className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-slate-900" />
        ) : matchError ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
            <p className="text-sm font-semibold text-rose-300">{matchError}</p>
            <button
              type="button"
              onClick={loadMatch}
              className="mt-3 rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <ScoreboardCard match={match} connectionStatus={connectionStatus} />
        )}

        {/* Mobile Segmented Tabs */}
        <div className="grid grid-cols-3 rounded-2xl border border-slate-800 bg-slate-900 p-1 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('feed')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mobileTab === 'feed'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Ball Feed
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('predict')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mobileTab === 'predict'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Predict
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('leaderboard')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mobileTab === 'leaderboard'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Leaderboard
          </button>
        </div>

        {/* Mobile Active Panel */}
        <div className="lg:hidden">
          {mobileTab === 'feed' && <BallFeed balls={balls} loading={matchLoading} />}
          {mobileTab === 'predict' && (
            <PredictionsPanel
              match={match}
              balls={balls}
              user={auth.user}
              predictions={predictions}
              loading={predictionsLoading}
              onSubmitPrediction={handleSubmitPrediction}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
          )}
          {mobileTab === 'leaderboard' && (
            <LeaderboardTab
              leaderboard={leaderboard}
              loading={leaderboardLoading}
              error={leaderboardError}
              currentUserId={auth.user?.id}
              onRetry={loadLeaderboard}
            />
          )}
        </div>

        {/* Desktop 2-Column View */}
        <div className="hidden gap-5 lg:grid lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="mb-3 text-xs font-bold tracking-wider text-slate-400 uppercase">
              Ball-by-Ball Commentary
            </h2>
            <BallFeed balls={balls} loading={matchLoading} />
          </div>

          <div className="lg:col-span-5">
            <div className="mb-3 grid grid-cols-2 rounded-2xl border border-slate-800 bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setDesktopSideTab('predict')}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  desktopSideTab === 'predict'
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Predict Over
              </button>
              <button
                type="button"
                onClick={() => setDesktopSideTab('leaderboard')}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  desktopSideTab === 'leaderboard'
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Leaderboard
              </button>
            </div>

            {desktopSideTab === 'predict' ? (
              <PredictionsPanel
                match={match}
                balls={balls}
                user={auth.user}
                predictions={predictions}
                loading={predictionsLoading}
                onSubmitPrediction={handleSubmitPrediction}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            ) : (
              <LeaderboardTab
                leaderboard={leaderboard}
                loading={leaderboardLoading}
                error={leaderboardError}
                currentUserId={auth.user?.id}
                onRetry={loadLeaderboard}
              />
            )}
          </div>
        </div>
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
