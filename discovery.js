// The Search: a short game and a look at the real molecule, about how Cas9 finds one stretch of DNA.
//
// Hunt         Three rounds. The guide letters and the letters beside each match are the real ones from
//              the crystal structure 4UN3; the other DNA is random. Time units are made up.
// Look inside  Cas9_molstar.html in a frame, driven through window.molview. The numbers quoted were
//              measured in structures/4UN3.pdb.
// Explain it   The student's own guesses, findings and words.
//
// Add ?dna=<number> to the address to get the same boards as someone else.

(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Guide RNA letters 1-20 of 4UN3, written as DNA (T for U). Reading starts at the last one.
  var GUIDE = 'ATAACTCAATTTGTAAAAAA';
  var VIRUS_TAG = 'TGG';    // beside the target in the crystal (chain D, 5-7)
  var MEMORY_TAG = 'GTT';   // what follows the guide in the RNA (chain A, 21-23), and so in the cell's stored copy
  var OPEN = 5;             // time to pry DNA apart, in made-up units; touching or reading a letter takes 1
  var DEADLINE = 70;

  function el(tag, attributes, children) {
    var node = document.createElement(tag);
    Object.keys(attributes || {}).forEach(function (k) {
      if (k === 'onclick') node.addEventListener('click', attributes[k]);
      else if (k === 'text') node.textContent = attributes[k];
      else node.setAttribute(k, attributes[k]);
    });
    [].concat(children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }
  function fill(node, children) { node.textContent = ''; [].concat(children).forEach(function (c) { if (c) node.appendChild(c); }); }
  function para(text, className) { return el('p', className ? { 'class': className, text: text } : { text: text }); }
  function button(text, action, className) { return el('button', { type: 'button', 'class': className || '', text: text, onclick: action }); }

  // ---- what the student has done, kept in this browser only ------------------------------------------

  var KEY = 'the-search-1';
  var notes = { guesses: {}, words: {}, rounds: {} };
  try { notes = Object.assign(notes, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* start fresh */ }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(notes)); } catch (e) { /* private window */ } }

  // On a phone the notebook and the board are above one another: bring the one that matters into view.
  function bring(id) {
    if (window.matchMedia('(max-width: 720px)').matches) $(id).scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }

  // ---- making a board --------------------------------------------------------------------------------

  var seed = parseInt(new URLSearchParams(location.search).get('dna'), 10);
  if (!(seed > 0)) seed = 1 + Math.floor(Math.random() * 99999);

  function randomizer(n) {   // mulberry32: the same number always gives the same board
    return function () {
      n = (n + 0x6D2B79F5) | 0;
      var t = Math.imul(n ^ (n >>> 15), 1 | n);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeBoard(round, shuffle) {
    var next = randomizer(seed * 31 + round * 7919 + shuffle * 104729);
    var letter = function () { return 'ACGT'[Math.floor(next() * 4)]; };
    var other = function (l) { var c; do { c = letter(); } while (c === l); return c; };
    var random = function (n) { var s = ''; while (s.length < n) s += letter(); return s; };
    var plainTag = function () { var t; do { t = random(3); } while (t.slice(1) === 'GG'); return t; };
    // A lookalike that first differs from the guide at the nth letter read.
    var lookalike = function (n) { var i = 20 - n; return GUIDE.slice(0, i) + other(GUIDE[i]) + GUIDE.slice(i + 1); };
    var stranger = function () { var s; do { s = random(20); } while (s === GUIDE); return s; };
    var spots = [], i;
    if (round === 1) {
      for (i = 0; i < 22; i++) spots.push({ letters: stranger(), tag: plainTag() });
      spots.push({ letters: GUIDE, tag: VIRUS_TAG, virus: true }, { letters: GUIDE, tag: MEMORY_TAG, memory: true });
    } else if (round === 2) {
      for (i = 0; i < 18; i++) spots.push({ letters: stranger(), tag: plainTag() });
      for (i = 0; i < 5; i++) spots.push({ letters: stranger(), tag: letter() + 'GG' });
      spots.push({ letters: GUIDE, tag: VIRUS_TAG, virus: true });
    } else {
      [1, 2, 3, 9, 14, 19].forEach(function (n) { spots.push({ letters: lookalike(n), tag: letter() + 'GG', like: n }); });
      spots.push({ letters: GUIDE, tag: VIRUS_TAG, virus: true });
      spots.push({ letters: lookalike(1), tag: letter() + 'GG', like: 1 });
    }
    for (i = spots.length - 1; i > 0; i--) { var j = Math.floor(next() * (i + 1)), t = spots[i]; spots[i] = spots[j]; spots[j] = t; }
    return spots;
  }

  // Letters read before giving up at the first difference (including that one).
  function lettersRead(spot) {
    for (var n = 1; n <= 20; n++) if (spot.letters[20 - n] !== GUIDE[20 - n]) return n;
    return 20;
  }
  function pryAll(board) { return board.reduce(function (sum, s) { return sum + OPEN + lettersRead(s); }, 0); }

  // ---- the hunt ---------------------------------------------------------------------------------------

  var game = null, busy = false;

  function start(round) {
    var tries = game && game.round === round ? game.shuffle + 1 : 0;
    game = { round: round, shuffle: tries, spots: makeBoard(round, tries), time: 0, at: -1, visits: 0, harm: 0, open: -1, read: 0, done: false };
    busy = false;
    $('spots').textContent = '';
    game.spots.forEach(function (spot, i) {
      spot.state = '';
      spot.button = button('', function () { visit(i); }, 'spot');
      $('spots').appendChild(spot.button);
    });
    if (round === 3) game.spots.forEach(function (spot) { spot.touched = true; });
    layout();
    game.spots.forEach(label);
    clock();
    rails(null);
    say(['', 'Tap any place on the DNA to read it.', 'Tap a place to touch its tag.', 'Pick a place to open.'][round]);
    fill($('moves'), []);
    page();
  }

  function label(spot, i) {
    var b = spot.button, says = 'Place ' + (i + 1);
    b.className = 'spot' + (spot.state ? ' ' + spot.state : '') + (game.at === i ? ' here' : '') + (game.open === i ? ' opened' : '');
    b.textContent = spot.mark || (spot.touched ? spot.tag : '');
    if (b.textContent) b.className += ' said';
    says += spot.touched ? ', tag ' + spot.tag.split('').join(' ') : '';
    says += spot.result ? ', ' + spot.result : (spot.touched ? '' : ', not visited');
    b.setAttribute('aria-label', says);
    b.disabled = game.done;
  }
  function relabel() { game.spots.forEach(label); }

  function clock() {
    fill($('clock'), [document.createTextNode('Time used '), el('b', { text: String(game.time) }),
      game.round === 3 ? document.createTextNode(game.time <= DEADLINE ? ' of ' + DEADLINE : ' (the virus has copied itself)') : null]);
    $('clock').className = game.round === 3 && game.time > DEADLINE ? 'late' : '';
  }
  function spend(n) { game.time += n; clock(); }
  function say(text) { $('said').textContent = text; }

  // The guide above, the DNA below. "shown" letters have been read, counting from the tag end.
  function rail(name, spot, shown, tagShown, pick) {
    var row = el('div', { 'class': 'letters ' + (spot ? 'dna' : 'guide') }), i;
    for (i = 0; i < 20; i++) {
      var seen = spot && i >= 20 - shown, same = spot && spot.letters[i] === GUIDE[i];
      var cell = el(pick ? 'button' : 'span', { 'class': seen ? (same ? 'same' : 'diff') : '', text: spot ? (seen ? spot.letters[i] : '·') : GUIDE[i] });
      if (pick) { cell.type = 'button'; cell.addEventListener('click', pick.bind(null, false)); }
      row.appendChild(cell);
    }
    row.appendChild(el('i'));
    for (i = 0; i < 3; i++) {
      var tag = el(pick ? 'button' : 'span', { 'class': spot && tagShown && !pick && spot.tag.slice(1) === 'GG' && i ? 'tagged' : '', text: spot ? (tagShown ? spot.tag[i] : '·') : '' });
      if (!spot) tag.style.background = 'none';
      if (pick) { tag.type = 'button'; tag.addEventListener('click', pick.bind(null, true)); }
      row.appendChild(tag);
    }
    var words = spot ? name + ': ' + (shown ? shown + ' letters read' : 'not read yet') + (tagShown ? ', tag ' + spot.tag.split('').join(' ') : '') : 'Your guide: ' + GUIDE.split('').join(' ');
    if (!pick) { row.setAttribute('role', 'img'); row.setAttribute('aria-label', words); }
    return el('div', { 'class': 'rail' }, [el('span', { text: name }), row]);
  }
  function rails(spot, shown) {
    fill($('rails'), [rail('Your guide'), spot ? rail('This DNA', spot, shown || 0, spot.touched) : null]);
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, calm ? Math.min(ms, 30) : ms); }); }

  function visit(i) {
    if (busy || game.done) return;
    var spot = game.spots[i];
    game.at = i;
    game.open = -1;
    game.read = 0;
    moveCas9();
    fill($('moves'), []);
    if (spot.result) { relabel(); rails(spot, spot.seen || 0); say('You have already been here: ' + spot.result + '.'); return; }
    if (game.round === 1) { pry(spot); return; }
    if (game.round === 2) {
      if (!spot.touched) { spend(1); game.visits++; }
      spot.touched = true;
      var gg = spot.tag.slice(1) === 'GG';
      spot.state = gg ? 'tag' : 'no';
      relabel();
      rails(spot, 0);
      say(gg ? 'The tag ends in GG. Worth a look.' : 'No GG here. Move on?');
      fill($('moves'), [button(gg ? 'Pry it open' : 'Try to pry it open anyway', function () { pry(spot); }, 'go' + (gg ? ' main' : ''))]);
      return;
    }
    relabel();
    rails(spot, 0);
    say('This one has the GG. Prying it open takes ' + OPEN + '.');
    fill($('moves'), [button('Pry it open', function () { openUp(spot); }, 'go main')]);
  }

  // Rounds 1 and 2: open the DNA and read until a letter differs.
  function pry(spot) {
    if (busy) return;
    busy = true;
    fill($('moves'), []);
    spend(OPEN);
    if (game.round === 2 && spot.tag.slice(1) !== 'GG') {
      busy = false;
      spot.result = 'will not open';
      relabel();
      say('It will not open. Without the GG, Cas9 cannot get a grip. That cost you ' + OPEN + '.');
      return;
    }
    if (game.round === 1) game.visits++;
    game.open = game.at;
    relabel();
    var n = 0, end = lettersRead(spot);
    say('Prying the DNA apart and reading from the right…');
    (function next() {
      if (n === end) { settle(spot, n); return; }
      n++;
      spend(1);
      rails(spot, n);
      wait(n < 4 ? 260 : 90).then(next);
    })();
  }

  function settle(spot, n) {
    busy = false;
    game.open = -1;
    spot.seen = n;
    var full = spot.letters === GUIDE;
    if (!full) {
      spot.state = 'no';
      spot.mark = '✕';
      spot.result = n === 1 ? 'the first letter is wrong' : 'letter ' + n + ' is wrong';
      relabel();
      say((n === 1 ? 'The very first letter is wrong.' : 'Letter ' + n + ' is wrong.') + ' Let go and try somewhere else.');
      if (game.round === 1 && game.visits >= 4) offerSkip();
      return;
    }
    spot.state = 'hit';
    spot.mark = '20';
    spot.result = 'all 20 letters match';
    relabel();
    if (game.round === 1) twoMatches(); else won();
  }

  function offerSkip() {
    var left = pryAll(game.spots) - game.time;
    fill($('moves'), [button('This is slow. Show me the matches', twoMatches, 'go main')]);
    say($('said').textContent + ' Checking every other place would take ' + left + ' more.');
  }

  // Round 1 ends with a puzzle: two perfect matches, and only the letters beside them differ.
  function twoMatches() {
    finish({ time: game.time, all: pryAll(game.spots), visits: game.visits });
    var virus = game.spots.filter(function (s) { return s.virus; })[0], memory = game.spots.filter(function (s) { return s.memory; })[0];
    [virus, memory].forEach(function (s) { s.state = 'hit'; s.mark = '20'; s.result = 'all 20 letters match'; });
    relabel();
    var solved = false;
    function pick(right) {
      if (solved) return;
      if (!right) { say('That letter is the same in both. Look for a place where they differ.'); return; }
      solved = true;
      virus.state = 'hit'; virus.mark = 'GG'; memory.state = 'harm'; memory.mark = '!';
      virus.result = 'the virus: it has GG beside it'; memory.result = 'your own stored copy: no GG beside it';
      virus.touched = memory.touched = true;
      relabel();
      fill($('rails'), [rail('Your guide'), rail('The virus', virus, 20, true), rail('Your copy', memory, 20, true)]);
      say('Found it: the letters just outside the match. The virus has GG there. Your own copy does not.');
      fill($('moves'), []);
      game.solved = true;
      page();
      bring('hunt-page');
    }
    fill($('rails'), [rail('Your guide'), rail('Match A', virus, 20, true, pick), rail('Match B', memory, 20, true, pick)]);
    say('Two perfect matches. Tap a letter that could tell them apart.');
    fill($('moves'), []);
    page();
  }

  // Round 3: the student decides letter by letter.
  function openUp(spot) {
    spend(OPEN);
    game.visits++;
    game.open = game.at;
    game.read = 0;
    relabel();
    step(spot, 0);
  }
  function step(spot, count) {
    for (var k = 0; k < count && game.read < 20; k++) { game.read++; spend(1); }
    rails(spot, game.read);
    var bad = 0;
    for (var n = 1; n <= game.read; n++) if (spot.letters[20 - n] !== GUIDE[20 - n]) bad++;
    say(game.read === 0 ? 'Open. How much will you read before you decide?'
      : bad ? 'Letter ' + spot.like + ' does not match.'
      : game.read + (game.read === 1 ? ' letter matches' : ' letters match') + (game.read === 20 ? '. That is all of them.' : ' so far.'));
    var moves = [];
    if (game.read < 20) {
      moves.push(button('Read 1 more', function () { step(spot, 1); }, 'go main'));
      moves.push(button('Read 4 more', function () { step(spot, 4); }, 'go'));
    }
    moves.push(button('Cut here', function () { cut(spot); }, 'go cut'));
    moves.push(button('Let go', function () {
      spot.seen = game.read; spot.state = 'no'; spot.mark = '✕';
      spot.result = 'you let go after ' + game.read + (game.read === 1 ? ' letter' : ' letters');
      game.open = -1;
      if (spot.virus) { spot.result = ''; spot.state = 'tag'; spot.mark = ''; }   // still in play
      relabel();
      say('You let go. Pick another place.');
      fill($('moves'), []);
    }, 'go'));
    fill($('moves'), moves);
  }
  function cut(spot) {
    rails(spot, 20);
    spot.seen = 20;
    game.open = -1;
    if (spot.virus) { spot.state = 'hit'; spot.mark = 'cut'; spot.result = 'the virus, cut after reading ' + game.read; game.readAtCut = game.read; won(); return; }
    game.harm++;
    spot.state = 'harm';
    spot.mark = '!';
    spot.result = 'your own DNA, cut by mistake';
    game.open = -1;
    relabel();
    say('That was your own DNA. It matched everywhere except letter ' + spot.like + ', and you cut after reading ' + game.read + '. The virus is still out there.');
    fill($('moves'), []);
  }

  function won() {
    var all = pryAll(game.spots);
    finish({ time: game.time, all: all, visits: game.visits, harm: game.harm, read: game.readAtCut });
    say(game.round === 2 ? 'All 20 letters match, and it has the GG. That is the virus.' : 'Clean cut. That was the virus.');
    fill($('moves'), []);
    page();
    bring('hunt-page');
  }
  function finish(result) {
    game.done = true;
    notes.rounds[game.round] = result;
    keep();
    relabel();
  }

  // ---- drawing the DNA ----------------------------------------------------------------------------------

  var path = [], size = { w: 0, h: 0 }, bubble = 0;

  function layout() {
    var box = $('board').getBoundingClientRect();
    if (!box.width || !game) return;
    size = { w: box.width, h: box.height };
    var n = game.spots.length, cols = n === 8 ? (box.width < 430 ? 2 : 4) : (box.width < 430 ? 4 : 6), rows = Math.ceil(n / cols);
    var mx = 46, top = 84, bottom = 40, dx = (size.w - 2 * mx) / (cols - 1), dy = (size.h - top - bottom) / (rows - 1 || 1);
    path = [];
    var next = randomizer(seed + game.round), centers = [];
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var x = mx + (r % 2 ? cols - 1 - c : c) * dx, y = top + r * dy + Math.sin(c * 2.1 + r + next()) * Math.min(12, dy / 7);
      centers.push([x, y]);
    }
    // A smooth thread through the places, turning round at each end.
    for (var i = 0; i < centers.length - 1; i++) {
      var p0 = centers[Math.max(0, i - 1)], p1 = centers[i], p2 = centers[i + 1], p3 = centers[Math.min(centers.length - 1, i + 2)];
      var steps = Math.max(8, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3));
      for (var k = 0; k < steps; k++) {
        var t = k / steps, t2 = t * t, t3 = t2 * t;
        path.push([0, 1].map(function (a) {
          return 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3);
        }));
      }
    }
    path.push(centers[centers.length - 1]);
    game.spots.forEach(function (s, j) { s.x = centers[j][0]; s.y = centers[j][1]; s.button.style.left = s.x + 'px'; s.button.style.top = s.y + 'px'; });
    var canvas = $('dna'), scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size.w * scale;
    canvas.height = size.h * scale;
    canvas.getContext('2d').setTransform(scale, 0, 0, scale, 0, 0);
    moveCas9();
    paint(0);
  }

  function moveCas9() {
    var s = game.spots[game.at], x = s ? s.x : size.w / 2, y = s ? s.y : size.h + 90;
    $('cas9').style.transform = 'translate(' + (x - 45) + 'px,' + (y - 66) + 'px)';
  }

  function paint(turn) {
    if (!path.length) return;
    var g = $('dna').getContext('2d'), open = game.spots[game.open], a = [], b = [], z = [], length = 0;
    g.clearRect(0, 0, size.w, size.h);
    for (var i = 0; i < path.length; i++) {
      var p = path[i], q = path[Math.min(i + 1, path.length - 1)], o = path[Math.max(i - 1, 0)];
      var tx = q[0] - o[0], ty = q[1] - o[1], m = Math.hypot(tx, ty) || 1, nx = -ty / m, ny = tx / m;
      if (i) length += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
      var phase = length / 8.5 + turn, wide = 0;
      if (open) { var far = Math.hypot(p[0] - open.x, p[1] - open.y); wide = bubble * Math.exp(-far * far / 700); }
      var d1 = 8 * Math.sin(phase) * (1 - wide) + 19 * wide, d2 = -8 * Math.sin(phase) * (1 - wide) - 19 * wide;
      a.push([p[0] + nx * d1, p[1] + ny * d1]); b.push([p[0] + nx * d2, p[1] + ny * d2]); z.push(Math.cos(phase)); a[i].wide = wide;
    }
    g.lineWidth = 1.4;
    g.strokeStyle = 'rgba(150,170,205,.42)';
    g.beginPath();
    for (i = 0; i < path.length; i += 3) if (a[i].wide < 0.35) { g.moveTo(a[i][0], a[i][1]); g.lineTo(b[i][0], b[i][1]); }
    g.stroke();
    g.lineCap = 'round';
    [[a, '92,200,242', 1], [b, '245,230,99', -1]].forEach(function (strand) {
      for (var k = 1; k < path.length; k++) {
        var near = (z[k] * strand[2] + 1) / 2;
        g.lineWidth = 1.8 + 1.5 * near;
        g.strokeStyle = 'rgba(' + strand[1] + ',' + (0.3 + 0.5 * near).toFixed(2) + ')';
        g.beginPath(); g.moveTo(strand[0][k - 1][0], strand[0][k - 1][1]); g.lineTo(strand[0][k][0], strand[0][k][1]); g.stroke();
      }
    });
  }

  var last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 40 || document.hidden || $('hunt').hidden || !game) return;
    last = now;
    var goal = game.open >= 0 ? 1 : 0, moving = Math.abs(goal - bubble) > 0.01;
    bubble = calm ? goal : bubble + (goal - bubble) * 0.25;
    if (!calm || moving) paint(calm ? 0 : now / 2600);
  }

  // ---- the notebook beside the hunt ------------------------------------------------------------------------

  // A question with choices. The answer appears only after a guess.
  function guess(id, question, choices, answer, then) {
    var box = el('div'), made = notes.guesses[id];
    function show() {
      fill(box, [para(question)]);
      var list = el('div', { 'class': 'choices', role: 'group', 'aria-label': 'Your guess' });
      choices.forEach(function (c, i) {
        var b = button(c, function () { if (made === undefined) { made = notes.guesses[id] = i; keep(); show(); if (then) then(); } });
        b.setAttribute('aria-pressed', String(made === i));
        b.disabled = made !== undefined && made !== i;
        list.appendChild(b);
      });
      box.appendChild(list);
      if (made !== undefined && answer) box.appendChild(el('div', { 'class': 'found', role: 'status' }, answer(made).map(function (t) { return para(t); })));
    }
    show();
    return box;
  }

  function page() {
    var p = $('hunt-page'), r = game.round, done = game.done, result = notes.rounds[r];
    if (r === 1 && !done) {
      fill(p, [el('h2', { text: 'You are Cas9' }),
        para('You are a protein inside a bacterium. A virus has just slipped its DNA in among yours.'),
        para('You carry a guide: 20 letters copied from this virus the last time it attacked. Find the DNA that matches and cut it.'),
        para('Tap any place on the DNA to pry it open and read it.'),
        el('h3', { text: 'First, a guess' }),
        guess('chance', 'Could 20 letters match somewhere by luck? The human genome has about 6 billion places to look. How many would match your guide by pure chance?',
          ['Probably none', 'About 600', 'About 6 million'], function (i) {
            return [(i === 0 ? 'Right. ' : 'Fewer than that: probably none. ') + 'Twenty letters can be arranged in about a trillion ways, far more than there are places to look.',
              'So 20 letters is enough of an address. The hard part is finding it.'];
          })]);
    } else if (r === 1 && !game.solved) {
      fill(p, [el('h2', { text: 'Which one is the enemy?' }),
        para('Two places match your guide perfectly.'),
        para('One is the virus. The other is your own: the bacterium keeps a copy of old viruses in its DNA, and your guide was made from it. Cut that and you cut yourself.'),
        para('All 20 letters are the same. What else could you check?')]);
    } else if (r === 1) {
      fill(p, [el('h2', { text: 'The tag' }),
        para('You just found the trick real Cas9 uses. It only opens DNA that has GG right beside the match. Biologists call this tag the PAM.'),
        el('div', { 'class': 'found' }, [para('Your own stored copy has no GG beside it, so you never cut yourself.')]),
        para('The tag has a second use. Prying DNA open takes ' + OPEN + '. Touching the tag takes only 1.'),
        guess('save', 'If you check for the tag first, how much time will you save on the next board?', ['Hardly any', 'About half', 'More than half'], null, page2button),
        el('div', { id: 'next' })]);
      page2button();
    } else if (r === 2 && !done) {
      fill(p, [el('h2', { text: 'Now touch first' }),
        para('A new stretch of DNA. Tapping a place now only touches its tag, which takes 1.'),
        para('Pry open the ones you think are worth it.'),
        para('Prying open every place here would take ' + pryAll(game.spots) + '.', 'soft'),
        para('We put in extra GGs to keep it interesting. In random DNA, about 1 place in 16 has one.', 'soft')]);
    } else if (r === 2) {
      var saved = 1 - result.time / result.all, g = notes.guesses.save;
      fill(p, [el('h2', { text: 'Found in ' + result.time }),
        bars([['Prying open every place', result.all], ['You, touching first', result.time]]),
        el('div', { 'class': 'found' }, [para((g === undefined ? '' : 'You guessed “' + ['hardly any', 'about half', 'more than half'][g] + '”. ') +
          (saved > 0 ? 'This time you used ' + Math.round(saved * 100) + '% less.' : 'This time luck was against you.') +
          ' How early you met the virus was luck. How little each wrong place cost was strategy.')]),
        para('A cheap test before an expensive one: doctors screen patients this way, and airports screen bags.'),
        button('Next: the lookalikes', function () { start(3); bring('hunt-page'); }, 'main')]);
    } else if (!done) {
      fill(p, [el('h2', { text: 'Know when to let go' }),
        para('Every place left has the GG, and some are near-perfect copies of the virus sitting in your own DNA.'),
        para('Read as many letters as you like before you cut. Each one costs time, and the virus will have copied itself by ' + DEADLINE + '.'),
        para('How sure is sure enough?')]);
    } else {
      var late = result.time > DEADLINE;
      fill(p, [el('h2', { text: result.harm ? 'Fast has a price' : late ? 'Careful, but late' : 'Careful and in time' }),
        para('You cut the virus at ' + result.time + ', after reading ' + result.read + ' of its 20 letters' +
          (result.harm ? ', and cut your own DNA ' + (result.harm === 1 ? 'once' : result.harm + ' times') + ' on the way.' : '. You never cut your own DNA.')),
        el('div', { 'class': 'found' }, [
          para('Real Cas9 faces the same choice. A wrong letter near the tag usually makes it let go. A wrong letter at the far end can slip through, and it sometimes cuts the wrong place.'),
          para('That is a central safety question when Cas9 is used as a medicine.')]),
        el('div', { 'class': 'choices' }, [
          button('See how the real one does it', function () { tab('look'); }, 'main'),
          button('Try this round again', function () { start(3); })]),
        designer()]);
    }
    if (r > 1 || done) p.appendChild(el('div', { 'class': 'choices' }, [r > 1 ? button('Start again from the beginning', function () { game = null; seed = 1 + Math.floor(Math.random() * 99999); start(1); }, 'quiet') : null]));
    p.scrollTop = 0;
  }
  function page2button() {
    var next = $('next');
    if (next) fill(next, notes.guesses.save === undefined ? [] : [button('Try it on new DNA', function () { start(2); bring('hunt-page'); }, 'main')]);
  }

  function bars(rows) {
    var most = Math.max.apply(null, rows.map(function (r) { return r[1]; }));
    return el('div', {}, rows.map(function (r) {
      var fillBar = el('i'); fillBar.style.width = (100 * r[1] / most) + '%';
      return el('div', { 'class': 'bar' }, [el('span', {}, [r[0] + ': ', el('b', { text: (r[2] || String(r[1])) })]), el('div', { 'aria-hidden': 'true' }, [fillBar])]);
    }));
  }

  // How long should the tag be? Longer tags save time but leave fewer places Cas9 can ever aim at.
  function designer() {
    var out = el('div', { role: 'status' }), range = el('input', { type: 'range', min: '0', max: '6', value: String(notes.tag === undefined ? 0 : notes.tag), id: 'tag-length' });
    var pryCost = OPEN + 4 / 3;   // opening, plus the letters read on average before random DNA differs
    function show() {
      var n = +range.value, time = 1000 * (n ? 1 + pryCost / Math.pow(4, n) : pryCost), places = 6.2e9 / Math.pow(4, n);
      var text = places >= 1e9 ? (places / 1e9).toFixed(1) + ' billion' : Math.round(places / 1e6) + ' million';
      if (places < 1e7) text = (places / 1e6).toFixed(1) + ' million';
      range.setAttribute('aria-valuetext', n + (n === 1 ? ' letter' : ' letters'));
      fill(out, [para(n ? 'A tag of ' + n + (n === 1 ? ' letter' : ' letters') : 'No tag at all'),
        barOf('Time to check 1,000 random places', time / (1000 * pryCost), Math.round(time).toLocaleString('en-US')),
        barOf('Places in the human genome you could ever aim at', 1 / Math.pow(4, n), text)]);
      if (n >= 2 && n <= 3) out.appendChild(para('Most of the time saving comes from the first two letters. After that you mostly lose places to aim at.'));
      if (n >= 4) out.appendChild(para('Hardly any faster now, and most genes are out of reach.'));
      notes.tag = n; keep();
    }
    function barOf(name, share, text) {
      var i = el('i'); i.style.width = Math.max(0.5, 100 * share) + '%';
      return el('div', { 'class': 'bar' }, [el('span', {}, [name + ': ', el('b', { text: text })]), el('div', { 'aria-hidden': 'true' }, [i])]);
    }
    range.addEventListener('input', show);
    show();
    return el('div', {}, [el('h3', { text: 'Design your own Cas9' }), para('How long would you make the tag?'), el('label', { 'for': 'tag-length', text: 'Tag length' }), range, out,
      para('The Cas9 in this game checks two letters. Biologists have built versions that barely need a tag. They can aim almost anywhere, and they search more slowly.', 'soft')]);
  }

  // ---- look inside --------------------------------------------------------------------------------------------

  var frameEl = null, scene = 'whole', found = {}, step3d = 0;
  // Distance in Å from each nearby part of the protein to the closest atom of the two Gs' letters (4UN3).
  var NEAR = { 1107: ['Lysine', 3.5], 1111: ['Leucine', 9.2], 1118: ['Lysine', 8.3], 1135: ['Aspartate', 6.1], 1136: ['Serine', 4.9], 1137: ['Proline', 7.7],
    1138: ['Threonine', 8.6], 1200: ['Lysine', 7.7], 1215: ['Alanine', 7.2], 1216: ['Serine', 7.0], 1218: ['Glycine', 8.1], 1219: ['Glutamate', 4.0],
    1220: ['Leucine', 8.5], 1221: ['Glutamine', 7.7], 1320: ['Alanine', 6.9], 1321: ['Proline', 7.1], 1333: ['Arginine', 2.7], 1335: ['Arginine', 2.6],
    1336: ['Tyrosine', 8.9], 1337: ['Threonine', 7.9] };
  var VIEWS = {
    whole: ['Whole', 'The real Cas9, from a crystal. Its guide (orange) and the DNA (blue and yellow) run through the middle.'],
    inside: ['See through it', 'The protein is faint now. The orange guide is wound around the DNA strand it is reading.'],
    match: ['The match', 'Protein hidden. All 20 guide letters (orange) are paired with the DNA (blue). The two yellow Gs are the tag.'],
    tag: ['The tag', 'The two Gs of the tag, in yellow, and the parts of the protein around them, in grey-blue.'],
    'tag-found': ['The grip', 'Two arginines, in pink, each hold one G. The dashed lines are hydrogen bonds.'],
    'blade-found': ['The blade', 'The part that cuts is pink. The white letter is where it must cut. They are 32 Å apart.']
  };

  function show3d(key) {
    scene = key;
    $('view-caption').textContent = VIEWS[key] ? VIEWS[key][1] : 'The white letter marks the place Cas9 has to cut.';
    Array.prototype.forEach.call($('views').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === key)); });
    var view = frameEl && frameEl.contentWindow && frameEl.contentWindow.molview;
    if (view && view.ready) view.scene(key).catch(function () {});
  }

  function openLook() {
    if (frameEl) return;
    frameEl = el('iframe', { src: 'Cas9_molstar.html?bare', title: '3D structure of Cas9 with its guide RNA and target DNA' });
    $('viewer').appendChild(frameEl);
    var timer = setInterval(function () {
      var view = frameEl.contentWindow && frameEl.contentWindow.molview;
      if (!view || !view.ready) return;
      clearInterval(timer);
      view.onPick = picked;
      view.onHover = function (what) { if (scene !== 'tag') $('view-caption').textContent = what.text; };
      if (scene !== 'whole') show3d(scene);
    }, 200);
    lookPage();
    show3d('whole');
  }

  function viewButtons() {
    var keys = ['whole', 'inside', 'match', 'tag'].concat(found.grip ? ['tag-found'] : [], notes.guesses.blade !== undefined ? ['blade-found'] : []);
    fill($('views'), keys.map(function (k) { var b = button(VIEWS[k][0], function () { show3d(k); }, 'go'); b.dataset.view = k; b.setAttribute('aria-pressed', String(k === scene)); return b; }));
  }

  // A tap on the molecule, or on the list, during the search for what holds the tag.
  function picked(what) {
    if (scene !== 'tag') { $('view-caption').textContent = what.text; return; }
    if (what.chain !== 'B') { tell(what.chain === 'A' ? 'That is the guide.' : 'That is DNA. Look for the protein, in grey-blue.'); return; }
    var info = NEAR[what.residue];
    if (what.residue === 1333 || what.residue === 1335) {
      found[what.residue] = true;
      if (found[1333] && found[1335]) { found.grip = true; notes.grip = true; keep(); lookPage(); viewButtons(); show3d('tag-found'); }
      else tell('Yes. Arginine ' + what.residue + ' touches a G, ' + info[1] + ' Å away. There is one more.');
    } else {
      tell((info ? info[0] + ' ' + what.residue + ' is ' + info[1].toFixed(1) + ' Å from the nearest G. ' : 'That one is further away. ') +
        'Two others come closer than 3 Å: near enough to form a hydrogen bond.');
    }
  }
  function tell(text) { var t = $('pick-said'); if (t) t.textContent = text; }

  function lookPage() {
    var p = $('look-page'), head = el('h2', { text: ['Who reads the tag?', 'Where does reading start?', 'Where is the blade?'][step3d] });
    var next = function (text) { return button(text, function () { step3d++; lookPage(); show3d(['whole', 'match', 'blade'][step3d]); }, 'main'); };
    if (step3d === 0) {
      var made = notes.guesses.reader;
      fill(p, [head, para('This is a real Cas9, caught holding its target. Turn it around.'),
        guess('reader', 'Something in there has to recognize the two Gs. What do you think it is?', ['The guide', 'The protein', 'The other DNA strand'], function () { return [
          (notes.guesses.reader === 1 ? 'Yes, the protein. ' : 'It is the protein. ') + 'The guide only reads the 20 letters. The tag is read by the protein itself, which is why the guide can change and the tag cannot.']; },
          function () { lookPage(); show3d('tag'); })]);
      if (made !== undefined && !found.grip) {
        p.appendChild(el('h3', { text: 'Find its fingers' }));
        p.appendChild(para('Two parts of the protein each hold one G. Tap the ones you think they are.'));
        p.appendChild(el('p', { id: 'pick-said', role: 'status', 'class': 'found' }, 'Hint: look for the closest ones.'));
        var list = el('div', { 'class': 'choices' });
        [1333, 1107, 1136, 1335, 1219].forEach(function (n) { list.appendChild(button(NEAR[n][0] + ' ' + n, function () { picked({ chain: 'B', residue: n, text: '' }); })); });
        p.appendChild(el('details', {}, [el('summary', { text: 'Choose from a list instead' }), list]));
      }
      if (found.grip) { p.appendChild(el('div', { 'class': 'found', role: 'status' }, [para('Arginines 1333 and 1335, one for each G. When scientists swapped either one for a smaller part, Cas9 held on to its DNA much less well.')])); p.appendChild(next('Next question')); }
    } else if (step3d === 1) {
      fill(p, [head, para('With the protein hidden you can see the match itself: 20 pairs of letters.'),
        guess('start', 'Cas9 pairs its guide with the DNA one letter at a time. Where do you think it starts?', ['Beside the tag', 'At the far end', 'In the middle'], function (i) { return [
          (i === 0 ? 'Yes, beside the tag. ' : 'Beside the tag. ') + 'It grips the tag, the DNA next to it opens, and pairing runs away from there.',
          'That is why a wrong letter near the tag stops it at once, and one at the far end can slip through.']; }, function () { $('look-page').appendChild(next('Next question')); })]);
      if (notes.guesses.start !== undefined) p.appendChild(next('Next question'));
    } else {
      fill(p, [head, para('It has found the right address. All 20 letters are paired. The white letter is the place it has to cut.'),
        guess('blade', 'How far is the blade from that letter in this crystal?', ['Touching it (about 3 Å)', 'Close (about 10 Å)', 'Far away (over 30 Å)'], function (i) { return [
          (i === 2 ? 'Yes: 32 Å. ' : 'It is 32 Å away. ') + 'That is nearly ten letters of DNA. The blade is still parked, and has to swing across before it can cut.',
          'Experiments show it tends to stay parked when the letters do not match. It works like a safety catch.']; },
          function () { viewButtons(); show3d('blade-found'); after(); })]);
      if (notes.guesses.blade !== undefined) after();
    }
    function after() {
      if ($('why')) return;
      var box = el('textarea', { id: 'why' });
      box.value = notes.words.why || '';
      box.addEventListener('input', function () { notes.words.why = box.value; keep(); });
      p.appendChild(el('label', { 'for': 'why', text: 'Think back to the lookalikes. What does the safety catch buy Cas9, and what does it cost?' }));
      p.appendChild(box);
      p.appendChild(el('div', { 'class': 'choices' }, [button('Explain the whole thing', function () { tab('explain'); }, 'main')]));
      p.appendChild(para('In this crystal the cutting part was altered on purpose, so Cas9 would hold its target without cutting it.', 'soft'));
    }
    p.scrollTop = 0;
    viewButtons();
  }

  // ---- explain it ------------------------------------------------------------------------------------------------

  var QUESTIONS = [
    ['chance', '20 letters matching by chance in the human genome', ['probably none', 'about 600', 'about 6 million'], 'Probably none.'],
    ['save', 'Time saved by checking the tag first', ['hardly any', 'about half', 'more than half'], null],
    ['reader', 'What reads the tag', ['the guide', 'the protein', 'the other DNA strand'], 'The protein: arginines 1333 and 1335.'],
    ['start', 'Where pairing starts', ['beside the tag', 'at the far end', 'in the middle'], 'Beside the tag.'],
    ['blade', 'How far the blade is from the cut', ['touching', 'about 10 Å', 'over 30 Å'], '32 Å.']
  ];
  var IDEAS = ['Prying DNA open and reading it is slow. A quick check for the tag lets Cas9 skip almost everything.',
    'The tag tells the virus from the bacterium’s own stored copy, which has the same 20 letters.',
    'Reading starts beside the tag and stops early when letters do not match.',
    'Even with a match, the blade has to swing into place before it cuts.'];

  function outcome(q) {
    var r = notes.rounds[2];
    if (q[0] !== 'save') return q[3];
    return r ? Math.round(100 * Math.max(0, 1 - r.time / r.all)) + '% on your board.' : 'Play round 2 to find out.';
  }

  function explainPage() {
    var box = el('textarea', { id: 'words' }), ideas = el('div');
    box.value = notes.words.friend || '';
    box.addEventListener('input', function () { notes.words.friend = box.value; keep(); check.disabled = box.value.trim().length < 20; });
    var check = button('Compare with the key ideas', function () { notes.compared = true; keep(); showIdeas(); }, 'main');
    check.disabled = box.value.trim().length < 20;
    function showIdeas() {
      fill(ideas, [para('Which of these did you say, in your own way?'), el('ul', { 'class': 'ideas' }, IDEAS.map(function (text, i) {
        var tick = el('input', { type: 'checkbox' });
        tick.checked = !!(notes.ticks && notes.ticks[i]);
        tick.addEventListener('change', function () { notes.ticks = notes.ticks || {}; notes.ticks[i] = tick.checked; keep(); });
        return el('li', {}, [el('label', {}, [tick, el('span', { text: text })])]);
      })), para('Missing one? Go back and add it in your own words.', 'soft')]);
    }
    if (notes.compared) showIdeas();
    var made = QUESTIONS.filter(function (q) { return notes.guesses[q[0]] !== undefined; });
    var said = el('p', { role: 'status', 'class': 'soft' });
    var link = location.origin + location.pathname + '?dna=' + seed;
    fill($('explain'), [el('div', { 'class': 'cols' }, [
      el('div', {}, [el('h2', { text: 'Explain it to a friend' }),
        el('label', { 'for': 'words', text: 'Cas9 has billions of letters to search. Why doesn’t it just read them all, and how does it avoid cutting the wrong thing?' }),
        box, el('div', { 'class': 'choices no-print' }, [check]), ideas]),
      el('div', {}, [el('h3', { text: 'What you guessed, and what you found' })].concat(
        made.length ? made.map(function (q) { return el('div', { 'class': 'entry' }, [el('p', {}, [el('strong', { text: q[1] })]), para('You guessed: ' + q[2][notes.guesses[q[0]]] + '.'), para('What you found: ' + outcome(q))]); })
          : [para('Nothing yet. Your guesses from the hunt and the 3D view will collect here.')]),
        [notes.words.why ? el('div', { 'class': 'entry' }, [el('p', {}, [el('strong', { text: 'On the safety catch, you wrote' })]), para(notes.words.why)]) : null,
          el('div', { 'class': 'row no-print', style: 'margin-top:1em' }, [
            button('Copy my notes', function () { copy(plainNotes(made), 'Notes copied.'); }), button('Print', function () { window.print(); }),
            button('Copy a link to my DNA', function () { copy(link, 'Link copied. Anyone who opens it gets the same boards as you.'); }),
            button('Clear my notes', function () { notes = { guesses: {}, words: {}, rounds: {} }; found = {}; step3d = 0; keep(); if (frameEl) { lookPage(); show3d('whole'); } explainPage(); })]), said,
          para('Your notes stay in this browser. Nothing is sent anywhere.', 'soft'), sources()])])]);
    function copy(text, done) {
      var fail = function () { said.textContent = 'Your browser blocked copying. Here it is: ' + text; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { said.textContent = done; }, fail); else fail();
    }
  }
  function plainNotes(made) {
    return ['The Search: my notes', ''].concat(made.map(function (q) { return q[1] + '\n  I guessed: ' + q[2][notes.guesses[q[0]]] + '\n  I found: ' + outcome(q); }),
      notes.words.why ? ['', 'On the safety catch: ' + notes.words.why] : [], ['', 'In my own words: ' + (notes.words.friend || '')]).join('\n');
  }
  function sources() {
    function link(text, url) { return el('a', { href: url, target: '_blank', rel: 'noopener', text: text }); }
    return el('details', {}, [el('summary', { text: 'What is real here, and what is simplified' }),
      para('Real: the guide’s 20 letters, the letters beside both matches, the 3D structure and every distance.'),
      para('Simplified: the time costs are invented. Real DNA has no marked places to tap; Cas9 bumps into it at random. It checks both strands. The chance of a match assumes random letters, and real genomes repeat themselves.'),
      el('p', {}, ['Structure: ', link('PDB 4UN3', 'https://www.rcsb.org/structure/4UN3'), ', ', link('Anders and colleagues, 2014', 'https://doi.org/10.1038/nature13579'),
        '. How Cas9 searches: ', link('Sternberg and colleagues, 2014', 'https://doi.org/10.1038/nature13011'),
        '. The parked blade: ', link('Dagdas and colleagues, 2017', 'https://doi.org/10.1126/sciadv.aao0027'),
        '. Versions that barely need a tag: ', link('Hibshman and colleagues, 2024', 'https://doi.org/10.1038/s41467-024-47830-3'), '.'])]);
  }

  // ---- tabs and start-up ---------------------------------------------------------------------------------------------

  function tab(name) {
    ['hunt', 'look', 'explain'].forEach(function (t) { $(t).hidden = t !== name; });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === name)); });
    if (name === 'hunt') layout();
    if (name === 'look') openLook();
    if (name === 'explain') explainPage();
    window.scrollTo(0, 0);
  }
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.addEventListener('click', function () { tab(b.dataset.tab); }); });

  found.grip = !!notes.grip;
  start(1);
  requestAnimationFrame(frame);
  var resizing;
  window.addEventListener('resize', function () { clearTimeout(resizing); resizing = setTimeout(function () { if (!$('hunt').hidden) layout(); }, 120); });
})();
