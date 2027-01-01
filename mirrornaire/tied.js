// The drawing of Ghazzy tied to his chair. Each prize step can take one piece off him.
// Left and right are his own, seen from the front, so they match the camera.
window.Tied = (() => {
  // label: on the board (20 characters at most). free: when it comes off. how: for the host. view: what the small picture shows (centre x, y, size).
  const PIECES = {
    tape: { name: 'Duct tape on mouth', label: 'Duct tape off', free: 'He can talk again!', how: 'Pull the tape off his mouth', view: [200, 168, 140] },
    ears: { name: 'Pegs on ears', label: 'Ear pegs off', free: 'Ear pegs are off!', how: 'Take the pegs off his ears', view: [200, 118, 236] },
    cheeks: { name: 'Pegs on cheeks', label: 'Cheek pegs off', free: 'Cheek pegs are off!', how: 'Take the pegs off his cheeks', view: [200, 150, 218] },
    chin: { name: 'Peg on chin', label: 'Chin peg off', free: 'Chin peg is off!', how: 'Take the peg off his chin', view: [200, 202, 150] },
    legL: { name: 'Left leg', label: 'Left leg free', free: 'Left leg is free!', how: 'Untie his left leg', view: [256, 500, 170] },
    legR: { name: 'Right leg', label: 'Right leg free', free: 'Right leg is free!', how: 'Untie his right leg', view: [144, 500, 170] },
    armL: { name: 'Left arm', label: 'Left arm free', free: 'Left arm is free!', how: 'Untie his left arm', view: [300, 365, 170] },
    armR: { name: 'Right arm', label: 'Right arm free', free: 'Right arm is free!', how: 'Untie his right arm', view: [100, 365, 170] },
    rope: { name: 'Big rope around body', label: 'Big rope off', free: 'The big rope is off!', how: 'Take the big rope off him', view: [200, 318, 250] },
  };
  const ORDER = Object.keys(PIECES);
  const SKIN = '#d09a7b', SHIRT = '#3b6b7c', JEANS = '#31465f', HAIR = '#2a1d18', CHAIR = '#16262b';
  const line = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const rope = (d, w = 11) => line(d, '#5d3d1a', w + 6) + line(d, '#e9b872', w) + `<path d="${d}" fill="none" stroke="#a87636" stroke-width="${w}" stroke-dasharray="3 9"/>`;
  // A wooden clothes peg that bites at x, y and points away from the face.
  const peg = (x, y, turn) => `<g transform="translate(${x} ${y}) rotate(${turn})"><g fill="#f3c988" stroke="#5d3d1a" stroke-width="4" stroke-linejoin="round"><path d="M-14 -2L-8 -13L62 -20V-5z"/><path d="M-14 2L-8 13L62 20V5z"/></g><rect x="16" y="-18" width="9" height="36" rx="3" fill="#e6eef0" stroke="#4d5a5e" stroke-width="3"/></g>`;
  const DRAW = {
    tape: '<g transform="rotate(-4 200 170)"><path d="M150 153l6 6-6 6 6 6-6 6 6 8h88l6-7-6-6 6-6-6-6 6-7z" fill="#c9d3d6" stroke="#4d5a5e" stroke-width="4" stroke-linejoin="round"/><path d="M162 164h76M162 175h76" stroke="#98a5a9" stroke-width="3"/></g>',
    ears: peg(132, 108, 205) + peg(268, 108, -25),
    cheeks: peg(146, 148, 168) + peg(254, 148, 12),
    chin: peg(200, 210, 90),
    legL: rope('M222 476l66 12M222 496l66 12M222 516l66 12'),
    legR: rope('M178 476l-66 12M178 496l-66 12M178 516l-66 12'),
    armL: rope('M274 352l56 10M274 371l56 10M274 390l56 10'),
    armR: rope('M126 352l-56 10M126 371l-56 10M126 390l-56 10'),
    rope: rope('M112 268q88 24 176 0M108 294q92 24 184 0M108 320q92 24 184 0M112 346q88 24 176 0', 14),
  };
  const BODY = `<path d="M118 430V96q0-62 62-62h40q62 0 62 62v334z" fill="${CHAIR}" stroke="#3d5a60" stroke-width="5"/>`
    + `<path d="M200 430v112M132 566q68-44 136 0" fill="none" stroke="#3d5a60" stroke-width="13" stroke-linecap="round"/>`
    + `<path d="M62 404h60M278 404h60" stroke="#3d5a60" stroke-width="18" stroke-linecap="round"/><path d="M106 408v40M294 408v40" stroke="#3d5a60" stroke-width="12"/><rect x="98" y="412" width="204" height="40" rx="18" fill="${CHAIR}" stroke="#3d5a60" stroke-width="5"/>`
    + line('M172 412L146 432L144 540M228 412L254 432L256 540', JEANS, 46)
    + '<path d="M112 568q0-26 34-26 24 0 24 26zM288 568q0-26-34-26-24 0-24 26z" fill="#e8ecec"/>'
    + line('M138 250L98 330L98 384M262 250L302 330L302 384', SHIRT, 40) + `<circle cx="98" cy="394" r="19" fill="${SKIN}"/><circle cx="302" cy="394" r="19" fill="${SKIN}"/>`
    + `<path d="M118 262q4-38 52-44h60q48 6 52 44l-10 158H128z" fill="${SHIRT}"/><path d="M176 200h48v24q-24 20-48 0z" fill="#b57f62"/>`
    + `<circle cx="133" cy="120" r="15" fill="${SKIN}"/><circle cx="267" cy="120" r="15" fill="${SKIN}"/>`
    + `<path d="M136 108q0-70 64-70t64 70q0 84-64 108-64-24-64-108z" fill="${SKIN}"/>`
    + `<path d="M134 112q-10-84 66-84t66 84q-8-34-26-44-40 12-80 0-18 10-26 44z" fill="${HAIR}"/>`
    + `<path d="M137 128q6 70 63 90 57-20 63-90-14 24-32 20-31-10-62 0-18 4-32-20z" fill="${HAIR}"/>`
    + '<ellipse cx="174" cy="112" rx="11" ry="12" fill="#fff"/><ellipse cx="226" cy="112" rx="11" ry="12" fill="#fff"/><circle cx="176" cy="114" r="6" fill="#171310"/><circle cx="224" cy="114" r="6" fill="#171310"/>'
    + '<g class="worry"><path d="M158 94l26-10M242 94l-26-10" stroke="#2a1d18" stroke-width="7" stroke-linecap="round"/><path d="M182 176q18-14 36 0" fill="none" stroke="#e9b49a" stroke-width="7" stroke-linecap="round"/></g>'
    + '<g class="happy"><path d="M160 90q14-10 28 0M212 90q14-10 28 0" fill="none" stroke="#2a1d18" stroke-width="7" stroke-linecap="round"/><path d="M178 166q22 26 44 0z" fill="#fff" stroke="#e9b49a" stroke-width="5"/></g>';
  const svg = (box, ids) => `<svg class="tied" viewBox="${box}">${BODY}${ids.map((p) => `<g class="pc" data-p="${p}">${DRAW[p]}</g>`).join('')}</svg>`;
  return {
    PIECES, ORDER,
    // Everything he can be tied with. The page sets each piece to on, now (at stake) or off.
    figure: () => svg('40 14 320 570', ['rope', 'armL', 'armR', 'legL', 'legR', 'ears', 'cheeks', 'chin', 'tape']),
    // A close-up of one piece.
    icon: (p) => { const [x, y, size] = PIECES[p].view; return svg(`${x - size / 2} ${y - size / 2} ${size} ${size}`, [p]); },
    // The whole set for ten questions.
    LADDER: [...ORDER.map((p) => ({ label: PIECES[p].label, piece: p })), { label: 'Mirror + 200 divines', piece: '' }],
  };
})();
