const { generateWithGemini } = require('./gemini');
const { computeMatchFacts } = require('./matchFacts');

const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|forecast|temperature|humidity|wind|cloud|sunny)\b/i,
  /\b(age|born|birthday|birthplace|height|weight|wife|husband|married|salary|net worth|bio)\b/i,
  /\b(who will win|going to win|predict|prediction|winner|chance of winning|win probability|future)\b/i,
  /\b(stadium|venue|city|ground|pitch report|crowd|attendance|capacity|umpire|referee|toss|coach|captain)\b/i,
  /\b(career|odi|test match|ipl|world cup|ranking|icc|jersey number|biography)\b/i,
];

const REFUSAL_MESSAGE =
  'I cannot answer that because that information is not available in the stored live match data. Ask about current score, overs, run rate, top scorer, wickets, partnership, extras, boundaries, or recent overs.';

function isOutOfScopeQuestion(question) {
  return OUT_OF_SCOPE_PATTERNS.some((pattern) => pattern.test(question));
}

function collectAllowedNumbers(facts) {
  const raw = JSON.stringify(facts);
  const matches = raw.match(/\d+(?:\.\d+)?/g) || [];
  const allowedStrings = new Set(['0', '1', '2']);
  const allowedNums = new Set([0, 1, 2]);
  for (const num of matches) {
    allowedStrings.add(num);
    allowedNums.add(Number(num));
    if (num.includes('.')) {
      const intPart = num.split('.')[0];
      allowedStrings.add(intPart);
      allowedNums.add(Number(intPart));
    }
  }
  return { allowedStrings, allowedNums };
}

function passesNumericGuardrail(answer, facts) {
  const { allowedStrings, allowedNums } = collectAllowedNumbers(facts);
  const found = answer.match(/\d+(?:\.\d+)?/g) || [];
  for (const n of found) {
    if (!allowedStrings.has(n) && !allowedNums.has(Number(n))) {
      return false;
    }
  }
  return true;
}

function buildDeterministicAnswer(facts, question) {
  const q = question.toLowerCase();
  const cs = facts.currentScore;

  if (facts.totalBallsRecorded === 0) {
    return `${facts.title} has not recorded any deliveries yet (${cs.battingTeam} 0/0 in 0.0 overs).`;
  }

  // Top scorer
  if (/(top scorer|highest scorer|most runs|leading run|highest runs)/.test(q)) {
    if (!facts.topScorer) {
      return 'No batting runs have been recorded yet in this match.';
    }
    const ts = facts.topScorer;
    return `${ts.name} (${ts.team}, Innings ${ts.innings}) is the top scorer with ${ts.runs} run${
      ts.runs === 1 ? '' : 's'
    } off ${ts.balls} ball${ts.balls === 1 ? '' : 's'} (${ts.fours} fours, ${ts.sixes} sixes).`;
  }

  // Top wicket-taker
  if (/(top wicket|most wickets|leading wicket|best bowler|wicket[- ]taker|wickets taken)/.test(q)) {
    if (!facts.topWicketTaker) {
      return `No bowler wickets have fallen yet (${cs.battingTeam} is ${cs.runs}/${cs.wickets} in ${cs.overs} overs).`;
    }
    const tw = facts.topWicketTaker;
    return `${tw.name} (Innings ${tw.innings}) is the top wicket-taker with ${tw.wickets} wicket${
      tw.wickets === 1 ? '' : 's'
    } for ${tw.runsConceded} runs in ${tw.overs} overs.`;
  }

  // Run rate / target
  if (/(run rate|crr|rrr|required rate|target)/.test(q)) {
    const crr = Number(cs.currentRunRate || 0).toFixed(2);
    if (cs.target != null) {
      const rrr = cs.requiredRunRate != null ? Number(cs.requiredRunRate).toFixed(2) : 'N/A';
      return `${cs.battingTeam}'s current run rate is ${crr} (${cs.runs}/${cs.wickets} in ${cs.overs} overs), chasing target ${cs.target} (required run rate: ${rrr}).`;
    }
    return `${cs.battingTeam}'s current run rate is ${crr} (${cs.runs}/${cs.wickets} in ${cs.overs} overs).`;
  }

  // Partnership
  if (/(partnership|stand|crease|batting now|batters)/.test(q)) {
    const p = facts.activePartnership;
    return `The current partnership between ${cs.striker} and ${cs.nonStriker} is ${p.runs} run${
      p.runs === 1 ? '' : 's'
    } off ${p.balls} legal ball${p.balls === 1 ? '' : 's'}.`;
  }

  // Extras
  if (/(extra|wide|no[- ]ball)/.test(q)) {
    const ex = facts.extras;
    return `There have been ${ex.total} extras in this match (${ex.wides} wide${
      ex.wides === 1 ? '' : 's'
    }, ${ex.noBalls} no-ball${ex.noBalls === 1 ? '' : 's'}).`;
  }

  // Boundaries
  if (/(boundar|four|six)/.test(q)) {
    const b = facts.boundaries;
    return `There have been ${b.total} boundaries in total: ${b.fours} four${
      b.fours === 1 ? '' : 's'
    } and ${b.sixes} six${b.sixes === 1 ? '' : 'es'}.`;
  }

  // Recent overs
  if (/(recent over|last over|overs summary|last few overs)/.test(q)) {
    if (!facts.recentOvers.length) {
      return 'No overs have been bowled yet in the current innings.';
    }
    const summary = facts.recentOvers
      .map((o) => `Over ${o.overNumber}: ${o.runs} run${o.runs === 1 ? '' : 's'}, ${o.wickets} wkt`)
      .join('; ');
    return `Recent overs in Innings ${facts.currentInnings}: ${summary}.`;
  }

  // Specific player lookup
  const matchedBatter = facts.batters.find((b) => q.includes(b.name.toLowerCase()));
  const matchedBowler = facts.bowlers.find((bw) => q.includes(bw.name.toLowerCase()));
  if (matchedBatter || matchedBowler) {
    const parts = [];
    if (matchedBatter) {
      parts.push(
        `${matchedBatter.name} scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours}x4, ${matchedBatter.sixes}x6, SR ${matchedBatter.strikeRate})`
      );
    }
    if (matchedBowler) {
      parts.push(
        `${matchedBowler.name} bowled ${matchedBowler.overs} overs, conceding ${matchedBowler.runsConceded} runs with ${matchedBowler.wickets} wicket${
          matchedBowler.wickets === 1 ? '' : 's'
        }`
      );
    }
    return `${parts.join('; ')}.`;
  }

  // General score / match summary
  if (/(score|overs|wicket|status|summary|how many|who is winning|match|batting|bowling)/.test(q)) {
    const crr = Number(cs.currentRunRate || 0).toFixed(2);
    const base = `${cs.battingTeam} is ${cs.runs}/${cs.wickets} in ${cs.overs} overs (CRR ${crr}) in Innings ${facts.currentInnings}.`;
    if (facts.result) {
      return `${base} Result: ${facts.result}.`;
    }
    return `${base} At the crease: ${cs.striker} and ${cs.nonStriker}; bowling: ${cs.bowler}.`;
  }

  return REFUSAL_MESSAGE;
}

async function answerMatchQuestion(match, question) {
  const trimmed = question.trim();
  const facts = await computeMatchFacts(match);

  if (isOutOfScopeQuestion(trimmed)) {
    return {
      answer: REFUSAL_MESSAGE,
      facts,
      source: 'guardrail',
    };
  }

  const aiResult = await generateWithGemini({
    systemInstruction: [
      'You are "Ask the Match", a strictly grounded cricket stats assistant.',
      'Answer the user question in 1-3 crisp sentences using ONLY the verified JSON match facts provided.',
      'STRICT RULES:',
      '1. NEVER invent numbers, player names, venues, weather, ages, or future outcomes.',
      '2. If the question cannot be answered directly from the JSON facts, explicitly refuse by saying that information is not available in the stored match data.',
      '3. Cite exact numbers from the JSON.',
    ].join('\n'),
    prompt: `Verified Match Facts JSON:\n${JSON.stringify(facts)}\n\nQuestion: ${trimmed}`,
    temperature: 0,
    maxOutputTokens: 160,
    timeoutMs: 5000,
  });

  if (aiResult.ok) {
    const candidate = aiResult.text.replace(/\s+/g, ' ').trim();
    if (candidate && passesNumericGuardrail(candidate, facts)) {
      return {
        answer: candidate,
        facts,
        source: 'gemini',
      };
    }
  }

  return {
    answer: buildDeterministicAnswer(facts, trimmed),
    facts,
    source: 'deterministic',
  };
}

module.exports = {
  answerMatchQuestion,
  buildDeterministicAnswer,
  passesNumericGuardrail,
};
