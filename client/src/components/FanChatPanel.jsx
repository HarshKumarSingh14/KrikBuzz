import { useEffect, useRef, useState } from 'react';

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function FanChatPanel({
  messages,
  loading,
  error,
  user,
  onSendMessage,
  onRequireAuth,
  onRetry,
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [moderationError, setModerationError] = useState('');
  const [rateLimitSeconds, setRateLimitSeconds] = useState(0);
  const [generalError, setGeneralError] = useState('');
  const listEndRef = useRef(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  useEffect(() => {
    if (rateLimitSeconds <= 0) return undefined;
    const timer = window.setInterval(() => {
      setRateLimitSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rateLimitSeconds]);

  async function handleSubmit(e) {
    e.preventDefault();
    setModerationError('');
    setGeneralError('');

    if (!user) {
      onRequireAuth();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed || sending || rateLimitSeconds > 0) return;

    setSending(true);
    try {
      await onSendMessage(trimmed);
      setText('');
    } catch (err) {
      if (err.status === 422) {
        setModerationError(err.message || 'Message blocked by AI moderation.');
      } else if (err.status === 429) {
        const retryAfter = Number(err.data?.retryAfterSeconds) || 10;
        setRateLimitSeconds(retryAfter);
      } else {
        setGeneralError(err.message || 'Could not send message.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Live Fan Chat"
      className="flex h-[28rem] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div>
          <h2 className="text-xs font-bold tracking-wider text-slate-300 uppercase">
            Live Fan Chat
          </h2>
          <p className="text-[11px] text-slate-500">AI-moderated • Max 5 messages / 10s</p>
        </div>
        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300 tabular-nums">
          {messages.length} msgs
        </span>
      </div>

      {/* Messages List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5" aria-live="polite">
        {loading && messages.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded-xl bg-slate-800/70" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center">
            <p className="text-xs font-medium text-rose-300">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 rounded-lg bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
            >
              Retry
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="text-sm font-medium text-slate-300">No chat messages yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Start the stadium banter — keep it respectful!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = user && msg.userId === user.id;
            return (
              <div
                key={msg.id}
                className={`rounded-xl border px-3 py-2 text-xs ${
                  isMe
                    ? 'border-emerald-500/30 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-950/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-white">{msg.userName}</span>
                    {msg.userRole === 'admin' && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 uppercase">
                        Admin
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 tabular-nums">
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
                <p className="mt-1 break-words text-slate-200">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Feedback Banners */}
      {moderationError && (
        <div
          role="alert"
          className="mx-3 mb-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
        >
          <strong className="font-bold">Moderation Alert:</strong> {moderationError}
        </div>
      )}

      {rateLimitSeconds > 0 && (
        <div
          role="status"
          className="mx-3 mb-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200 tabular-nums"
        >
          Slow down! Rate limit (5 msgs / 10s) active — try again in {rateLimitSeconds}s.
        </div>
      )}

      {generalError && (
        <div
          role="alert"
          className="mx-3 mb-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
        >
          {generalError}
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-slate-800 bg-slate-950/80 p-3">
        {user ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <label htmlFor="fan-chat-input" className="sr-only">
              Chat message
            </label>
            <input
              id="fan-chat-input"
              type="text"
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Cheering for a six? Say something..."
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !text.trim() || rateLimitSeconds > 0}
              className="shrink-0 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? 'Sending…' : rateLimitSeconds > 0 ? `${rateLimitSeconds}s` : 'Send'}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={onRequireAuth}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-emerald-300 transition hover:border-emerald-500/50 hover:bg-slate-800"
          >
            Sign in or Sign up to join Fan Chat
          </button>
        )}
      </div>
    </section>
  );
}
