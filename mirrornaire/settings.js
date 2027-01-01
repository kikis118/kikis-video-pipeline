// Checks everything the editor sends before it can reach the show.
const IMAGE = /^[\w][\w .()-]*\.(png|jpe?g|webp)$/i;
const VIDEO = /^[\w][\w .()-]*\.(webm|mp4)$/i;
const MAX_QUESTIONS = 10; // what fits on screen
// The last three are from older lists and backups: every page turns them into the new pegs (Tied.upgrade).
const PIECES = ['tape', 'browL', 'browR', 'cheek', 'legL', 'legR', 'armL', 'armR', 'rope', 'earL', 'earR', 'nose'];

function clean(input) {
  const text = (v, max, name, needed) => {
    const s = String(v ?? '').replace(/\s+/g, ' ').trim();
    if (needed && !s) throw new Error(`${name} is empty`);
    if (s.length > max) throw new Error(`${name} is too long (${max} characters at most)`);
    return s;
  };
  const number = (v, min, max, name) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} must be a whole number from ${min} to ${max}`);
    return n;
  };
  if (!Array.isArray(input?.questions) || !Array.isArray(input?.ladder)) throw new Error('Something is missing. Reload the page.');
  const count = input.questions.length;
  if (count < 1 || count > MAX_QUESTIONS) throw new Error(`Use 1 to ${MAX_QUESTIONS} questions`);
  if (input.ladder.length !== count) throw new Error('Every question needs a prize step');
  const questions = input.questions.map((q, i) => {
    const n = `Question ${i + 1}`;
    if (!Array.isArray(q.options) || q.options.length !== 4) throw new Error(`${n} needs four answers`);
    const options = q.options.map((o, k) => text(o, 60, `${n}, answer ${'ABCD'[k]}`, true));
    if (new Set(options.map((o) => o.toLowerCase())).size < 4) throw new Error(`${n} has the same answer twice`);
    if (![0, 1, 2, 3].includes(q.answer)) throw new Error(`${n} has no right answer picked`);
    const image = text(q.image, 100, `${n} image`);
    if (image && !IMAGE.test(image)) throw new Error(`${n}: that image file cannot be used`);
    const out = { q: text(q.q, 180, n, true), options, answer: q.answer };
    const note = text(q.note, 300, `${n} note`);
    if (note) out.note = note;
    if (image) out.image = image;
    return out;
  });
  const ladder = input.ladder.map((l, i) => {
    const out = { label: text(l.label, 20, `Prize ${i + 1}`, true) };
    const unlock = text(l.unlock, 28, `Prize ${i + 1} extra`);
    if (unlock) out.unlock = unlock;
    if (l.sub !== undefined) out.sub = text(l.sub, 60, `Prize ${i + 1} small text`);
    const piece = String(l.piece ?? ''); // what comes off him, see public/tied.js
    if (piece && !PIECES.includes(piece)) throw new Error(`Prize ${i + 1}: unknown piece`);
    if (piece && input.ladder.findIndex((o) => o.piece === piece) < i) throw new Error(`Prize ${i + 1} takes off the same thing as an earlier one`);
    if (piece) out.piece = piece;
    return out;
  });
  const introVideo = text(input.introVideo, 100, 'Intro video');
  if (introVideo && !VIDEO.test(introVideo)) throw new Error('That intro video file cannot be used');
  const twitchChannel = text(input.twitchChannel, 60, 'Twitch channel').replace(/^(https?:\/\/)?(www\.)?twitch\.tv\//i, '').replace(/^[#@]/, '').toLowerCase();
  if (twitchChannel && !/^[a-z0-9_]{2,25}$/.test(twitchChannel)) throw new Error('That is not a Twitch channel name');
  return {
    questions,
    config: {
      kicker: text(input.kicker, 40, 'Line above the title'), title: text(input.title, 18, 'Title', true),
      ladder, safePoints: input.ladder.flatMap((l, i) => (l.safe ? [i + 1] : [])),
      voteSeconds: number(input.voteSeconds, 10, 180, 'Chat vote'), graceSeconds: number(input.graceSeconds, 0, 30, 'Extra time for stream delay'),
      callSeconds: number(input.callSeconds, 10, 300, 'Phone a friend'), hurrySeconds: number(input.hurrySeconds, 5, 120, 'Hurry up'), twitchChannel, introVideo,
    },
  };
}
// While the show runs: returns why a change is not allowed, or null.
function checkLive(now, next, locks) {
  const differs = (a, b) => JSON.stringify(a ?? '') !== JSON.stringify(b ?? '');
  if (now.questions.length !== next.questions.length) return 'Questions cannot be added or removed while the show is running';
  for (let i = 0; i < now.questions.length; i++) {
    const a = now.questions[i]; const b = next.questions[i]; const n = `Question ${i + 1}`;
    if (i < locks.questions && ['q', 'options', 'answer', 'image', 'note'].some((k) => differs(a[k], b[k]))) return `${n} has been played, so it cannot be changed`;
    if (i === locks.onAir && differs(a.image, b.image)) return `${n} is on screen, so its picture cannot be changed`;
    if (i === locks.onAir && locks.answer && a.answer !== b.answer) return `50/50 was used on question ${i + 1}, so its right answer cannot be changed`;
    const safe = (c) => c.config.safePoints.includes(i + 1);
    if (i < locks.steps && (differs(now.config.ladder[i], next.config.ladder[i]) || safe(now) !== safe(next))) return `Prize ${i + 1} has been won, so it cannot be changed`;
  }
  if (locks.intro && differs(now.config.introVideo, next.config.introVideo)) return 'The intro is playing, so its video cannot be changed';
  if (locks.vote && differs(now.config.twitchChannel, next.config.twitchChannel)) return 'Chat is voting, so the channel cannot be changed';
  return null;
}
export { clean, checkLive, IMAGE, VIDEO };
