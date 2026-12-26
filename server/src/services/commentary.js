const { generateWithGemini } = require('./gemini');

function buildFallbackCommentary(ballDTO, matchSnapshot) {
  const sb = matchSnapshot?.scoreboard;
  const scoreCtx = sb ? `${sb.battingTeamShort || sb.battingTeam} ${sb.runs}/${sb.wickets} (${sb.overs} ov)` : '';
  const delivery = ballDTO.isLegal && ballDTO.ballInOver != null
    ? `${ballDTO.over}.${ballDTO.ballInOver}`
    : `${ballDTO.over}.${ballDTO.extras === 'wide' ? 'WD' : 'NB'}`;

  if (ballDTO.isWicket) {
    const wicketLabel = ballDTO.wicketType ? ballDTO.wicketType.replace('-', ' ') : 'out';
    return `${delivery} WICKET! ${ballDTO.bowler} strikes — ${ballDTO.batsman} is ${wicketLabel}! ${scoreCtx}.`.trim();
  }

  if (ballDTO.extras === 'wide') {
    return `${delivery} Wide down the leg side by ${ballDTO.bowler}, ${ballDTO.runs} extra run added. ${scoreCtx}.`.trim();
  }

  if (ballDTO.extras === 'no-ball') {
    if (ballDTO.batterRuns >= 4) {
      return `${delivery} No-ball from ${ballDTO.bowler} and ${ballDTO.batsman} punishes it for ${ballDTO.batterRuns}! ${scoreCtx}.`.trim();
    }
    return `${delivery} Overstepped! No-ball by ${ballDTO.bowler}, ${ballDTO.runs} run${ballDTO.runs === 1 ? '' : 's'} to the total. ${scoreCtx}.`.trim();
  }

  if (ballDTO.batterRuns === 6) {
    return `${delivery} SIX! ${ballDTO.batsman} launches ${ballDTO.bowler} cleanly over the ropes! ${scoreCtx}.`.trim();
  }

  if (ballDTO.batterRuns === 4) {
    return `${delivery} FOUR! ${ballDTO.batsman} creams ${ballDTO.bowler} to the boundary. ${scoreCtx}.`.trim();
  }

  if (ballDTO.runs === 0) {
    return `${delivery} Dot ball — ${ballDTO.bowler} keeps it tight to ${ballDTO.batsman}. ${scoreCtx}.`.trim();
  }

  return `${delivery} ${ballDTO.batsman} works ${ballDTO.bowler} for ${ballDTO.runs} run${ballDTO.runs === 1 ? '' : 's'}. ${scoreCtx}.`.trim();
}

async function generateBallCommentary(ballDTO, matchSnapshot) {
  const sb = matchSnapshot?.scoreboard;
  const structuredFacts = {
    innings: ballDTO.innings,
    over: ballDTO.over,
    ballInOver: ballDTO.ballInOver,
    batsman: ballDTO.batsman,
    nonStriker: ballDTO.nonStriker,
    bowler: ballDTO.bowler,
    runs: ballDTO.runs,
    batterRuns: ballDTO.batterRuns,
    extraRuns: ballDTO.extraRuns,
    extras: ballDTO.extras,
    isLegal: ballDTO.isLegal,
    isWicket: ballDTO.isWicket,
    wicketType: ballDTO.wicketType,
    scoreContext: sb
      ? {
          battingTeam: sb.battingTeam,
          runs: sb.runs,
          wickets: sb.wickets,
          overs: sb.overs,
          target: sb.target,
        }
      : null,
  };

  const aiResult = await generateWithGemini({
    systemInstruction:
      'You are a crisp live cricket commentator. Write ONE concise commentary sentence (max 22 words) using ONLY the structured ball JSON provided. Never invent shots, fielding positions, crowd reactions, or numbers not implied by the JSON.',
    prompt: `Ball data:\n${JSON.stringify(structuredFacts)}`,
    temperature: 0.4,
    maxOutputTokens: 60,
    timeoutMs: 5000,
  });

  if (aiResult.ok) {
    const cleaned = aiResult.text.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 8 && cleaned.length <= 220) {
      return cleaned;
    }
  }

  return buildFallbackCommentary(ballDTO, matchSnapshot);
}

module.exports = {
  generateBallCommentary,
  buildFallbackCommentary,
};
