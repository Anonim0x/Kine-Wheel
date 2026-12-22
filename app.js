(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  // Paleta CMYK: cian, magenta y amarillo (con variantes más profundas)
  const COLORS = ['#00d9f5', '#ff3ec8', '#ffe14d', '#00b3d6', '#e82bb5', '#ffc61a'];
  const STORAGE_KEY = 'rueda-sorteos-v1';
  const MAX_NAMES = 60;
  const MAX_WINNERS = 20;
  const DEMO_NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elena', 'Fran', 'Gabi', 'Hugo'];
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const els = {
    canvas: document.getElementById('wheel'),
    wrap: document.getElementById('wheelWrap'),
    spinBtn: document.getElementById('spinBtn'),
    spinLabel: document.getElementById('spinLabel'),
    shuffleBtn: document.getElementById('shuffleBtn'),
    addForm: document.getElementById('addForm'),
    nameInput: document.getElementById('nameInput'),
    nameList: document.getElementById('nameList'),
    countBadge: document.getElementById('countBadge'),
    emptyHint: document.getElementById('emptyHint'),
    clearBtn: document.getElementById('clearBtn'),
    accordion: document.getElementById('participantsAccordion'),
    participantsToggle: document.getElementById('participantsToggle'),
    participantsBody: document.getElementById('participantsBody'),
    bulkToggle: document.getElementById('bulkToggle'),
    bulkBox: document.getElementById('bulkBox'),
    bulkInput: document.getElementById('bulkInput'),
    bulkAdd: document.getElementById('bulkAdd'),
    bulkCancel: document.getElementById('bulkCancel'),
    removeWinner: document.getElementById('removeWinner'),
    winnersMinus: document.getElementById('winnersMinus'),
    winnersPlus: document.getElementById('winnersPlus'),
    winnersValue: document.getElementById('winnersValue'),
    winnersSub: document.getElementById('winnersSub'),
    roundBar: document.getElementById('roundBar'),
    roundBarText: document.getElementById('roundBarText'),
    resetRoundBtn: document.getElementById('resetRoundBtn'),
    historyList: document.getElementById('historyList'),
    clearHistory: document.getElementById('clearHistory'),
    soundBtn: document.getElementById('soundBtn'),
    modal: document.getElementById('modal'),
    modalEmoji: document.getElementById('modalEmoji'),
    modalEyebrow: document.getElementById('modalEyebrow'),
    placeChip: document.getElementById('placeChip'),
    winnerName: document.getElementById('winnerName'),
    modalNext: document.getElementById('modalNext'),
    podium: document.getElementById('podium'),
    againBtn: document.getElementById('againBtn'),
    closeModal: document.getElementById('closeModal'),
    toast: document.getElementById('toast'),
    confetti: document.getElementById('confetti'),
  };

  const ctx = els.canvas.getContext('2d');
  const cctx = els.confetti.getContext('2d');

  const state = {
    names: [],
    history: [],
    removeWinner: false,
    sound: true,
    panelOpen: false,
    winnersCount: 1,              // puestos definidos por el usuario para el sorteo
    // Sorteo en curso: puestos totales, ganadores ya anunciados (en orden de sorteo)
    // y una instantánea de la lista al iniciarlo para poder restaurarla tal cual
    round: { total: 1, drawn: [], order: null },
    spinning: false,
    rotation: 0,
    size: 0,
  };

  /* ---------- Persistencia ---------- */
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        names: state.names,
        history: state.history,
        removeWinner: state.removeWinner,
        sound: state.sound,
        panelOpen: state.panelOpen,
        winnersCount: state.winnersCount,
        round: { total: state.round.total, drawn: state.round.drawn, order: state.round.order },
      }));
    } catch (err) { /* almacenamiento no disponible */ }
  }

  function loadState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (err) { saved = null; }

    if (!saved || typeof saved !== 'object') {
      state.names = DEMO_NAMES.slice();
      persist();
      return;
    }
    if (Array.isArray(saved.names)) {
      state.names = saved.names
        .filter((n) => typeof n === 'string' && n.trim())
        .map((n) => n.slice(0, 40))
        .slice(0, MAX_NAMES);
    }
    if (Array.isArray(saved.history)) {
      state.history = saved.history
        .filter((h) => h && typeof h.name === 'string' && Number.isFinite(h.at))
        .slice(0, 40);
    }
    state.removeWinner = saved.removeWinner === true;
    state.sound = saved.sound !== false;
    state.panelOpen = saved.panelOpen === true;

    // Ganadores por sorteo y sorteo en curso
    const toInt = (v, min, max, fallback) => {
      const num = Math.floor(Number(v));
      return Number.isFinite(num) ? Math.max(min, Math.min(max, num)) : fallback;
    };
    state.winnersCount = toInt(saved.winnersCount, 1, MAX_WINNERS, 1);

    let total = toInt(saved.round && saved.round.total, 1, MAX_WINNERS, state.winnersCount);
    let drawn = saved.round && Array.isArray(saved.round.drawn)
      ? saved.round.drawn.filter((s) => typeof s === 'string' && s).slice(0, MAX_WINNERS)
      : [];
    if (drawn.length > total) drawn = drawn.slice(0, total);

    let order = saved.round && Array.isArray(saved.round.order)
      ? saved.round.order.filter((s) => typeof s === 'string' && s).map((s) => s.slice(0, 40)).slice(0, MAX_NAMES)
      : null;

    if (drawn.length === 0) {
      total = state.winnersCount;
      order = null;
    } else if (drawn.length >= total) {
      // Un sorteo que ya estaba completo se cierra al recargar
      if (!state.removeWinner && order) state.names = order.slice();
      drawn = [];
      total = state.winnersCount;
      order = null;
    } else {
      state.winnersCount = total;
      // Compatibilidad: si faltara la instantánea, reconstruye una aproximación
      if (!order || !order.length) order = state.names.concat(drawn).slice(0, MAX_NAMES);
    }

    state.round = { total, drawn, order };
    clampWinnersCount();
  }

  /* ---------- Sorteo por puestos (orden invertido) ---------- */
  function placeShort(p) {
    if (p === 1) return '1.er';
    if (p === 3) return '3.er';
    return p + '.º';
  }

  function placeLabel(p) {
    return placeShort(p) + ' puesto';
  }

  // Hay un sorteo comenzado (con al menos un ganador anunciado)
  function isRoundBusy() {
    return state.round.drawn.length > 0;
  }

  // Sorteo comenzado pero aún sin completar todos los puestos
  function isRoundActive() {
    return state.round.drawn.length > 0 && state.round.drawn.length < state.round.total;
  }

  function maxWinners() {
    return Math.max(1, Math.min(MAX_WINNERS, state.names.length));
  }

  function clampWinnersCount() {
    if (isRoundBusy()) return;
    const max = maxWinners();
    state.winnersCount = Math.max(1, Math.min(state.winnersCount, max));
    state.round.total = state.winnersCount;
  }

  // Restaura la lista tal como estaba al iniciar el sorteo en curso
  function restoreRoundOrder() {
    if (Array.isArray(state.round.order)) state.names = state.round.order.slice();
    state.round.order = null;
  }

  /* ---------- Acordeón ---------- */
  function setAccordion(open, save) {
    state.panelOpen = !!open;
    els.accordion.classList.toggle('is-open', state.panelOpen);
    els.participantsToggle.setAttribute('aria-expanded', String(state.panelOpen));
    els.participantsBody.inert = !state.panelOpen;
    if (save !== false) persist();
  }

  /* ---------- Utilidades ---------- */
  let toastTimer = 0;
  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('show'), 2200);
  }

  function formatTime(at) {
    const d = new Date(at);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString('es', { day: '2-digit', month: 'short' });
  }

  function wheelColor(i, n) {
    let c = COLORS[i % COLORS.length];
    // Evita que el último segmento comparta color con el primero
    if (n > 1 && i === n - 1 && c === COLORS[0]) c = COLORS[1];
    return c;
  }

  function indexAtPointer(rotation) {
    const n = state.names.length;
    if (!n) return 0;
    const seg = TAU / n;
    const a = (((-Math.PI / 2 - rotation) % TAU) + TAU) % TAU;
    return Math.floor(a / seg) % n;
  }

  function fitText(text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t + '…';
  }

  /* ---------- Audio ---------- */
  let audioCtx = null;

  function ensureAudio() {
    if (!state.sound) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { audioCtx = new AC(); } catch (err) { return null; }
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playTick(progress) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1050 + Math.random() * 300, now);
    const vol = 0.045 * (1 - Math.min(1, progress) * 0.5);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  function playFanfare() {
    const ac = ensureAudio();
    if (!ac) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = ac.currentTime + 0.02;
    notes.forEach((freq, i) => {
      const start = now + i * 0.12;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(start);
      osc.stop(start + 0.65);
    });
  }

  /* ---------- Confeti ---------- */
  const confetti = { list: [], raf: 0 };

  function sizeConfetti() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    els.confetti.width = Math.round(window.innerWidth * dpr);
    els.confetti.height = Math.round(window.innerHeight * dpr);
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function fireConfetti() {
    if (reduceMotion) return;
    const colors = ['#00d9f5', '#ff3ec8', '#ffe14d', '#7fe9ff', '#ff8fe0', '#fff3a6', '#ffffff'];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const count = Math.min(180, Math.round(w / 8));
    for (let i = 0; i < count; i++) {
      confetti.list.push({
        x: w / 2 + (Math.random() - 0.5) * w * 0.35,
        y: h * 0.42 + (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 13,
        vy: -Math.random() * 12 - 3,
        g: 0.34 + Math.random() * 0.16,
        drag: 0.988,
        size: 5 + Math.random() * 7,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 0.35,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: Math.random() < 0.3 ? 'circle' : 'rect',
        life: 0,
        ttl: 150 + Math.random() * 70,
      });
    }
    if (!confetti.raf) confetti.raf = window.requestAnimationFrame(confettiFrame);
  }

  function confettiFrame() {
    const list = confetti.list;
    const w = window.innerWidth;
    const h = window.innerHeight;
    cctx.clearRect(0, 0, w, h);

    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life++;

      if (p.life > p.ttl || p.y > h + 40) {
        list.splice(i, 1);
        continue;
      }

      const alpha = Math.max(0, Math.min(1, (p.ttl - p.life) / 30));
      cctx.save();
      cctx.globalAlpha = alpha;
      cctx.translate(p.x, p.y);
      cctx.rotate(p.rot);
      cctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        cctx.beginPath();
        cctx.arc(0, 0, p.size / 2, 0, TAU);
        cctx.fill();
      } else {
        cctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      }
      cctx.restore();
    }

    if (list.length) {
      confetti.raf = window.requestAnimationFrame(confettiFrame);
    } else {
      confetti.raf = 0;
      cctx.clearRect(0, 0, w, h);
    }
  }

  /* ---------- Render de listas ---------- */
  function renderNames() {
    const list = els.nameList;
    list.innerHTML = '';
    const total = state.names.length;
    const locked = state.spinning || isRoundBusy();

    state.names.forEach((name, index) => {
      const li = document.createElement('li');
      li.className = 'name-item';

      const dot = document.createElement('span');
      dot.className = 'dot';
      const color = wheelColor(index, total);
      dot.style.background = color;
      dot.style.boxShadow = '0 0 8px ' + color;

      const text = document.createElement('span');
      text.className = 'name-text';
      text.textContent = name;
      text.title = name;

      const btn = document.createElement('button');
      btn.className = 'remove';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Quitar a ' + name);
      btn.title = locked ? 'Sorteo en curso' : 'Quitar';
      btn.disabled = locked;
      btn.textContent = '✕';
      btn.addEventListener('click', () => removeName(index));

      li.append(dot, text, btn);
      list.appendChild(li);
    });

    els.countBadge.textContent = String(total);
    els.emptyHint.classList.toggle('hidden', total > 0);
    list.classList.toggle('hidden', total === 0);

    // Si no quedan participantes, abre el acordeón para poder agregar nombres
    if (total === 0 && !state.panelOpen) setAccordion(true);
  }

  function renderHistory() {
    const list = els.historyList;
    list.innerHTML = '';

    if (!state.history.length) {
      const li = document.createElement('li');
      li.className = 'history-empty';
      li.textContent = 'Todavía no hay ganadores.';
      list.appendChild(li);
      return;
    }

    state.history.slice(0, 20).forEach((entry, index) => {
      const li = document.createElement('li');
      li.className = 'history-item';

      const trophy = document.createElement('span');
      trophy.className = 'trophy';
      trophy.setAttribute('aria-hidden', 'true');
      trophy.textContent = index === 0 ? '🏆' : '🎖️';

      const name = document.createElement('span');
      name.className = 'history-name';
      name.textContent = entry.name;
      name.title = entry.name;

      const time = document.createElement('time');
      time.className = 'history-time';
      time.dateTime = new Date(entry.at).toISOString();
      time.textContent = formatTime(entry.at);

      li.append(trophy);

      // En sorteos de varios puestos, indica qué puesto obtuvo
      const entryTotal = Number.isFinite(entry.total) ? entry.total : 1;
      const entryPlace = Number.isFinite(entry.place) ? entry.place : 1;
      if (entryTotal > 1) {
        const placeEl = document.createElement('span');
        placeEl.className = 'history-place';
        placeEl.textContent = placeShort(entryPlace);
        placeEl.title = placeLabel(entryPlace);
        li.appendChild(placeEl);
      }

      li.append(name, time);
      list.appendChild(li);
    });
  }

  function updateWinnersUI(locked) {
    const active = isRoundActive();
    const max = maxWinners();

    els.winnersValue.textContent = String(state.winnersCount);
    els.winnersSub.textContent = state.winnersCount > 1
      ? 'Del último puesto al 1.er puesto'
      : 'Un ganador por sorteo';

    els.winnersMinus.disabled = locked || state.winnersCount <= 1;
    els.winnersPlus.disabled = locked || state.winnersCount >= max;
    els.winnersMinus.title = state.winnersCount <= 1 ? 'Mínimo 1 ganador' : 'Quitar un ganador';
    els.winnersPlus.title = state.winnersCount >= max
      ? 'Máximo ' + max + ' con los participantes actuales'
      : 'Agregar un ganador';

    els.roundBar.classList.toggle('hidden', !active);
    if (active) {
      const next = state.round.total - state.round.drawn.length;
      els.roundBarText.textContent = 'Sorteo en curso · ' + state.round.drawn.length + ' de ' +
        state.round.total + ' · siguiente: ' + placeShort(next);
    }
    els.resetRoundBtn.disabled = state.spinning;
  }

  function updateControls() {
    const n = state.names.length;
    const spinning = state.spinning;
    const roundBusy = isRoundBusy();
    const locked = spinning || roundBusy;

    const canSpin = !spinning && (roundBusy ? n >= 1 : n >= 2);
    els.spinBtn.disabled = !canSpin;
    els.spinBtn.classList.toggle('is-spinning', spinning);

    let label = 'Girar';
    if (spinning) {
      label = 'Girando…';
    } else if (state.round.total > 1 && (roundBusy || n >= 2)) {
      const nextPlace = roundBusy ? state.round.total - state.round.drawn.length : state.round.total;
      if (nextPlace >= 1) label = 'Girar · ' + placeShort(nextPlace);
    }
    els.spinLabel.textContent = label;

    els.shuffleBtn.disabled = locked || n < 2;
    els.clearBtn.disabled = locked || n === 0;
    els.nameInput.disabled = locked;
    els.bulkAdd.disabled = locked;
    els.bulkInput.disabled = locked;
    els.bulkCancel.disabled = locked;
    els.bulkToggle.disabled = locked;
    els.removeWinner.disabled = locked;
    els.clearHistory.disabled = locked;

    updateWinnersUI(locked);
  }

  /* ---------- Dibujo de la rueda ---------- */
  function drawHub(cx, cy, R, dim) {
    const hubR = Math.max(28, R * 0.17);

    // Anillo cian · magenta · amarillo alrededor del centro
    ctx.beginPath();
    ctx.arc(cx, cy, hubR + 5, 0, TAU);
    if (dim) {
      ctx.strokeStyle = 'rgba(255,255,255,.14)';
    } else if (typeof ctx.createConicGradient === 'function') {
      const ring = ctx.createConicGradient(-Math.PI / 2, cx, cy);
      ring.addColorStop(0, '#00d9f5');
      ring.addColorStop(1 / 3, '#ff3ec8');
      ring.addColorStop(2 / 3, '#ffe14d');
      ring.addColorStop(1, '#00d9f5');
      ctx.strokeStyle = ring;
    } else {
      ctx.strokeStyle = '#00d9f5';
    }
    ctx.lineWidth = 4;
    ctx.stroke();

    const g = ctx.createRadialGradient(cx - hubR * 0.4, cy - hubR * 0.5, hubR * 0.1, cx, cy, hubR);
    g.addColorStop(0, dim ? '#3a3a3d' : '#454548');
    g.addColorStop(1, dim ? '#222224' : '#18181a');
    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = dim ? 'rgba(255,255,255,.4)' : '#ffffff';
    ctx.font = '800 ' + Math.max(10, hubR * 0.32) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GIRAR', cx, cy + 1);
  }

  function drawPointer(cx, cy, R) {
    const tipY = cy - R + Math.max(16, R * 0.06);
    const baseY = cy - R - Math.max(8, R * 0.04);
    const halfW = Math.max(11, R * 0.055);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.5)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;

    ctx.beginPath();
    ctx.moveTo(cx, tipY);
    ctx.lineTo(cx - halfW, baseY);
    ctx.lineTo(cx + halfW, baseY);
    ctx.closePath();

    const g = ctx.createLinearGradient(0, baseY, 0, tipY);
    g.addColorStop(0, '#fffbe6');
    g.addColorStop(1, '#ffd91f');
    ctx.fillStyle = g;
    ctx.strokeStyle = g;
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  function drawWheel() {
    const size = state.size;
    if (!size) return;

    const cx = size / 2;
    const cy = size / 2;
    const R = size / 2 - Math.max(20, size * 0.045);
    ctx.clearRect(0, 0, size, size);

    // Aro exterior
    ctx.beginPath();
    ctx.arc(cx, cy, R + 4, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,.1)';
    ctx.lineWidth = Math.max(8, R * 0.05);
    ctx.stroke();

    const names = state.names;
    const n = names.length;

    if (!n) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.025)';
      ctx.fill();
      ctx.setLineDash([10, 12]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,.16)';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.font = '600 ' + Math.max(13, R * 0.06) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Agrega participantes', cx, cy + R * 0.45);
      drawHub(cx, cy, R, true);
      drawPointer(cx, cy, R);
      return;
    }

    const seg = TAU / n;

    // Porciones
    for (let i = 0; i < n; i++) {
      const start = state.rotation + i * seg;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, start, start + seg);
      ctx.closePath();
      ctx.fillStyle = wheelColor(i, n);
      ctx.fill();
      ctx.lineWidth = n > 34 ? 1 : 2;
      ctx.strokeStyle = 'rgba(20,18,26,.28)';
      ctx.stroke();
    }

    // Nombres
    const fontSize = Math.max(8.5, Math.min(22, R * 0.085, seg * R * 0.34));
    ctx.font = '700 ' + fontSize + 'px ' + FONT;
    ctx.fillStyle = '#14121a';
    ctx.textBaseline = 'middle';
    const maxW = R * 0.62;
    const textX = R - Math.max(16, R * 0.075);

    for (let i = 0; i < n; i++) {
      const mid = state.rotation + i * seg + seg / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(mid);
      ctx.textAlign = 'right';
      ctx.fillText(fitText(names[i], maxW), textX, 0);
      ctx.restore();
    }

    // Borde interior
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawHub(cx, cy, R, false);
    drawPointer(cx, cy, R);
  }

  function resizeCanvas() {
    const rect = els.wrap.getBoundingClientRect();
    const size = Math.min(rect.width, rect.height);
    if (!size) return;
    state.size = size;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    els.canvas.width = Math.round(size * dpr);
    els.canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawWheel();
  }

  /* ---------- Acciones sobre la lista ---------- */
  function refresh() {
    persist();
    renderNames();
    renderHistory();
    updateControls();
    drawWheel();
  }

  function warnLocked() {
    if (isRoundActive()) toast('Termina o reinicia el sorteo para editar la lista');
  }

  function addNames(raw) {
    if (state.spinning || isRoundBusy()) { warnLocked(); return 0; }
    const parts = String(raw)
      .split(/[\n,;]+/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!parts.length) return 0;

    let added = 0;
    let dupes = 0;

    for (const part of parts) {
      if (state.names.length >= MAX_NAMES) {
        toast('Máximo ' + MAX_NAMES + ' participantes');
        break;
      }
      const name = part.slice(0, 40);
      if (state.names.some((n) => n.toLowerCase() === name.toLowerCase())) {
        dupes++;
        continue;
      }
      state.names.push(name);
      added++;
    }

    if (dupes && !added) toast(dupes > 1 ? 'Esos nombres ya están en la lista' : 'Ese nombre ya está en la lista');
    else if (dupes) {
      toast(
        (added === 1 ? '1 agregado' : added + ' agregados') + ' · ' +
        (dupes === 1 ? '1 repetido omitido' : dupes + ' repetidos omitidos')
      );
    } else if (added > 1) toast(added + ' participantes agregados');

    if (added) {
      clampWinnersCount();
      persist();
      renderNames();
      updateControls();
      drawWheel();
    }
    return added;
  }

  function removeName(index) {
    if (state.spinning || isRoundBusy()) { warnLocked(); return; }
    if (index < 0 || index >= state.names.length) return;
    state.names.splice(index, 1);
    clampWinnersCount();
    persist();
    renderNames();
    updateControls();
    drawWheel();
  }

  function shuffleNames() {
    if (state.spinning || isRoundBusy() || state.names.length < 2) return;
    for (let i = state.names.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [state.names[i], state.names[j]] = [state.names[j], state.names[i]];
    }
    persist();
    renderNames();
    drawWheel();
    toast('Lista mezclada');
  }

  function clearNames() {
    if (state.spinning || isRoundBusy()) { warnLocked(); return; }
    if (!state.names.length) return;
    if (!window.confirm('¿Vaciar la lista de participantes?')) return;
    state.names = [];
    clampWinnersCount();
    persist();
    renderNames();
    updateControls();
    drawWheel();
  }

  function clearHistory() {
    if (state.spinning || isRoundBusy()) { warnLocked(); return; }
    if (!state.history.length) return;
    if (!window.confirm('¿Borrar el historial de ganadores?')) return;
    state.history = [];
    persist();
    renderHistory();
  }

  /* ---------- Cantidad de ganadores y control del sorteo ---------- */
  function changeWinners(delta) {
    if (state.spinning || isRoundBusy()) return;
    const next = state.winnersCount + delta;
    const max = maxWinners();
    if (next < 1) return;
    if (next > max) {
      toast(state.names.length <= 1
        ? 'Agrega más participantes para aumentar los ganadores'
        : 'Máximo ' + max + ' ganadores con ' + state.names.length + ' participantes');
      return;
    }
    state.winnersCount = next;
    state.round.total = next;
    persist();
    updateControls();
  }

  // Descarta el sorteo en curso: devuelve los ganadores parciales a la lista y limpia su historial
  function cancelRound() {
    if (state.spinning || !isRoundActive()) return;
    const partial = state.round.drawn.length;
    restoreRoundOrder();
    if (partial > 0) state.history.splice(0, partial);
    state.round.drawn = [];
    state.round.total = state.winnersCount;
    clampWinnersCount();
    persist();
    renderNames();
    renderHistory();
    updateControls();
    drawWheel();
    toast('Sorteo reiniciado');
  }

  // Cierra el sorteo cuando ya se anunciaron todos los puestos
  function finalizeRoundIfComplete() {
    if (state.round.drawn.length < state.round.total) return;
    // Si no se pidió quitar a los ganadores, la lista vuelve tal cual para el próximo sorteo
    if (state.removeWinner) state.round.order = null;
    else restoreRoundOrder();
    state.round.drawn = [];
    clampWinnersCount();
    persist();
    renderNames();
    renderHistory();
    updateControls();
    drawWheel();
  }

  /* ---------- Sorteo ---------- */
  function spin() {
    if (state.spinning) return;
    if (els.modal.classList.contains('open')) return;
    const n = state.names.length;
    const roundBusy = isRoundBusy();

    if (n === 0) {
      toast('Agrega participantes para girar');
      return;
    }
    if (!roundBusy && n < 2) {
      toast('Agrega al menos 2 participantes');
      return;
    }

    // Al comenzar un sorteo nuevo se fijan los puestos definidos por el usuario
    if (!roundBusy) {
      clampWinnersCount();
      state.round.drawn = [];
      state.round.total = state.winnersCount;
      state.round.order = state.names.slice();
    } else if (state.round.total - state.round.drawn.length > n) {
      // Seguridad: nunca se reparten más puestos de los participantes disponibles
      state.round.total = state.round.drawn.length + n;
    }

    ensureAudio();
    state.spinning = true;
    updateControls();
    renderNames(); // bloquea los botones de quitar mientras gira la rueda

    const seg = TAU / n;
    const winnerIndex = Math.floor(Math.random() * n);
    const segCenter = winnerIndex * seg + seg / 2;
    const jitter = (Math.random() - 0.5) * seg * 0.55;
    const desired = -Math.PI / 2 - segCenter + jitter;

    const start = state.rotation;
    const minTarget = start + TAU * (5 + Math.random() * 2.5);
    const target = desired + TAU * Math.ceil((minTarget - desired) / TAU);
    const duration = reduceMotion ? 900 : 4800 + Math.random() * 900;
    const t0 = performance.now();

    let lastIdx = indexAtPointer(start);
    let lastTickAt = 0;

    const frame = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - t, 3.4);
      state.rotation = start + (target - start) * eased;

      const idx = indexAtPointer(state.rotation);
      if (idx !== lastIdx) {
        lastIdx = idx;
        if (now - lastTickAt > 45) {
          lastTickAt = now;
          playTick(t);
        }
      }

      drawWheel();

      if (t < 1) {
        window.requestAnimationFrame(frame);
      } else {
        state.rotation = ((target % TAU) + TAU) % TAU;
        finishSpin(winnerIndex);
      }
    };

    window.requestAnimationFrame(frame);
  }

  function finishSpin(winnerIndex) {
    const winner = state.names[winnerIndex];
    if (typeof winner !== 'string') {
      state.spinning = false;
      updateControls();
      drawWheel();
      return;
    }

    state.spinning = false;

    // Orden invertido: el primer sorteo entrega el último puesto y el último, el 1.er puesto
    const total = state.round.total;
    const place = total - state.round.drawn.length;

    // El ganador sale de la rueda durante el sorteo para no repetirse
    state.names.splice(winnerIndex, 1);
    state.round.drawn.push(winner);
    state.history.unshift({ name: winner, at: Date.now(), place, total });
    state.history = state.history.slice(0, 40);

    const complete = state.round.drawn.length >= total;

    persist();
    renderNames();
    renderHistory();
    updateControls();
    drawWheel();

    playFanfare();
    fireConfetti();
    openModal(winner, { place, total, complete });
  }

  /* ---------- Modal ---------- */
  let modalMode = 'again'; // 'again' (un solo ganador) | 'next' (faltan puestos) | 'new' (sorteo completo)

  function buildPodium() {
    els.podium.innerHTML = '';
    // drawn está en orden de sorteo (último puesto primero); se invierte para mostrar del 1.º al último
    const winners = state.round.drawn.slice().reverse();
    winners.forEach((name, i) => {
      const place = i + 1;
      const li = document.createElement('li');

      const placeEl = document.createElement('span');
      placeEl.className = 'podium-place';
      placeEl.textContent = placeShort(place);
      placeEl.title = placeLabel(place);

      const nameEl = document.createElement('span');
      nameEl.className = 'podium-name';
      nameEl.textContent = name;
      nameEl.title = name;

      li.append(placeEl, nameEl);
      if (place === 1) {
        const trophy = document.createElement('span');
        trophy.className = 'podium-trophy';
        trophy.setAttribute('aria-hidden', 'true');
        trophy.textContent = '🏆';
        li.appendChild(trophy);
      }
      els.podium.appendChild(li);
    });
  }

  function openModal(name, info) {
    const multi = info.total > 1;
    modalMode = info.complete ? (multi ? 'new' : 'again') : 'next';

    els.modalEmoji.textContent = info.complete && multi ? '🏆' : '🎉';
    els.modalEyebrow.textContent = info.complete && multi ? '¡Tenemos campeón!' : '¡Tenemos ganador!';

    if (multi) {
      els.placeChip.textContent = placeLabel(info.place);
      els.placeChip.classList.remove('hidden');
      els.placeChip.classList.toggle('is-first', info.complete);
    } else {
      els.placeChip.classList.add('hidden');
    }

    els.winnerName.textContent = name;

    if (modalMode === 'next') {
      els.modalNext.textContent = 'Siguiente: ' + placeLabel(info.place - 1);
      els.modalNext.classList.remove('hidden');
    } else {
      els.modalNext.classList.add('hidden');
    }

    if (info.complete && multi) {
      buildPodium();
      els.podium.classList.remove('hidden');
    } else {
      els.podium.classList.add('hidden');
      els.podium.innerHTML = '';
    }

    els.againBtn.textContent = modalMode === 'next'
      ? 'Siguiente ganador'
      : modalMode === 'new' ? 'Nuevo sorteo' : 'Girar otra vez';

    els.modal.classList.add('open');
    els.modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    window.setTimeout(() => els.againBtn.focus({ preventScroll: true }), 120);
  }

  function closeModal() {
    if (!els.modal.classList.contains('open')) return;
    els.modal.classList.remove('open');
    els.modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    // Al cerrar el resultado del último puesto se cierra el sorteo (y se restaura la lista si toca)
    if (!state.spinning) finalizeRoundIfComplete();
    if (!els.spinBtn.disabled) els.spinBtn.focus({ preventScroll: true });
  }

  /* ---------- Eventos ---------- */
  function showBulk() {
    els.bulkBox.classList.remove('hidden');
    els.bulkInput.focus();
  }

  function hideBulk() {
    els.bulkBox.classList.add('hidden');
  }

  function onKeyDown(e) {
    const target = e.target;
    const typing = target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    if (e.key === 'Escape') {
      if (els.modal.classList.contains('open')) closeModal();
      else if (!els.bulkBox.classList.contains('hidden')) hideBulk();
      return;
    }

    // Sobre un control (botón, enlace, selector…) Space/Enter hacen su acción nativa
    const onControl = target instanceof HTMLElement && target.closest('button, a, select');
    if (typing || onControl) return;

    if (e.code === 'Space' && !els.modal.classList.contains('open')) {
      e.preventDefault();
      spin();
    }
  }

  function bindEvents() {
    els.participantsToggle.addEventListener('click', () => {
      setAccordion(!state.panelOpen);
    });

    els.addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (state.spinning) return;
      const added = addNames(els.nameInput.value);
      if (added > 0) {
        els.nameInput.value = '';
        els.nameInput.focus();
      }
    });

    els.bulkToggle.addEventListener('click', () => {
      if (els.bulkBox.classList.contains('hidden')) showBulk();
      else hideBulk();
    });

    els.bulkCancel.addEventListener('click', hideBulk);

    els.bulkAdd.addEventListener('click', () => {
      if (state.spinning) return;
      const added = addNames(els.bulkInput.value);
      if (added > 0) {
        els.bulkInput.value = '';
        hideBulk();
      }
    });

    els.spinBtn.addEventListener('click', spin);
    els.canvas.addEventListener('click', spin);
    els.shuffleBtn.addEventListener('click', shuffleNames);
    els.clearBtn.addEventListener('click', clearNames);
    els.clearHistory.addEventListener('click', clearHistory);

    els.winnersMinus.addEventListener('click', () => changeWinners(-1));
    els.winnersPlus.addEventListener('click', () => changeWinners(1));
    els.resetRoundBtn.addEventListener('click', cancelRound);

    els.removeWinner.addEventListener('change', () => {
      state.removeWinner = els.removeWinner.checked;
      persist();
    });

    els.soundBtn.addEventListener('click', () => {
      state.sound = !state.sound;
      els.soundBtn.setAttribute('aria-pressed', String(state.sound));
      els.soundBtn.textContent = state.sound ? '🔊' : '🔇';
      els.soundBtn.title = state.sound ? 'Silenciar sonido' : 'Activar sonido';
      persist();
      if (state.sound) {
        ensureAudio();
        playTick(0);
      }
    });

    els.againBtn.addEventListener('click', () => {
      const mode = modalMode;
      closeModal();
      // 'next' y 'again' giran de nuevo; 'new' solo cierra el sorteo completo
      if (mode !== 'new') window.setTimeout(spin, 220);
    });
    els.closeModal.addEventListener('click', closeModal);
    els.modal.addEventListener('click', (e) => {
      if (e.target === els.modal) closeModal();
    });

    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', () => {
      sizeConfetti();
      resizeCanvas();
    });

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => resizeCanvas());
      ro.observe(els.wrap);
    }
  }

  /* ---------- Inicio ---------- */
  function init() {
    loadState();

    els.removeWinner.checked = state.removeWinner;
    els.soundBtn.setAttribute('aria-pressed', String(state.sound));
    els.soundBtn.textContent = state.sound ? '🔊' : '🔇';
    els.soundBtn.title = state.sound ? 'Silenciar sonido' : 'Activar sonido';

    sizeConfetti();
    renderNames();
    renderHistory();
    updateControls();
    bindEvents();
    setAccordion(state.panelOpen, false);
    resizeCanvas();
  }

  init();
})();
