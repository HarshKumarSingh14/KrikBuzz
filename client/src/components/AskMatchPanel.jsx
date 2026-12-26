import { useState } from 'react';
import { askMatch } from '../lib/api';

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who is the top wicket-taker?',
  'What is the current partnership?',
  'How many boundaries and extras?',
];

export default function AskMatchPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);

  async function submitQuestion(rawQuestion) {
    const trimmed = rawQuestion.trim();
    if (!trimmed || asking) return;

    setError('');
    setAsking(true);
    try {
      const res = await askMatch(matchId, trimmed);
      setHistory((prev) => [
        { id: `${Date.now()}_${Math.random()}`, question: trimmed, answer: res.answer },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      setError(err.message || 'Could not fetch answer from Ask the Match');
    } finally {
      setAsking(false);
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    submitQuestion(question);
  }

  return (
    <section
      aria-label="Ask the Match AI Q&A"
      className="space-y-3.5 rounded-2xl border border-slate-800 bg-slate-900/80 p-4"
    >
      <div>
        <h2 className="text-xs font-bold tracking-wider text-slate-300 uppercase">
          Ask the Match
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Grounded strictly in live recorded match stats — zero hallucinations.
        </p>
      </div>

      {/* Suggested Question Chips */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested match questions">
        {SUGGESTED_QUESTIONS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={asking}
            onClick={() => submitQuestion(chip)}
            className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-match-input"
          type="text"
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, top scorer, extras..."
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={asking || !question.trim()}
          className="shrink-0 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {asking ? 'Asking…' : 'Ask'}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          {error}
        </div>
      )}

      {asking && (
        <div
          aria-live="polite"
          className="animate-pulse rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400"
        >
          Computing live match facts…
        </div>
      )}

      {/* Answers Feed */}
      {history.length === 0 && !asking ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-5 text-center">
          <p className="text-xs font-medium text-slate-300">Ask anything about the live match</p>
          <p className="mt-1 text-[11px] text-slate-500">
            Tap a suggested chip or type your own question above.
          </p>
        </div>
      ) : (
        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-0.5" aria-live="polite">
          {history.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs"
            >
              <div className="font-semibold text-emerald-300">Q: {item.question}</div>
              <p className="mt-1.5 leading-relaxed text-slate-200">{item.answer}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
