/* معركة الراب — 16+ رابور مغربي، مقطع 12 ثانية لكل واحد، جدول كأس العالم */
(() => {
  const EXCERPT = 12;
  const START_RATIO = 0.25;
  const START_MAX = 9;

  const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.6" height="14" rx="1.1"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.1"/></svg>';
  const HINT = 'اضغط زر التشغيل لتسمع مقطع كل واحد، وبعدها اختار اللي عجبك';

  const stage = document.getElementById('stage');
  const roundNameEl = document.getElementById('roundName');
  const matchCountEl = document.getElementById('matchCount');
  const railEl = document.getElementById('rail');
  const hintEl = document.getElementById('hint');
  const colsEl = document.getElementById('cols');
  const chartEl = document.getElementById('chart');
  const againBtn = document.getElementById('again');

  let artists = [];
  let rounds = [];            // rounds[r] = [{a,b,w}]
  let ri = 0, mi = 0;
  let cards = [];
  let picked = false;
  let audioUnlocked = false;
  let champ = null;
  let usedTracks = new Map(); // artist index -> tracks already heard this tournament

  /* ---------------- helpers ---------------- */

  const shuffle = arr => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  function setHint(t) { hintEl.textContent = t || HINT; }

  // one fixed clip per artist per matchup; a fresh one when he comes back later
  function pickMatchTrack(idx) {
    const a = artists[idx];
    if (!a || !a.tracks || !a.tracks.length) return null;
    let seen = usedTracks.get(idx);
    if (!seen) { seen = new Set(); usedTracks.set(idx, seen); }
    let pool = a.tracks.filter(t => !seen.has(t.p));
    if (!pool.length) { seen.clear(); pool = a.tracks.slice(); }
    const tr = pool[Math.floor(Math.random() * pool.length)];
    seen.add(tr.p);
    return tr;
  }

  function labelFor(ci) {
    const n = rounds[ci].length;
    if (n === 1) return ci === rounds.length - 1 ? 'النهائي' : 'تمهيدي';
    if (n === 2) return 'نصف النهائي';
    if (n === 4) return 'ربع النهائي';
    if (n === 8) return 'دور الـ16';
    return 'دور الـ' + n * 2;
  }

  /* ---------------- tournament ---------------- */

  function startTournament() {
    stopAll();
    picked = false; champ = null; usedTracks = new Map();
    ri = 0; mi = 0;
    const order = shuffle(artists.map((_, i) => i));
    if (order.length % 2 === 0) {
      const first = [];
      for (let i = 0; i < order.length; i += 2) first.push({ a: order[i], b: order[i + 1], w: null });
      rounds = [first];
    } else {
      const playin = { a: order[0], b: order[1], w: null };
      const rest = order.slice(2);
      const r1 = [{ a: null, b: rest[0], w: null }];
      for (let i = 1; i < rest.length; i += 2) r1.push({ a: rest[i], b: rest[i + 1], w: null });
      rounds = [[playin], r1];
    }
    while (rounds[rounds.length - 1].length > 1) {
      const prev = rounds[rounds.length - 1];
      const next = [];
      for (let i = 0; i < prev.length; i += 2) next.push({ a: null, b: null, w: null });
      rounds.push(next);
    }
    renderMatch();
  }

  function advance() {
    const cur = rounds[ri];
    if (mi + 1 < cur.length) { mi++; renderMatch(); return; }
    if (ri + 1 < rounds.length) { ri++; mi = 0; renderMatch(); return; }
    renderChampion(cur[0].w);
  }

  function choose(side) {
    if (picked) return;
    const m = rounds[ri][mi];
    if (m.a === null || m.b === null) return;
    picked = true;
    m.w = side === 0 ? m.a : m.b;
    if (ri + 1 < rounds.length) {
      const k = Math.floor(mi / 2), s2 = mi % 2;
      rounds[ri + 1][k][s2 === 0 ? 'a' : 'b'] = m.w;
    }
    stopAll();
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
    cards[side].el.card.classList.add('win');
    cards[1 - side].el.card.classList.add('lose');
    cards.forEach(c => { c.el.pick.disabled = true; });
    renderChart(true);
    setTimeout(advance, 720);
  }

  /* ---------------- cards + audio ---------------- */

  function stopCard(c) {
    if (!c) return;
    if (c.timer) { clearTimeout(c.timer); c.timer = null; }
    if (c.iv) { clearInterval(c.iv); c.iv = null; }
    if (c.audio) { try { c.audio.pause(); } catch (e) {} }
    c.playing = false;
    if (c.el) {
      c.el.card.classList.remove('playing');
      c.el.play.innerHTML = PLAY_SVG;
    }
  }
  function stopAll() { cards.forEach(stopCard); }

  function cardHTML(a, side) {
    return `<article class="fighter side-${side}" data-side="${side}">
      <div class="shot"><img class="photo" src="${a.photo}" alt="${a.name}" loading="eager" decoding="async"></div>
      <div class="meta"><h3 class="nm">${a.name}</h3><span class="tag">${a.tag || ''}</span></div>
      <div class="player">
        <button class="play" aria-label="سمّع المقطع">${PLAY_SVG}</button>
        <div class="tk"><span class="ttl">—</span><div class="bar"><i></i></div></div>
      </div>
      <button class="pick">هذا هو الفائز</button>
    </article>`;
  }

  function buildCard(side, idx, artist) {
    const card = stage.querySelector(`.fighter[data-side="${side}"]`);
    const c = {
      side, idx, artist, audio: null, track: null, playing: false, started: false,
      timer: null, iv: null, start: 0, tries: 0,
      el: {
        card,
        play: card.querySelector('.play'),
        ttl: card.querySelector('.ttl'),
        fill: card.querySelector('.bar i'),
        pick: card.querySelector('.pick')
      }
    };
    const tr = pickMatchTrack(idx);
    c.track = tr;
    if (tr) {
      c.el.ttl.textContent = tr.t;
      const au = new Audio();
      au.preload = 'auto';
      au.src = tr.p;
      au.style.display = 'none';
      card.appendChild(au);
      au.addEventListener('error', () => { if (c.tries < 3) retryTrack(c); });
      c.audio = au;
    } else {
      c.el.ttl.textContent = 'ما كاينش مقطع';
      c.el.play.disabled = true;
    }
    const img = card.querySelector('img.photo');
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    c.el.play.addEventListener('click', e => { e.stopPropagation(); togglePlay(c); });
    c.el.card.querySelector('.shot').addEventListener('click', () => togglePlay(c));
    c.el.pick.addEventListener('click', e => { e.stopPropagation(); choose(side); });
    return c;
  }

  function retryTrack(c) {
    const a = c.artist;
    if (!a || !a.tracks || !a.tracks.length) return;
    c.tries++;
    if (c.tries > 3) { c.el.ttl.textContent = 'تعذر التشغيل'; return; }
    const others = a.tracks.filter(t => !c.track || t.p !== c.track.p);
    if (!others.length) { c.el.ttl.textContent = 'تعذر التشغيل'; return; }
    const tr = others[Math.floor(Math.random() * others.length)];
    c.track = tr;
    c.el.ttl.textContent = tr.t;
    const wasPlaying = c.playing;
    if (c.audio) { try { c.audio.pause(); } catch (e) {} }
    const au = new Audio();
    au.preload = 'auto';
    au.src = tr.p;
    au.style.display = 'none';
    c.el.card.appendChild(au);
    au.addEventListener('error', () => { if (c.tries < 3) retryTrack(c); });
    c.audio = au;
    c.started = false;
    if (wasPlaying) { c.playing = false; togglePlay(c); }
  }

  function paintBar(c) {
    const au = c.audio;
    if (!au || !c.el) return;
    const pos = Math.max(0, au.currentTime - c.start);
    const pct = Math.min(100, (pos / EXCERPT) * 100);
    c.el.fill.style.width = pct.toFixed(1) + '%';
  }

  function pauseCard(c) {
    if (!c || !c.audio) return;
    try { c.audio.pause(); } catch (e) {}
    if (c.iv) { clearInterval(c.iv); c.iv = null; }
    c.playing = false;
    c.el.card.classList.remove('playing');
    c.el.play.innerHTML = PLAY_SVG;
    paintBar(c);
  }

  function togglePlay(c) {
    if (!c || !c.audio) return;
    audioUnlocked = true;
    if (c.playing) { pauseCard(c); return; }
    cards.forEach(o => { if (o !== c) pauseCard(o); });

    const au = c.audio;
    const begin = () => {
      const dur = isFinite(au.duration) && au.duration > 0 ? au.duration : 30;
      c.start = Math.min(START_MAX, Math.max(0, dur * START_RATIO));
      if (!c.started) {
        try { au.currentTime = c.start; } catch (e) {}
        c.started = true;
      } else if (au.currentTime >= c.start + EXCERPT - 0.2 || au.currentTime < c.start - 0.1) {
        try { au.currentTime = c.start; } catch (e) {}
      }
    };
    if (au.readyState >= 1) begin();
    else au.addEventListener('loadedmetadata', begin, { once: true });

    const p = au.play();
    if (p && p.catch) p.catch(() => { if (c.tries < 3) retryTrack(c); else setHint('تعذر التشغيل، جرّب مرة أخرى'); });

    c.playing = true;
    c.el.card.classList.add('playing');
    c.el.play.innerHTML = PAUSE_SVG;
    if (c.iv) clearInterval(c.iv);
    c.iv = setInterval(() => {
      paintBar(c);
      if (c.audio.currentTime >= c.start + EXCERPT) pauseCard(c);
    }, 110);
  }

  /* ---------------- matchup screen ---------------- */

  function renderMatch() {
    stopAll();
    const m = rounds[ri][mi];
    if (!m) { renderChampion(champ); return; }
    if (m.a === null || m.b === null) { advance(); return; }
    const A = artists[m.a], B = artists[m.b];

    roundNameEl.textContent = labelFor(ri);
    matchCountEl.textContent = 'المواجهة ' + (mi + 1) + ' من ' + rounds[ri].length;
    railEl.innerHTML = rounds[ri].map((mm, i) =>
      `<i class="${mm.w !== null ? 'done' : (i === mi ? 'now' : '')}"></i>`).join('');

    stage.innerHTML = `<section class="match">${cardHTML(A, 0)}<div class="vs">VS</div>${cardHTML(B, 1)}</section>`;

    cards = [buildCard(0, m.a, A), buildCard(1, m.b, B)];
    picked = false;
    setHint('');
    renderChart();

    if (audioUnlocked) setTimeout(() => { if (!picked) togglePlay(cards[0]); }, 320);
  }

  /* ---------------- bracket chart ---------------- */

  function connectors(n, isLast) {
    if (n === 1) return isLast ? '' : '<div class="stub stub-top"></div>';
    let out = '';
    for (let j = 0; j < n / 2; j++) {
      out += `<div class="merge" style="top:${((2 * j + 0.5) / n) * 100}%;height:${(1 / n) * 100}%"></div>`;
      out += `<div class="stub" style="top:${((2 * j + 1) / n) * 100}%"></div>`;
    }
    return out;
  }

  function renderChart(fresh) {
    colsEl.innerHTML = rounds.map((rnd, ci) => {
      const cells = rnd.map((m, k) => {
        const A = m.a === null ? null : artists[m.a];
        const B = m.b === null ? null : artists[m.b];
        const now = ci === ri && k === mi && !champ;
        const cls = 'mt' + (now ? ' now' : '') + (fresh && now ? ' fresh' : '');
        const rA = 'row a' + (m.w !== null ? (m.w === m.a ? ' win' : ' lose') : '');
        const rB = 'row b' + (m.w !== null ? (m.w === m.b ? ' win' : ' lose') : '');
        return `<div class="${cls}"><div class="${rA}">${A ? A.name : '—'}</div><div class="${rB}">${B ? B.name : '—'}</div></div>`;
      }).join('');
      const soloTop = rnd.length === 1 && ci < rounds.length - 1;
      return `<div class="col" data-ci="${ci}"><div class="clabel">${labelFor(ci)}</div>
        <div class="cbody${soloTop ? ' solo-top' : ''}">${ci > 0 ? connectors(rnd.length, ci === rounds.length - 1) : ''}${cells}</div></div>`;
    }).join('');

    const col = colsEl.querySelector(`.col[data-ci="${ri}"]`);
    if (col && chartEl) {
      const target = col.offsetLeft - (chartEl.clientWidth - col.offsetWidth) / 2;
      chartEl.scrollTo({ left: target, behavior: 'smooth' });
    }
  }

  /* ---------------- champion ---------------- */

  function renderChampion(idx) {
    stopAll();
    champ = idx;
    const a = artists[idx];
    const beaten = [];
    rounds.forEach(r => {
      r.forEach(m => { if (m.w === idx && m.a !== null && m.b !== null) beaten.push(artists[m.w === m.a ? m.b : m.a].name); });
    });
    roundNameEl.textContent = 'البطل';
    matchCountEl.textContent = 'كملات المعركة';
    railEl.innerHTML = rounds.map(() => '<i class="done"></i>').join('');

    stage.innerHTML = `
      <section class="champ">
        <svg class="crown" viewBox="0 0 64 44" aria-hidden="true"><defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3d6"/><stop offset=".55" stop-color="#e6bd6a"/><stop offset="1" stop-color="#a87c2c"/></linearGradient></defs><path d="M5 33 L11 10 L22 21 L32 5 L42 21 L53 10 L59 33 Z" fill="url(#cg)" stroke="#6d4f18" stroke-width="1.4" stroke-linejoin="round"/><rect x="5" y="34" width="54" height="5" rx="2.5" fill="#c79c47"/></svg>
        <div class="shot"><img src="${a.photo}" alt="${a.name}"></div>
        <div class="lbl">بطل معركة الراب</div>
        <h2>${a.name}</h2>
        <div class="path">${beaten.length ? 'داز على: <b>' + beaten.join(' ، ') + '</b>' : ''}</div>
        <div class="cta">
          <button class="pick" id="againTop">من جديد</button>
          <button class="ghost" id="seeBracket">شوف الجدول</button>
        </div>
      </section>`;

    const img = stage.querySelector('.champ img');
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    document.getElementById('againTop').addEventListener('click', startTournament);
    document.getElementById('seeBracket').addEventListener('click', () => {
      chartEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    setHint('بغيتي تجرب مرة أخرى؟ كل مرة ترتيب جديد، والمقاطع كتبدل.');
    renderChart();
  }

  /* ---------------- boot ---------------- */

  againBtn.addEventListener('click', startTournament);

  fetch('data.json', { cache: 'no-cache' })
    .then(r => r.json())
    .then(d => {
      artists = d.artists.filter(a => a.tracks && a.tracks.length);
      if (artists.length % 2) { /* odd is fine: play-in round */ }
      if (artists.length < 2) throw new Error('roster too small');
      // warm the photo cache
      artists.forEach(a => { const i = new Image(); i.src = a.photo; });
      startTournament();
    })
    .catch(err => {
      stage.innerHTML = '<p class="hint">تعذر تحميل البيانات. عاود الصفحة.</p>';
      console.error(err);
    });
})();
