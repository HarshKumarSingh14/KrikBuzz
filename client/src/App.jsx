import { useCallback, useEffect, useState } from 'react';
import AskMatchPanel from './components/AskMatchPanel';
import AuthModal from './components/AuthModal';
import BallFeed from './components/BallFeed';
import FanChatPanel from './components/FanChatPanel';
import LeaderboardTab from './components/LeaderboardTab';
import PredictionsPanel from './components/PredictionsPanel';
import ScoreboardCard from './components/ScoreboardCard';
import { useMatchSocket } from './hooks/useMatchSocket';
import {
  clearStoredAuth,
  fetchChatMessages,
  fetchLeaderboard,
  fetchMatches,
  fetchMyPredictions,
  getStoredAuth,
  saveStoredAuth,
  sendChatMessage,
  submitPrediction,
} from './lib/api';

const MATCH_ID = 'demo';

const SIDE_TABS = [
  { id: 'predict', label: 'Predict' },
  { id: 'leaderboard', label: 'Leaders' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
];

const MOBILE_TABS = [{ id: 'feed', label: 'Feed' }, ...SIDE_TABS];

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

  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatError, setChatError] = useState('');

  const [mobileTab, setMobileTab] = useState('feed');
  const [desktopSideTab, setDesktopSideTab] = useState('predict');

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

  const loadChat = useCallback(async () => {
    try {
      setChatError('');
      const data = await fetchChatMessages(MATCH_ID);
      setChatMessages(data.messages || []);
    } catch (err) {
      setChatError(err.message || 'Failed to load fan chat');
    } finally {
      setChatLoading(false);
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
    loadChat();
  }, [loadChat, loadLeaderboard, loadMatch]);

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

  const handleSocketCommentary = useCallback((msg) => {
    if (!Number.isInteger(msg.seq) || !msg.commentary) return;
    setBalls((prev) =>
      prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
    );
  }, []);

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

  const handleSocketChat = useCallback((msg) => {
    const incoming = msg.message;
    if (!incoming || !incoming.id) return;
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === incoming.id)) return prev;
      return [...prev.slice(-99), incoming];
    });
  }, []);

  const handleReconnectSync = useCallback(() => {
    loadMatch();
    loadLeaderboard();
    loadChat();
    if (auth.token) {
      loadPredictions(auth.token);
    }
  }, [auth.token, loadChat, loadLeaderboard, loadMatch, loadPredictions]);

  const { connectionStatus } = useMatchSocket(MATCH_ID, {
    onBall: handleSocketBall,
    onCommentary: handleSocketCommentary,
    onLeaderboard: handleSocketLeaderboard,
    onChat: handleSocketChat,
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

  async function handleSendChatMessage(text) {
    const res = await sendChatMessage(MATCH_ID, text, auth.token);
    if (res.message) {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev.slice(-99), res.message];
      });
    }
  }

  function renderSidePanel(activeTab) {
    if (activeTab === 'predict') {
      return (
        <PredictionsPanel
          match={match}
          balls={balls}
          user={auth.user}
          predictions={predictions}
          loading={predictionsLoading}
          onSubmitPrediction={handleSubmitPrediction}
          onRequireAuth={() => setAuthModalOpen(true)}
        />
      );
    }
    if (activeTab === 'leaderboard') {
      return (
        <LeaderboardTab
          leaderboard={leaderboard}
          loading={leaderboardLoading}
          error={leaderboardError}
          currentUserId={auth.user?.id}
          onRetry={loadLeaderboard}
        />
      );
    }
    if (activeTab === 'chat') {
      return (
        <FanChatPanel
          messages={chatMessages}
          loading={chatLoading}
          error={chatError}
          user={auth.user}
          onSendMessage={handleSendChatMessage}
          onRequireAuth={() => setAuthModalOpen(true)}
          onRetry={loadChat}
        />
      );
    }
    return <AskMatchPanel matchId={MATCH_ID} />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-sm font-black text-slate-950"
            >
              KB
            </span>
            <span className="text-base font-extrabold tracking-tight text-white">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </span>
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
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-4 pb-10">
        {matchLoading ? (
          <div className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-slate-900" />
        ) : matchError ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center"
          >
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
        <nav aria-label="Match sections" className="lg:hidden">
          <div
            role="tablist"
            className="grid grid-cols-5 gap-1 rounded-2xl border border-slate-800 bg-slate-900 p-1"
          >
            {MOBILE_TABS.map((tab) => {
              const selected = mobileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setMobileTab(tab.id)}
                  className={`rounded-xl py-2 text-[11px] font-bold transition ${
                    selected
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Mobile Active Panel */}
        <div className="lg:hidden" role="tabpanel">
          {mobileTab === 'feed' ? (
            <BallFeed balls={balls} loading={matchLoading} />
          ) : (
            renderSidePanel(mobileTab)
          )}
        </div>

        {/* Desktop 2-Column View */}
        <div className="hidden gap-5 lg:grid lg:grid-cols-12">
          <section className="lg:col-span-7" aria-label="Ball-by-ball commentary feed">
            <h2 className="mb-3 text-xs font-bold tracking-wider text-slate-400 uppercase">
              Live Ball-by-Ball &amp; AI Commentary
            </h2>
            <BallFeed balls={balls} loading={matchLoading} />
          </section>

          <aside className="lg:col-span-5" aria-label="Predictions, Leaderboard, Chat, and Ask AI">
            <div
              role="tablist"
              aria-label="Interactive match tools"
              className="mb-3 grid grid-cols-4 gap-1 rounded-2xl border border-slate-800 bg-slate-900 p-1"
            >
              {SIDE_TABS.map((tab) => {
                const selected = desktopSideTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setDesktopSideTab(tab.id)}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      selected
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div role="tabpanel">{renderSidePanel(desktopSideTab)}</div>
          </aside>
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
