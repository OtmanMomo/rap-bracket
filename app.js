/* معركة الراب — bracket of Moroccan rappers, 12-second previews */
(() => {
  const EXCERPT = 12;                 // seconds of each clip
  const START_RATIO = 0.25;           // skip the intro: start a quarter into the preview
  const START_MAX = 9;                // but never later than 9s

  const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.6" height="14" rx="1.1"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.1"/></svg>';

  const stage = document.getElementById('stage');
  const roundNameEl = document.getElementById('roundName');
  const matchCountEl = document.getElementById('matchCount');
  const railEl = document.getElementById('rail');
  const hintEl = document.getElementById('hint');
  const sheet = document.getElementById('sheet');
  const sheetBody = document.getElementById('sheetBody');

  let DATA = null;
  let artists = [];
  let rounds = [];          // rounds[r] = [{a:idx,b:idx,w:idx|null}]
  let ri = 0, mi = 0;
  let cards = [];
  let picked = false;
  let audioUnlocked = false;
  const used = new Map();   // artist name -> Set of used track indices

  /* ---------------- data ---------------- */

  const shuffle = arr => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  function pickTrack(artist) {
    const n = artist.tracks.length;
    if (!n) return null;
    let s = used.get(artist.name);
    if (!s || s.size >= n) { s = new Set(); used.set(artist.name, s); }
    let idx = Math.floor(Math.random() * n), guard = 0;
    while (s.has(idx) && guard++ < 80) idx = Math.floor(Math.random() * n);
    s.add(idx);
    return artist.tracks[idx];
  }

  /* ---------------- tournament ---------------- */

  function startTournament() {
    stopAll();
    picked = false;
    rounds = [];
    ri = 0; mi = 0;
    const order = shuffle(artists.map((_, i) => i));
    const first = [];
    for (let i = 0; i < order.length; i += 2) {
      first.push({ a: order[i], b: order[i + 1], w: null });
    }
    rounds.push(first);
    renderMatch();
  }

  const totalRounds = () => Math.round(Math.log2(artists.length));

  function roundLabel(matches) {
    const teams = matches * 2;
    if (teams >= 16) return 'دور الـ' + teams;
    if (teams === 8) return 'ربع النهائي';
    if (teams === 4) return 'نصف النهائي';
    if (teams === 2) return 'النهائي';
    return 'الدور الأول';
  }

  function advance() {
    const cur = rounds[ri];
    if (mi + 1 < cur.length) { mi++; renderMatch(); return; }
    const winners = cur.map(m => m.w);
    if (winners.length === 1) { renderChampion(winners[0]); return; }
    const next = [];
    for (let i = 0; i < winners.length; i += 2) next.push({ a: winners[i], b: winners[i + 1], w: null });
    rounds.push(next);
    ri++; mi = 0;
    renderMatch();
  }

  /* ---------------- audio ---------------- */

  function stopCard(c) {
    if (!c) return;
    if (c.timer) { clearTimeout(c.timer); c.timer = null; }
    if (c.iv) { clearInterval(c.iv); c.iv = null; }
    if (c.audio) { try { c.audio.pause(); } catch (e) {} }
    c.playing = false;
    if (c.el) {
      c.el.player.classList.remove('on');
      c.el.card.classList.remove('playing');
      c.el.play.innerHTML = PLAY_SVG;
      c.el.fill.style.width = '0%';
    }
  }

  function stopAll() { cards.forEach(stopCard); }

  function startTrack(c, tr, attempt) {
    attempt = attempt || 0;
    const a = c.audio || (c.audio = new Audio());
    if (!a.parentNode) { a.preload = 'auto'; a.style.display = 'none'; document.body.appendChild(a); }
    c.token = (c.token || 0) + 1;
    const token = c.token;

    a.onloadedmetadata = () => {
      if (token !== c.token) return;
      const dur = (isFinite(a.duration) && a.duration > 1) ? a.duration : 30;
      c.start = Math.min(Math.max(dur * START_RATIO, 2), START_MAX);
      try { a.currentTime = c.start; } catch (e) {}
      c.timer = setTimeout(() => stopCard(c), EXCERPT * 1000);
      startBar(c);
    };
    a.onerror = () => {
      if (token !== c.token) return;
      c.token++;
      if (attempt < 3) startTrack(c, pickTrack(c.artist), attempt + 1);
      else failCard(c);
    };

    c.track = tr;
    c.el.ttl.textContent = tr.t;
    a.src = tr.p;

    // called synchronously inside the tap so mobile browsers allow playback
    const p = a.play();
    if (p && p.then) {
      p.then(() => {
        if (token !== c.token) return;
        audioUnlocked = true;
        c.playing = true;
        c.el.player.classList.add('on');
        c.el.card.classList.add('playing');
        c.el.play.innerHTML = PAUSE_SVG;
        if (!c.iv) startBar(c);
      }).catch(err => {
        if (token !== c.token) return;
        if (err && err.name === 'AbortError') return;   // superseded by a newer load
        if (attempt < 3) { startTrack(c, pickTrack(c.artist), attempt + 1); }
        else { failCard(c); }
      });
    }
  }

  function failCard(c) {
    stopCard(c);
    c.el.ttl.textContent = 'تعذر التشغيل، جرّب مرة أخرى';
  }

  function startBar(c) {
    if (c.iv) clearInterval(c.iv);
    c.iv = setInterval(() => {
      if (!c.playing || !c.audio) return;
      const t = c.audio.currentTime - (c.start || 0);
      const pct = Math.max(0, Math.min(1, t / EXCERPT));
      c.el.fill.style.width = (pct * 100).toFixed(1) + '%';
    }, 120);
  }

  function togglePlay(c) {
    if (c.playing) { stopCard(c); return; }
    stopAll();
    const tr = pickTrack(c.artist);
    if (!tr) { c.el.ttl.textContent = 'ما كاينش مقطع'; return; }
    startTrack(c, tr, 0);
  }

  /* ---------------- render ---------------- */

  function cardHTML(a, side) {
    return `
      <div class="fighter" data-side="${side}">
        <div class="photoWrap">
          <div class="bgblur" style="background-image:url('${a.blur}')"></div>
          <img class="photo" src="${a.photo}" alt="${a.name}" draggable="false">
        </div>
        <div class="overlay">
          <div class="who">
            <h2 class="name">${a.name}</h2>
            <span class="chip">${a.tag}</span>
          </div>
          <div class="player">
            <button class="play" aria-label="سمّع المقطع">${PLAY_SVG}</button>
            <div class="tinfo"><div class="ttl">—</div><div class="bar"><i></i></div></div>
          </div>
          <button class="pick">هذا هو الفائز</button>
        </div>
      </div>`;
  }

  function renderMatch() {
    stopAll();
    const m = rounds[ri][mi];
    const A = artists[m.a], B = artists[m.b];

    roundNameEl.textContent = roundLabel(rounds[ri].length);
    matchCountEl.textContent = 'المواجهة ' + (mi + 1) + ' من ' + rounds[ri].length;

    railEl.innerHTML = rounds[ri].map((mm, i) =>
      `<i class="${mm.w !== null ? 'done' : (i === mi ? 'now' : '')}"></i>`).join('');

    stage.innerHTML = `<section class="match">${cardHTML(A, 0)}<div class="vs">VS</div>${cardHTML(B, 1)}</section>`;

    cards = [0, 1].map(side => {
      const card = stage.querySelector(`.fighter[data-side="${side}"]`);
      const artist = side === 0 ? A : B;
      const img = card.querySelector('img.photo');
      img.addEventListener('error', () => {
        if (img.dataset.step !== '1' && artist.photo2) { img.dataset.step = '1'; img.src = artist.photo2; }
        else { img.style.visibility = 'hidden'; }
      });
      const c = {
        artist, side, audio: null, playing: false, timer: null, iv: null, start: 0, track: null,
        el: {
          card,
          play: card.querySelector('.play'),
          player: card.querySelector('.player'),
          fill: card.querySelector('.bar i'),
          ttl: card.querySelector('.ttl'),
          pick: card.querySelector('.pick'),
          frame: card
        }
      };
      c.el.play.addEventListener('click', e => { e.stopPropagation(); togglePlay(c); });
      c.el.frame.addEventListener('click', () => togglePlay(c));
      c.el.pick.addEventListener('click', e => { e.stopPropagation(); choose(side); });
      return c;
    });

    hintEl.textContent = 'اضغط زر التشغيل لتسمع مقطع كل واحد، وبعدها اختار اللي عجبك';
    picked = false;

    if (audioUnlocked) setTimeout(() => { if (!picked) togglePlay(cards[0]); }, 320);
  }

  function choose(side) {
    if (picked) return;
    picked = true;
    const m = rounds[ri][mi];
    m.w = side === 0 ? m.a : m.b;
    stopAll();
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
    cards[side].el.card.classList.add('win');
    cards[1 - side].el.card.classList.add('lose');
    cards.forEach(c => { c.el.pick.disabled = true; });
    setTimeout(() => { advance(); }, 620);
  }

  function renderChampion(idx) {
    stopAll();
    const a = artists[idx];
    const beaten = [];
    rounds.forEach(r => {
      r.forEach(m => { if (m.w === idx) beaten.push(artists[m.w === m.a ? m.b : m.a].name); });
    });
    roundNameEl.textContent = 'البطل';
    matchCountEl.textContent = 'كملات المعركة';
    railEl.innerHTML = rounds.map(() => '<i class="done"></i>').join('');

    stage.innerHTML = `
      <section class="champ">
        <svg class="crown" viewBox="0 0 64 44" aria-hidden="true"><defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3d6"/><stop offset=".55" stop-color="#e6bd6a"/><stop offset="1" stop-color="#a87c2c"/></linearGradient></defs><path d="M5 33 L11 10 L22 21 L32 5 L42 21 L53 10 L59 33 Z" fill="url(#cg)" stroke="#6d4f18" stroke-width="1.4" stroke-linejoin="round"/><rect x="5" y="34" width="54" height="5" rx="2.5" fill="#c79c47"/></svg>
        <div class="photo"><img src="${a.photo}" alt="${a.name}"><div class="shade"></div></div>
        <div class="lbl">بطل معركة الراب</div>
        <h2>${a.name}</h2>
        <div class="path">${beaten.length ? 'داز على: <b>' + beaten.join(' ، ') + '</b>' : ''}</div>
        <div class="cta">
          <button class="pick" id="again" style="padding:12px 22px">من جديد</button>
          <button class="ghost" id="seeBracket" style="padding:12px 18px">شوف الجدول</button>
        </div>
      </section>`;

    const img = stage.querySelector('.champ img');
    img.addEventListener('error', () => { if (a.photo2) img.src = a.photo2; });
    document.getElementById('again').addEventListener('click', startTournament);
    document.getElementById('seeBracket').addEventListener('click', openSheet);
    hintEl.textContent = 'بغيتي تجرب مرة أخرى؟ كل مرة ترتيب ومقاطع جديدة.';
  }

  /* ---------------- bracket sheet ---------------- */

  function openSheet() {
    const total = totalRounds();
    let html = '';
    for (let r = 0; r < total; r++) {
      const label = r === total - 1 ? 'النهائي' : roundLabel(Math.pow(2, total - 1 - r));
      html += `<div class="rnd"><h4>${label}</h4>`;
      const rnd = rounds[r];
      if (!rnd) {
        html += `<div class="pair"><span class="pending">مازال ما تلعباتش</span></div>`;
      } else {
        rnd.forEach(m => {
          const A = artists[m.a].name, B = artists[m.b].name;
          const done = m.w !== null;
          const aWin = done && m.w === m.a, bWin = done && m.w === m.b;
          html += `<div class="pair">
            <span class="a ${aWin ? 'w' : ''}">${A}</span>
            <span class="x">${done ? 'ضد' : '—'}</span>
            <span class="b ${bWin ? 'w' : ''}">${B}</span>
          </div>`;
        });
      }
      html += `</div>`;
    }
    sheetBody.innerHTML = html;
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
  }

  function closeSheet() {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
  }

  document.getElementById('openBracket').addEventListener('click', openSheet);
  document.getElementById('closeBracket').addEventListener('click', closeSheet);
  sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
  document.getElementById('restart').addEventListener('click', () => {
    if (confirm('تبدأ من جديد بترتيب جديد؟')) startTournament();
  });

  /* ---------------- boot ---------------- */

  fetch('data.json', { cache: 'no-cache' })
    .then(r => r.json())
    .then(d => {
      DATA = d;
      artists = d.artists.filter(a => a.tracks && a.tracks.length);
      if (artists.length % 2) artists = artists.slice(0, artists.length - 1); // keep the bracket even
      if (artists.length < 4) throw new Error('roster too small');
      if (d.subtitle) document.getElementById('sub').textContent = d.subtitle;
      document.title = d.title || 'معركة الراب';
      startTournament();
    })
    .catch(err => {
      stage.innerHTML = '<p style="text-align:center;color:#8d8a84;font-size:13px">تعذر تحميل البيانات. حدّث الصفحة.</p>';
      console.error(err);
    });

  // keep the tab awake-ish while a clip plays is unnecessary; stop audio when hidden
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
})();
