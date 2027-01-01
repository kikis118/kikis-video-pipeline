// All show rules live here. No network, no files: easy to test.
const LETTERS = ['A', 'B', 'C', 'D'];

const fresh = () => ({
  phase: 'idle', // idle > intro > camera > rules (the board, nothing lit) > life (one lifeline at a time) > talk > ladder > (picture) > question > options > locked > revealed > ladder > talk (full camera again) > (picture) > question > ... > ended
  q: 0, selected: null, removed: [], used: { mirror: false, exalted: false, divine: false },
  vote: null, call: null, outcome: null, hidden: false, hurry: null, tags: [0, 0], quiet: false,
});
// Explained one by one before question 1, in this order.
const LIFELINES = [['mirror', '50/50'], ['exalted', 'Ask chat'], ['divine', 'Phone a friend']];
// Name tags on the cameras-only step. A tag leaves by itself.
const NAMES = [{ name: 'Kikis', role: 'The host' }, { name: 'GhazzyTV', role: 'Participant' }];
const TAG_SECONDS = 8;
// These never need an undo step.
const COSMETIC = ['hide', 'quiet', 'hurry', 'tag'];

// Whole percentages that always add up to 100.
function percentages(counts) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const raw = counts.map((c) => (c * 100) / total);
  const out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  for (const [, i] of order) if (left-- > 0) out[i]++;
  return out;
}

function parseVote(text) {
  // Some chat extensions add invisible characters to repeated messages.
  const m = /^!?([abcd])[.!)]?$/i.exec(String(text).replace(/[\u{E0000}-\u{E007F}\u200B-\u200D\uFEFF]/gu, '').trim());
  return m ? LETTERS.indexOf(m[1].toUpperCase()) : null;
}

class Game {
  constructor(questions, config, { saved, now = Date.now, random = Math.random } = {}) {
    this.questions = questions; this.config = config; this.now = now; this.random = random;
    this.state = saved?.state ?? fresh();
    this.rev = saved?.rev ?? 0;
    this.history = [];
    if (this.state.q >= questions.length) this.state = fresh();
  }
  get question() { return this.questions[this.state.q]; }
  get correctCount() { return this.state.q + (this.state.phase === 'revealed' && this.state.selected === this.question.answer ? 1 : 0); }
  safeRung(n) { return Math.max(0, ...this.config.safePoints.filter((s) => s <= n)); }

  nextLabel() {
    const s = this.state;
    switch (s.phase) {
      case 'idle': return 'Start show';
      case 'intro': return 'Show the cameras';
      case 'camera': return 'Show the board, explain the rules';
      case 'rules': return `Explain lifeline 1: ${LIFELINES[0][1]}`;
      case 'life': { const k = (s.life ?? 0) + 1; return LIFELINES[k] ? `Explain lifeline ${k + 1}: ${LIFELINES[k][1]}` : 'Show the full camera'; }
      case 'ladder': if (s.q) return 'Show the full camera'; // question 1 comes straight after its board
      case 'talk': if (s.phase === 'talk' && !s.q) return 'Start the game: board for question 1'; return this.question.image ? 'Show the picture' : `Show question ${s.q + 1}`;
      case 'picture': return 'Shrink it, show the question';
      case 'question': return 'Show the answers';
      case 'options': return s.selected === null ? null : `Lock in ${LETTERS[s.selected]}`;
      case 'locked': return 'Reveal the answer';
      case 'revealed': return s.selected === this.question.answer && s.q + 1 < this.questions.length ? 'Next question' : 'Show the result';
      case 'ended': return 'End show';
    }
  }

  // Hurry up is only a clock on screen: it never locks, ends or undoes anything.
  // A lifeline puts it on hold: its end moves by as much as the lifeline's own time changes.
  timerLeft() { const s = this.state; return Math.max(0, (s.call?.endsAt ?? 0) - this.now(), (s.vote?.closesAt ?? 0) - this.now()); }
  command(type, value, rev) {
    const { hurry } = this.state; const left = this.timerLeft();
    const held = this.calling() ? this.state.call.hold ?? 0 : 0; // how much of it was left when the phone lifeline began
    const error = this.run(type, value, rev);
    if (!error && type !== 'hurry') {
      const s = this.state; const running = hurry && hurry.endsAt > this.now();
      const rest = held || (running ? hurry.endsAt - left - this.now() : 0);
      if (this.calling()) { s.call = { endsAt: 0, hold: rest }; s.hurry = null; }
      else if (s.phase !== 'options') s.hurry = null;
      else s.hurry = rest ? { endsAt: this.now() + rest + this.timerLeft() } : hurry && { endsAt: hurry.endsAt };
    }
    return error;
  }
  // The phone lifeline is used, but nobody has picked up yet: no clock until the producer starts it.
  calling() { const { call } = this.state; return Boolean(call && !call.endsAt); }

  // Returns an error message, or null when it worked.
  run(type, value, rev) {
    // A double tap, or two panels pressing at once, must not skip a step.
    if (!['hide', 'quiet'].includes(type) && rev !== this.rev) return 'Already changed, try again';
    if (type === 'undo') {
      if (!this.history.length) return 'Nothing to undo';
      const { hidden, quiet } = this.state;
      this.state = { ...this.history.pop(), hidden, quiet };
      this.rev++;
      return null;
    }
    const before = structuredClone(this.state);
    const error = this.apply(type, value);
    if (error) { this.state = before; return error; }
    if (!COSMETIC.includes(type)) { this.history.push(before); if (this.history.length > 40) this.history.shift(); }
    this.rev++;
    return null;
  }

  apply(type, value) {
    const s = this.state;
    const inOptions = s.phase === 'options';
    // Any step or lifeline puts an enlarged picture back in its place.
    if (!['picture', 'hide', 'quiet', 'hurry', 'stopTimer'].includes(type)) s.big = false;
    switch (type) {
      case 'next': return this.next();
      case 'select':
        if (!inOptions) return 'Answers are not open';
        if (![0, 1, 2, 3].includes(value) || s.removed.includes(value)) return 'That answer is not available';
        s.selected = s.selected === value ? null : value;
        return null;
      // Mirror of Kalandra: 50/50
      case 'mirror': {
        if (!inOptions || s.used.mirror) return 'Mirror is not available';
        if (this.voteOpen()) return 'Wait for the chat vote to finish';
        const wrong = [0, 1, 2, 3].filter((i) => i !== this.question.answer);
        wrong.splice(Math.floor(this.random() * 3), 1);
        s.used.mirror = true; s.removed = wrong;
        if (wrong.includes(s.selected)) s.selected = null;
        return null;
      }
      // Exalted Orb: ask chat
      case 'exalted': {
        if (!inOptions || s.used.exalted) return 'Exalted Orb is not available';
        s.used.exalted = true; s.call = null;
        const endsAt = this.now() + this.config.voteSeconds * 1000;
        s.vote = { endsAt, closesAt: endsAt + this.config.graceSeconds * 1000, voters: {} };
        return null;
      }
      // Divine Orb: call a friend
      case 'divine':
        if (!inOptions || s.used.divine) return 'Divine Orb is not available';
        if (this.voteOpen()) return 'Wait for the chat vote to finish';
        s.used.divine = true; s.call = { endsAt: 0 };
        return null;
      case 'startCall':
        if (!inOptions || !this.calling()) return 'No call is waiting';
        s.call = { endsAt: this.now() + this.config.callSeconds * 1000 };
        return null;
      case 'stopTimer':
        if (s.call) { s.call = null; return null; }
        if (this.voteOpen()) { s.vote.endsAt = s.vote.closesAt = this.now(); return null; }
        return 'No timer is running';
      case 'hurry':
        if (s.hurry && this.now() < s.hurry.endsAt) { s.hurry = null; return null; }
        if (!inOptions) return 'Show the answers first';
        if (this.calling()) return 'Start the call timer or skip the call first';
        if (this.timerLeft()) return 'Wait for the lifeline to finish';
        s.hurry = { endsAt: this.now() + this.config.hurrySeconds * 1000 };
        return null;
      case 'picture':
        if (!this.question.image || !['question', 'options', 'locked', 'revealed'].includes(s.phase)) return 'No picture to show now';
        s.big = !s.big; return null;
      case 'walk': // he stops before answering and keeps everything won so far
        if (!['ladder', 'talk', 'picture', 'question', 'options'].includes(s.phase) || s.q === 0) return 'Cannot walk away now';
        s.outcome = { kind: 'walked', rung: s.q }; s.phase = 'ended'; s.call = null; s.vote = null;
        return null;
      case 'tag': {
        if (s.phase !== 'camera') return 'Show the cameras first';
        if (!NAMES[value]) return 'No such name';
        const tags = [...(s.tags ?? [0, 0])]; tags[value] = tags[value] > this.now() ? 0 : this.now() + TAG_SECONDS * 1000;
        s.tags = tags; return null;
      }
      case 'hide': s.hidden = Boolean(value); return null;
      case 'quiet': s.quiet = Boolean(value); return null; // music only, the hits stay
      case 'reset': this.state = fresh(); return null;
      default: return 'Unknown command';
    }
  }

  next() {
    const s = this.state;
    switch (s.phase) {
      case 'idle': this.state = { ...fresh(), phase: 'intro', quiet: Boolean(s.quiet) }; return null;
      case 'intro': s.phase = 'camera'; s.tags = [0, 0]; return null;
      case 'camera': s.phase = 'rules'; s.tags = [0, 0]; return null;
      case 'rules': s.phase = 'life'; s.life = 0; return null;
      case 'life': s.life = (s.life ?? 0) + 1; if (!LIFELINES[s.life]) { s.life = 0; s.phase = 'talk'; } return null;
      case 'ladder': if (s.q) { s.phase = 'talk'; s.tags = [0, 0]; return null; } // question 1 comes straight after its board
      case 'talk': if (s.phase === 'talk' && !s.q) { s.phase = 'ladder'; return null; } s.phase = this.question.image ? 'picture' : 'question'; s.tags = [0, 0]; return null;
      case 'picture': s.phase = 'question'; return null;
      case 'question': s.phase = 'options'; return null;
      case 'options':
        if (s.selected === null) return 'Pick his answer first';
        if (this.voteOpen()) return 'Wait for the chat vote to finish';
        if (this.calling()) return 'Start the call timer or skip the call first';
        s.phase = 'locked'; s.call = null; return null;
      case 'locked': s.phase = 'revealed'; return null;
      case 'revealed': {
        const right = s.selected === this.question.answer;
        if (right && s.q + 1 < this.questions.length) {
          Object.assign(s, { phase: 'ladder', q: s.q + 1, selected: null, removed: [], vote: null, call: null });
        } else {
          s.outcome = right ? { kind: 'won', rung: this.questions.length } : { kind: 'lost', rung: this.safeRung(s.q) };
          s.phase = 'ended';
        }
        return null;
      }
      case 'ended': this.state = fresh(); return null;
    }
  }

  voteOpen() { const v = this.state.vote; return Boolean(v && this.now() < v.closesAt); }
  addVote(userId, choice) {
    if (!this.voteOpen() || this.state.phase !== 'options' || this.state.removed.includes(choice)) return false;
    this.state.vote.voters[userId] = choice; // latest vote counts
    return true;
  }
  tally() {
    const v = this.state.vote;
    if (!v) return null;
    const counts = [0, 0, 0, 0];
    for (const c of Object.values(v.voters)) if (!this.state.removed.includes(c)) counts[c]++;
    return { endsAt: v.endsAt, closesAt: v.closesAt, total: counts.reduce((a, b) => a + b, 0), percent: percentages(counts) };
  }

  // What viewers may know. The right answer is only in here after the reveal.
  publicView() {
    const s = this.state;
    const showQ = ['question', 'options', 'locked', 'revealed'].includes(s.phase);
    const showO = ['options', 'locked', 'revealed'].includes(s.phase);
    return {
      now: this.now(), rev: this.rev, phase: s.phase, hidden: s.hidden, quiet: Boolean(s.quiet), q: s.q,
      title: this.config.title, kicker: this.config.kicker, introVideo: this.config.introVideo,
      ladder: this.questions.map((_, i) => ({ label: this.config.ladder[i]?.label ?? `Question ${i + 1}`, unlock: this.config.ladder[i]?.unlock ?? '', piece: this.config.ladder[i]?.piece ?? '', sub: this.config.ladder[i]?.sub, safe: this.config.safePoints.includes(i + 1) })),
      cleared: s.phase === 'ended' && s.outcome ? s.outcome.rung : this.correctCount,
      question: showQ ? this.question.q : null, image: showQ || s.phase === 'picture' ? this.question.image ?? null : null, big: s.phase === 'picture' || Boolean(s.big),
      preload: s.phase === 'ladder' ? this.question.image ?? null : null, // fetched early so it opens at once
      options: showO ? this.question.options : null,
      selected: s.selected, removed: s.removed, used: s.used, vote: this.tally(), call: s.call, hurry: s.hurry ?? null, outcome: s.outcome,
      tags: NAMES.map((n, i) => ({ ...n, until: s.phase === 'camera' ? s.tags?.[i] ?? 0 : 0 })),
      life: s.phase === 'life' ? LIFELINES[s.life ?? 0][0] : null, seconds: { vote: this.config.voteSeconds, call: this.config.callSeconds },
      answer: s.phase === 'revealed' ? this.question.answer : null,
    };
  }
  hostView() {
    const s = this.state;
    return { ...this.publicView(), nextLabel: this.nextLabel(), canUndo: this.history.length > 0, voteOpen: this.voteOpen(), calling: s.phase === 'options' && this.calling(), callSeconds: this.config.callSeconds,
      host: { q: this.question.q, options: this.question.options, answer: this.question.answer, note: this.question.note ?? '', image: this.question.image ?? '' }, total: this.questions.length };
  }
  // New content from the editor. Only before the show starts.
  replaceContent(questions, config) { this.questions = questions; this.config = config; this.state = fresh(); this.history = []; this.rev++; }
  // Same, while the show runs: nothing on screen is reset. settings.checkLive decides what may differ.
  updateContent(questions, config) { this.questions = questions; this.config = config; this.rev++; }
  // What has been used already and can no longer be edited. Null before the show starts.
  locks() {
    const s = this.state; const all = this.questions.length;
    if (s.phase === 'idle') return null;
    const over = s.phase === 'ended';
    return {
      questions: over ? all : s.phase === 'revealed' ? s.q + 1 : s.q, // this many, from the first
      steps: over ? all : this.correctCount,
      onAir: ['picture', 'question', 'options', 'locked'].includes(s.phase) ? s.q : null, // its text can still be fixed
      answer: s.removed.length > 0, // 50/50 already gave away what is wrong
      intro: s.phase === 'intro', vote: this.voteOpen(),
    };
  }
  save() { return { rev: this.rev, state: this.state }; }
}
export { Game, parseVote, percentages, LETTERS };
