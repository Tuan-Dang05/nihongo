/* ============================================================
   Sensei — Luyện viết & Hán tự (add-on cho Nihongo Travel)
   - Luyện viết bảng chữ cái (Hiragana / Katakana) theo thứ tự nét
   - Luyện viết lại từ vựng (500 từ) + kiểu "nhìn nghĩa viết lại"
   - Học Hán tự cơ bản: 100 chữ N5, 20 bài, âm Hán Việt, nét, ví dụ
   ============================================================ */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var LS_KEY = 'sensei-progress-v1';
  var OUR_ROUTES = ['write', 'kanji'];
  var GROUP_LABEL = {
    seion: 'Cơ bản',
    dakuten: 'Dakuten ゛',
    handakuten: 'Handakuten ゜',
    yoon: 'Âm ghép',
    small: 'Chữ nhỏ'
  };

  /* ---------------- utilities ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function raf2() { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); }

  /* ---------------- icons ---------------- */
  var IC = {
    back: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    reset: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
    navWrite: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    navKanji: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>'
  };

  /* ---------------- progress ---------------- */
  function loadProgress() {
    try {
      var p = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      return { kana: p.kana || {}, vocab: p.vocab || {}, kanji: p.kanji || {} };
    } catch (e) { return { kana: {}, vocab: {}, kanji: {} }; }
  }
  var progress = loadProgress();
  function saveProgress() { try { localStorage.setItem(LS_KEY, JSON.stringify(progress)); } catch (e) {} }

  function practiceKey(kind, item) {
    if (kind === 'vocab' && item.word) return String(item.word.id);
    return item.chars[0];
  }
  function practiceRecord(kind, item) {
    var key = practiceKey(kind, item);
    var bucket = progress[kind] || (progress[kind] = {});
    var raw = bucket[key];
    if (raw && typeof raw === 'object') {
      // Các phiên bản trước yêu cầu 10–20 lần cho mỗi chữ, khiến người học
      // bị quay lại cùng một chữ dù đã viết đúng. Một lần đúng là đủ để
      // hoàn thành chữ trong phiên luyện viết hiện tại.
      if (raw.target !== 1) {
        raw.target = 1;
        if (raw.correct > 1) raw.correct = 1;
        saveProgress();
      }
      return raw;
    }
    // Old boolean/1 progress remains completed for backward compatibility.
    if (raw) return { correct: 1, fails: 0, attempts: 1, target: 1, legacy: true };
    return { correct: 0, fails: 0, attempts: 0, target: 1 };
  }
  function practiceComplete(kind, item) {
    var r = practiceRecord(kind, item);
    return r.correct >= r.target;
  }
  function practicePercent(kind, item) {
    var r = practiceRecord(kind, item);
    return Math.min(100, Math.round(r.correct / r.target * 100));
  }

  /* ---------------- state ---------------- */
  var S = {
    data: null,
    kvg: null,
    dataPromise: null,
    route: null,
    view: null,
    session: null,
    prevView: null,
    board: null
  };

  /* ---------------- sound ---------------- */
  var actx = null;
  function tone(freq, dur, type, gain, delay) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = actx || new AC();
      if (actx.state === 'suspended') actx.resume();
      var t0 = actx.currentTime + (delay || 0);
      var o = actx.createOscillator();
      var g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain || 0.04, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  function ding(kind) {
    if (kind === 'tick') tone(620, 0.07, 'sine', 0.025);
    else if (kind === 'ok') { tone(660, 0.11, 'sine', 0.045); tone(880, 0.18, 'sine', 0.045, 0.085); }
    else if (kind === 'bad') tone(150, 0.18, 'sine', 0.045);
    else if (kind === 'win') { tone(523, 0.12, 'sine', 0.05); tone(659, 0.12, 'sine', 0.05, .1); tone(784, 0.2, 'sine', 0.05, .2); }
  }

  /* ---------------- speech ---------------- */
  function speak(text, btn) {
    if (!text || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = 0.82;
      if (btn) {
        btn.classList.add('playing');
        u.onend = function () { btn.classList.remove('playing'); };
        u.onerror = function () { btn.classList.remove('playing'); };
      }
      window.speechSynthesis.speak(u);
    } catch (e) { if (btn) btn.classList.remove('playing'); }
  }

  /* ---------------- data ---------------- */
  function ensureData() {
    if (S.data && S.kvg) return Promise.resolve();
    if (S.dataPromise) return S.dataPromise;
    S.dataPromise = Promise.all([
      fetch('/assets/sensei-data.json?v=20261224').then(function (r) { return r.json(); }),
      fetch('/assets/sensei-kvg.json?v=20261224').then(function (r) { return r.json(); })
    ]).then(function (res) {
      S.data = res[0];
      S.kvg = res[1];
      // ー (trường âm) — nếu chưa có thì dùng nét ngang đơn giản
      if (!S.kvg['ー']) S.kvg['ー'] = ['M18,56 C38,53 66,51 91,52'];
    }).catch(function (err) {
      S.dataPromise = null;
      throw err;
    });
    return S.dataPromise;
  }

  /* ============================================================
     TRACE BOARD — bảng viết nét
     ============================================================ */
  function TraceBoard(host, paths, opts) {
    this.host = host;
    this.paths = paths || [];
    this.opts = opts || {};
    this.idx = 0;
    this.busy = false;
    this.drawing = false;
    this.pointerId = null;
    this.pts = [];
    this._cache = {};
    this._raf = null;
    this._build();
  }

  TraceBoard.prototype._build = function () {
    var self = this;
    this.host.innerHTML = '';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 109 109');
    svg.setAttribute('class', 'tb-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Bảng viết nét');

    var gGhost = document.createElementNS(NS, 'g');
    var gDone = document.createElementNS(NS, 'g');
    var gHint = document.createElementNS(NS, 'g');
    var gUser = document.createElementNS(NS, 'g');
    gGhost.setAttribute('class', 'tb-ghosts');
    gDone.setAttribute('class', 'tb-dones');
    gHint.setAttribute('class', 'tb-hints');
    gUser.setAttribute('class', 'tb-users');
    svg.appendChild(gGhost); svg.appendChild(gDone); svg.appendChild(gHint); svg.appendChild(gUser);

    this.svg = svg;
    this.gGhost = gGhost; this.gDone = gDone; this.gHint = gHint; this.gUser = gUser;

    this.ghosts = this.paths.map(function (d) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', 'tb-ghost');
      gGhost.appendChild(p);
      return p;
    });

    this.hintPath = document.createElementNS(NS, 'path');
    this.hintPath.setAttribute('class', 'tb-hint');
    this.startRing = document.createElementNS(NS, 'circle');
    this.startRing.setAttribute('class', 'tb-start-ring');
    this.startRing.setAttribute('r', '4.6');
    this.startDot = document.createElementNS(NS, 'circle');
    this.startDot.setAttribute('class', 'tb-start');
    this.startDot.setAttribute('r', '4.8');
    this.startNum = document.createElementNS(NS, 'text');
    this.startNum.setAttribute('class', 'tb-start-num');
    this.moveDot = document.createElementNS(NS, 'circle');
    this.moveDot.setAttribute('class', 'tb-dot');
    this.moveDot.setAttribute('r', '2.6');
    gHint.appendChild(this.hintPath);
    gHint.appendChild(this.startRing);
    gHint.appendChild(this.startDot);
    gHint.appendChild(this.startNum);
    gHint.appendChild(this.moveDot);

    this.userPath = document.createElementNS(NS, 'path');
    this.userPath.setAttribute('class', 'tb-user');
    gUser.appendChild(this.userPath);

    this.host.appendChild(svg);

    this._onDown = this._onDown.bind(this);
    this._onMove = this._onMove.bind(this);
    this._onUp = this._onUp.bind(this);
    // Pointer Events là luồng chính; pointerrawupdate giúp bút/ngón tay cập nhật mượt
    // hơn trên một số trình duyệt di động. _onMove tự lọc điểm trùng.
    svg.addEventListener('pointerdown', this._onDown);
    svg.addEventListener('pointermove', this._onMove);
    if ('onpointerrawupdate' in window) svg.addEventListener('pointerrawupdate', this._onMove);
    svg.addEventListener('pointerup', this._onUp);
    svg.addEventListener('pointercancel', this._onUp);
    svg.addEventListener('lostpointercapture', this._onUp); 
    svg.style.touchAction = 'none';

    this._showCurrent();
    if (this.opts.showGuide === false) {
      this.gGhost.style.display = 'none';
      this.gHint.style.display = 'none';
    }
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  };

  TraceBoard.prototype.destroy = function () {
    if (this._raf) cancelAnimationFrame(this._raf);
    this.host.innerHTML = '';
  };

  TraceBoard.prototype._samples = function (i) {
    if (this._cache[i]) return this._cache[i];
    var p = this.ghosts[i];
    var L = p.getTotalLength();
    var n = 44;
    var arr = [];
    for (var k = 0; k < n; k++) {
      var q = p.getPointAtLength(L * k / (n - 1));
      arr.push({ x: q.x, y: q.y });
    }
    this._cache[i] = { pts: arr, len: L };
    return this._cache[i];
  };

  TraceBoard.prototype.setGuide = function (enabled) {
    this.opts.showGuide = enabled !== false;
    this.gGhost.style.display = this.opts.showGuide ? '' : 'none';
    this.gHint.style.display = this.opts.showGuide ? '' : 'none';
    this._showCurrent();
  };

  TraceBoard.prototype._showCurrent = function () {
    if (this.idx >= this.paths.length) {
      this.gHint.style.display = 'none';
      return;
    }
    if (this.opts.showGuide === false) {
      this.gHint.style.display = 'none';
      return;
    }
    this.gHint.style.display = '';
    var d = this.paths[this.idx];
    this.hintPath.setAttribute('d', d);
    var p = this.ghosts[this.idx];
    var L = p.getTotalLength();
    this._L = L;
    var a = p.getPointAtLength(0);
    this.startDot.setAttribute('cx', a.x); this.startDot.setAttribute('cy', a.y);
    this.startRing.setAttribute('cx', a.x); this.startRing.setAttribute('cy', a.y);
    this.startNum.setAttribute('x', a.x); this.startNum.setAttribute('y', a.y);
    this.startNum.textContent = String(this.idx + 1);
    this.moveDot.setAttribute('cx', a.x); this.moveDot.setAttribute('cy', a.y);
  };

  TraceBoard.prototype._loop = function (t) {
    this._raf = requestAnimationFrame(this._loop);
    if (!this._L || this.idx >= this.paths.length || this.busy) return;
    var dur = 1500;
    var k = ((t || 0) % dur) / dur;
    var p = this.ghosts[this.idx];
    try {
      var q = p.getPointAtLength(this._L * k);
      this.moveDot.setAttribute('cx', q.x);
      this.moveDot.setAttribute('cy', q.y);
    } catch (e) {}
  };

  TraceBoard.prototype._coords = function (e) {
    var r = this.svg.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * 109,
      y: (e.clientY - r.top) / r.height * 109
    };
  };

  TraceBoard.prototype._onDown = function (e) {
    if (this.busy || this.idx >= this.paths.length) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this.drawing = true;
    this.pointerId = e.pointerId;
    try { this.svg.setPointerCapture(e.pointerId); } catch (err) {}
    var p = this._coords(e);
    this.pts = [p];
    this.userPath.setAttribute('class', 'tb-user');
    this.userPath.setAttribute('d', 'M ' + p.x.toFixed(1) + ' ' + p.y.toFixed(1));
    if (this.opts.onStart) this.opts.onStart();
  };

  TraceBoard.prototype._renderUserStroke = function () {
    if (!this.pts.length) return;
    var d = 'M ' + this.pts[0].x.toFixed(1) + ' ' + this.pts[0].y.toFixed(1);
    for (var i = 1; i < this.pts.length; i++) {
      d += ' L ' + this.pts[i].x.toFixed(1) + ' ' + this.pts[i].y.toFixed(1);
    }
    this.userPath.setAttribute('d', d);
  };

  TraceBoard.prototype._onMove = function (e) {
    if (!this.drawing || e.pointerId !== this.pointerId) return;
    e.preventDefault();
    // Coalesced events prevent a fast finger/stylus movement from losing points.
    var events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    for (var k = 0; k < events.length; k++) {
      var p = this._coords(events[k]);
      var last = this.pts[this.pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 0.35) this.pts.push(p);
    }
    this._renderUserStroke();
  };

  TraceBoard.prototype._onUp = function (e) {
    if (!this.drawing || e.pointerId !== this.pointerId) return;
    e.preventDefault();
    var end = this._coords(e);
    var last = this.pts[this.pts.length - 1];
    if (!last || Math.hypot(end.x - last.x, end.y - last.y) >= 0.35) this.pts.push(end);
    this._renderUserStroke();
    this.drawing = false;
    try { this.svg.releasePointerCapture(e.pointerId); } catch (err) {}
    var pts = this.pts;
    if (pts.length < 2) { this._fail('Viết một nét liền thôi nhé'); return; }

    var s = this._samples(this.idx);
    var TOL = 8;
    var cover = 0;
    for (var i = 0; i < s.pts.length; i++) {
      var best = 1e9;
      for (var j = 0; j < pts.length; j++) {
        var dx = pts[j].x - s.pts[i].x, dy = pts[j].y - s.pts[i].y;
        var dd = dx * dx + dy * dy;
        if (dd < best) best = dd;
      }
      if (best <= TOL * TOL) cover++;
    }
    cover /= s.pts.length;
    var a0 = s.pts[0], b0 = s.pts[s.pts.length - 1];
    var sd = Math.hypot(pts[0].x - a0.x, pts[0].y - a0.y);
    var ed = Math.hypot(pts[pts.length - 1].x - b0.x, pts[pts.length - 1].y - b0.y);

    if (cover >= 0.78 && sd <= 16 && ed <= 19) {
      this._pass();
    } else {
      var msg;
      if (sd > 16) msg = 'Bắt đầu từ chấm đỏ nhé';
      else if (cover < 0.78) msg = 'Chưa đúng nét này — đi theo đường mờ nhé';
      else msg = 'Kéo hết nét tới cuối mũi đi';
      this._fail(msg);
    }
  };

  TraceBoard.prototype._pass = function () {
    var d = this.paths[this.idx];
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('class', 'tb-done');
    this.gDone.appendChild(p);
    if (this.ghosts[this.idx]) this.ghosts[this.idx].classList.add('hide');
    this.userPath.setAttribute('d', '');
    this.idx++;
    this.svg.classList.remove('pop');
    void this.svg.offsetWidth;
    this.svg.classList.add('pop');
    if (this.opts.onStroke) this.opts.onStroke(this.idx - 1);
    if (this.idx >= this.paths.length) {
      this.gHint.style.display = 'none';
      if (this.opts.onDone) this.opts.onDone();
    } else {
      this._showCurrent();
      if (this.opts.onAdvance) this.opts.onAdvance(this.idx, this.paths.length);
    }
  };

  TraceBoard.prototype._fail = function (msg) {
    var self = this;
    this.userPath.setAttribute('class', 'tb-user bad');
    this.svg.classList.remove('shake');
    void this.svg.offsetWidth;
    this.svg.classList.add('shake');
    if (this.opts.onFail) this.opts.onFail(msg);
    clearTimeout(this._failTimer);
    this._failTimer = setTimeout(function () {
      self.userPath.setAttribute('d', '');
      self.userPath.setAttribute('class', 'tb-user');
    }, 320);
  };

  TraceBoard.prototype.reset = function () {
    this.drawing = false;
    this.pts = [];
    this.userPath.setAttribute('d', '');
    this.userPath.setAttribute('class', 'tb-user');
    if (this.opts.onStart) this.opts.onStart();
  };

  TraceBoard.prototype.clearAll = function () {
    this.gDone.innerHTML = '';
    this.ghosts.forEach(function (g) { g.classList.remove('hide'); });
    this.idx = 0;
    this.reset();
    this._showCurrent();
    if (this.opts.onStroke) this.opts.onStroke(-1);
  };

  TraceBoard.prototype.demo = function () {
    var self = this;
    if (this.busy) return;
    this.busy = true;
    this.drawing = false;
    this.userPath.setAttribute('d', '');
    this.gDone.innerHTML = '';
    this.ghosts.forEach(function (g) { g.classList.remove('hide'); });
    this.gHint.style.display = 'none';
    this.idx = 0;

    return (function run() {
      var i = 0;
      function next() {
        if (i >= self.paths.length) {
          setTimeout(function () {
            self.gDone.innerHTML = '';
            self.ghosts.forEach(function (g) { g.classList.remove('hide'); });
            self.idx = 0;
            self.gHint.style.display = '';
            self._showCurrent();
            self.busy = false;
            if (self.opts.onStroke) self.opts.onStroke(-1);
            if (self.opts.onDemoEnd) self.opts.onDemoEnd();
          }, 420);
          return;
        }
        var d = self.paths[i];
        var ghost = self.ghosts[i];
        var L = 100;
        try { L = ghost.getTotalLength(); } catch (e) {}
        var p = document.createElementNS(NS, 'path');
        p.setAttribute('d', d);
        p.setAttribute('class', 'tb-done');
        p.style.strokeDasharray = L + ' ' + L;
        p.style.strokeDashoffset = L;
        self.gDone.appendChild(p);
        requestAnimationFrame(function () {
          p.style.transition = 'stroke-dashoffset .5s linear';
          p.style.strokeDashoffset = 0;
        });
        i++;
        setTimeout(next, 560);
      }
      next();
    })();
  };

  /* ============================================================
     OVERLAY / NAV / ROUTING
     ============================================================ */
  var overlay = null;
  var viewEl = null;
  var toastEl = null;
  var toastTimer = null;

  function injectOverlay() {
    if (document.getElementById('sensei')) { overlay = document.getElementById('sensei'); return; }
    overlay = document.createElement('div');
    overlay.id = 'sensei';
    var wrap = document.createElement('div');
    wrap.className = 's-wrap';
    viewEl = document.createElement('div');
    viewEl.id = 'sensei-view';
    wrap.appendChild(viewEl);
    overlay.appendChild(wrap);
    document.body.appendChild(overlay);

    toastEl = document.createElement('div');
    toastEl.className = 'ses-toast';
    document.body.appendChild(toastEl);

    overlay.addEventListener('click', onOverlayClick);
  }

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1100);
  }

  function injectNav() {
    var desk = $('nav[aria-label="Điều hướng chính"]');
    if (desk && !$('.sensei-nlink', desk)) {
      var kanaLink = $all('a, button', desk).filter(function (el) {
        var h = el.getAttribute('href') || '';
        return h === '#/kana' || h === '#kana' || (el.textContent || '').indexOf('Bảng chữ cái') >= 0;
      })[0];
      function mk(href, label, jp, icon) {
        var a = document.createElement('a');
        a.setAttribute('href', href);
        a.className = 'nav-item tap sensei-nlink';
        a.innerHTML = icon + '<span class="flex-1">' + label + '</span>' +
          '<span class="jp text-[0.68rem]" style="color: var(--ink-faint);">' + jp + '</span>';
        a.setAttribute('data-active', 'false');
        return a;
      }
      var w = mk('#/write', 'Luyện viết', 'かく', IC.navWrite);
      var k = mk('#/kanji', 'Hán tự', 'かんじ', IC.navKanji);
      if (kanaLink) {
        kanaLink.parentNode.insertBefore(w, kanaLink.nextSibling);
        w.parentNode.insertBefore(k, w.nextSibling);
      } else {
        desk.appendChild(w); desk.appendChild(k);
      }
    }
    var mob = $('nav[aria-label="Điều hướng nhanh"]');
    if (mob && !$('.sensei-ntab', mob)) {
      var grid = mob; /* fix: append tabs directly into the nav grid, not into the first <a> */
      if (grid) {
        grid.classList.add('sensei-grid7');
        function mkTab(label, hash, icon) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'tap flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold sensei-ntab';
          b.setAttribute('data-route', hash);
          b.innerHTML = icon + label;
          b.addEventListener('click', function () { location.hash = hash; });
          return b;
        }
        grid.appendChild(mkTab('Viết', '#/write', IC.navWrite));
        grid.appendChild(mkTab('Hán', '#/kanji', IC.navKanji));
      }
    }
    updateNavActive();
  }

  function updateNavActive() {
    var r = S.route;
    $all('.sensei-nlink').forEach(function (a) {
      a.setAttribute('data-active', (a.getAttribute('href') === '#/' + r) ? 'true' : 'false');
    });
    $all('.sensei-ntab').forEach(function (b) {
      if (b.getAttribute('data-route') === '#/' + r) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    document.body.classList.toggle('sensei-route', !!r);
    document.body.classList.toggle('sensei-open', !!r);
  }

  function observeNav() {
    var timer = null;
    var mo = new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () {
        timer = null;
        var missing = !$('.sensei-nlink') || !$('.sensei-ntab');
        if (missing) injectNav(); else updateNavActive();
      }, 240);
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  function currentRoute() {
    var h = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return OUR_ROUTES.indexOf(h) >= 0 ? h : null;
  }

  function onRouteChange() {
    var r = currentRoute();
    if (!r) {
      S.route = null;
      if (overlay) overlay.classList.remove('on');
      if (S.board) { S.board.destroy(); S.board = null; }
      S.session = null;
      updateNavActive();
      return;
    }
    S.route = r;
    updateNavActive();
    if (!overlay) return;
    overlay.classList.add('on');
    overlay.scrollTop = 0;

    if (!S.data) {
      viewEl.innerHTML = '<div class="s-top"><button class="s-back" data-act="back" aria-label="Quay lại">' + IC.back + '</button><div class="s-title-wrap"><div class="s-eyebrow">Nihongo Travel</div><h1 class="s-title">Đang tải…</h1></div></div>';
      ensureData().then(function () {
        initViewForRoute(r);
        render();
      }).catch(function () {
        viewEl.innerHTML = '<div class="s-card" style="margin-top:40px;text-align:center"><p style="font-weight:700">Không tải được dữ liệu luyện viết.</p><p class="s-small s-muted">Kiểm tra kết nối rồi mở lại trang giúp mình nhé.</p><button class="s-cta ghost" data-act="back" style="margin-top:14px">Về trang chủ</button></div>';
      });
      return;
    }
    initViewForRoute(r);
    render();
  }

  function initViewForRoute(r) {
    if (r === 'write') {
      if (!S.view || S.view.name !== 'write' && S.view.name !== 'session' && S.view.name !== 'session-done') {
        S.view = { name: 'write', tab: 'kana', kanaKind: 'hiragana', kanaGroup: 'seion', vocabCat: (S.data.vocab[0] || {}).cat || 'greeting' };
      }
    } else if (r === 'kanji') {
      if (!S.view || (S.view.name !== 'kanji' && S.view.name !== 'kanji-lesson' && S.view.name !== 'kanji-detail' && S.view.name !== 'session' && S.view.name !== 'session-done')) {
        S.view = { name: 'kanji' };
      }
    }
  }

  /* ============================================================
     SESSION
     ============================================================ */
  function startSession(kind, items, opts) {
    if (!items || !items.length) return;
    opts = opts || {};
    S.prevView = JSON.parse(JSON.stringify(S.view || {}));
    S.session = { kind: kind, items: items, index: opts.startIndex || 0, charIndex: 0, phase: kind === 'vocab' ? 'type' : 'write', typeError: false, guide: false, opts: opts };
    if (S.board) { S.board.destroy(); S.board = null; }
    S.view = { name: 'session' };
    render();
  }

  function exitSession() {
    if (S.board) { S.board.destroy(); S.board = null; }
    S.session = null;
    S.view = S.prevView || (S.route === 'kanji' ? { name: 'kanji' } : { name: 'write', tab: 'kana', kanaKind: 'hiragana', kanaGroup: 'seion', vocabCat: (S.data.vocab[0] || {}).cat });
    render();
  }

  function kanaItem(it) {
    return { chars: it.c.split(''), romaji: it.r, speech: it.c };
  }
  function vocabItem(w) {
    var chars = w.kana.split('').filter(function (ch) { return !!S.kvg[ch]; });
    return { chars: chars, word: w, emoji: w.emoji, jp: w.jp, speech: w.kana, romaji: w.romaji, vi: w.vi };
  }
  function kanjiItem(ch) {
    var k = S.data.kanji.kanji[ch] || {};
    var reading = (k.on && k.on !== '—') ? k.on.split('・')[0] : ((k.kun && k.kun !== '—') ? k.kun.split('・')[0].replace(/\(.*\)/, '') : ch);
    return { chars: [ch], romaji: reading, speech: reading, hv: k.hv || '', on: k.on || '—', kun: k.kun || '—', vi: k.m || '' };
  }

  function openKanaSession(kind, groupKey, startIdx) {
    var items = S.data.kana[kind][groupKey].map(kanaItem).filter(function (item) {
      return !practiceComplete('kana', item);
    });
    if (!items.length) { toast('Nhóm này đã hoàn thành 100%'); return; }
    startSession('kana', items, { startIndex: startIdx || 0 });
  }

  function markItemDone(item) {
    var ses = S.session;
    if (!ses) return;
    var r = practiceRecord(ses.kind, item);
    r.correct++;
    r.attempts = (r.attempts || 0) + 1;
    r.fails = 0;
    var key = practiceKey(ses.kind, item);
    progress[ses.kind][key] = r;
    saveProgress();
  }

  function markItemFail(item) {
    var ses = S.session;
    if (!ses) return;
    var r = practiceRecord(ses.kind, item);
    r.fails++;
    r.attempts = (r.attempts || 0) + 1;
    progress[ses.kind][practiceKey(ses.kind, item)] = r;
    saveProgress();
  }

  function renderSession() {
    var ses = S.session;
    if (!ses) { exitSession(); return; }
    var item = ses.items[ses.index];
    if (!item) { finishSession(); return; }
    if (ses.kind === 'vocab' && ses.phase === 'type') {
      renderVocabTyping(item);
      return;
    }
    var total = ses.items.length;
    var pct = total ? (ses.index / total) * 100 : 0;

    var wordHTML = item.chars.map(function (ch, i) {
      var cls = i < ses.charIndex ? 'done' : (i === ses.charIndex ? 'active' : '');
      return '<span class="wf ' + cls + '">' + esc(ch) + '</span>';
    }).join('');

    var emojiHTML = '';
    if (ses.kind === 'vocab' && item.emoji) {
      emojiHTML = '<img class="ses-emoji" src="/emoji/' + esc(item.emoji) + '.svg" alt="" />';
    }

    var metaHTML = '';
    if (ses.kind === 'kanji') {
      metaHTML = '<div class="ses-vi">' + esc(item.vi) + '</div>' +
        '<div class="ses-romaji">' + esc(item.hv) + ' · On: ' + esc(item.on) + ' · Kun: ' + esc(item.kun) + '</div>';
    } else if (ses.kind === 'vocab') {
      metaHTML = '<div class="ses-vi">' + esc(item.vi) + '</div>' +
        '<div class="ses-romaji">' + esc(item.romaji) + '</div>';
    } else {
      metaHTML = '<div class="ses-romaji">' + esc(item.romaji) + '</div>';
    }

    viewEl.innerHTML =
      '<div class="ses-top">' +
        '<button class="ses-close" data-act="ses-exit" aria-label="Đóng">✕</button>' +
        '<div class="ses-progress"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="ses-count">' + (ses.index + 1) + '/' + total + '</div>' +
      '</div>' +
      '<div class="ses-target">' +
        emojiHTML +
        '<div class="ses-word ' + ses.kind + '">' + wordHTML + '</div>' +
        metaHTML +
        '<div style="display:flex;justify-content:center;margin-top:8px">' +
          '<button class="speak-btn" data-act="speak" data-text="' + esc(item.speech || '') + '" aria-label="Nghe phát âm">' + IC.speaker + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="tb-host" id="tb-host"></div>' +
      '<div class="ses-feedback" id="ses-feedback"></div>' +
      '<div class="ses-strokes" id="ses-strokes"></div>' +
      '<div class="ses-actions">' +
        '<button class="ses-btn accent" data-act="ses-guide">' + (ses.guide ? 'Tự viết' : 'Hiện gợi ý') + '</button>' +
        '<button class="ses-btn" data-act="ses-demo">' + IC.play + ' Xem mẫu</button>' +
        '<button class="ses-btn" data-act="ses-clear">' + IC.reset + ' Viết lại</button>' +
      '</div>';

    mountChar();
  }

  function renderVocabTyping(item) {
    var ses = S.session;
    var total = ses.items.length;
    var pct = total ? (ses.index / total) * 100 : 0;
    var prompt = item.vi || 'Nhập từ tiếng Nhật';
    viewEl.innerHTML =
      '<div class="ses-top">' +
        '<button class="ses-close" data-act="ses-exit" aria-label="Đóng">✕</button>' +
        '<div class="ses-progress"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="ses-count">' + (ses.index + 1) + '/' + total + '</div>' +
      '</div>' +
      '<div class="type-card">' +
        '<div class="type-step">Bước 1 · Gõ lại từ</div>' +
        '<div class="type-emoji">' + (item.emoji ? '<img src="/emoji/' + esc(item.emoji) + '.svg" alt="" />' : '⌨️') + '</div>' +
        '<div class="type-prompt">' + esc(prompt) + '</div>' +
        '<div class="type-hint">Nhớ lại từ tiếng Nhật · gõ kana hoặc romaji</div>' +
        '<input class="type-input" id="vocab-type-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Nhập từ tiếng Nhật…" aria-label="Gõ lại từ tiếng Nhật" />' +
        '<div class="type-feedback" id="type-feedback">' + (ses.typeError ? 'Chưa đúng, thử lại nhé.' : '') + '</div>' +
        '<div class="type-answer" id="type-answer">Sau bước này, bạn sẽ viết từng ký tự theo thứ tự nét.</div>' +
        '<div class="type-actions"><button class="ses-btn accent" data-act="type-submit">Kiểm tra →</button><button class="ses-btn" data-act="type-skip">Chuyển sang viết nét</button></div>' +
      '</div>';
    var input = document.getElementById('vocab-type-input');
    if (input) {
      input.focus();
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submitVocabTyping(); }
      });
    }
  }

  function normalizeTyping(value) {
    return String(value || '').trim().toLowerCase().replace(/[\u3000\s\-']/g, '');
  }

  function submitVocabTyping(skip) {
    var ses = S.session;
    if (!ses || ses.kind !== 'vocab') return;
    var item = ses.items[ses.index];
    var input = document.getElementById('vocab-type-input');
    var value = input ? normalizeTyping(input.value) : '';
    var expected = [normalizeTyping(item.jp), normalizeTyping(item.kana), normalizeTyping(item.romaji)];
    if (skip || expected.indexOf(value) !== -1) {
      ses.phase = 'write';
      ses.typeError = false;
      ses.charIndex = 0;
      ding('ok');
      render();
      return;
    }
    ses.typeError = true;
    ding('bad');
    var feedback = document.getElementById('type-feedback');
    if (feedback) feedback.textContent = 'Chưa đúng, thử lại nhé. Bạn có thể gõ kana hoặc romaji.';
    if (input) { input.classList.add('wrong'); input.focus(); }
  }

  function mountChar() {
    var ses = S.session;
    if (!ses) return;
    var item = ses.items[ses.index];
    if (!item) { finishSession(); return; }
    if (ses.charIndex >= item.chars.length) { ses.charIndex = 0; nextItem(); return; }

    var ch = item.chars[ses.charIndex];
    var paths = S.kvg[ch];
    var host = document.getElementById('tb-host');
    if (S.board) { S.board.destroy(); S.board = null; }
    if (!host) return;
    if (!paths || !paths.length) {
      // không có dữ liệu nét cho ký tự này → bỏ qua
      ses.charIndex++;
      setTimeout(function () { if (S.session === ses) mountChar(); }, 30);
      return;
    }

    var showGuide = ses.guide === true;
    S.board = new TraceBoard(host, paths, {
      showGuide: showGuide,
      onStart: function () { setFeedback(showGuide ? 'Bắt đầu ở chấm đỏ, đi theo nét mờ' : 'Tự nhớ thứ tự nét và viết nhé', ''); },
      onStroke: function () { updateStrokeDots(); ding('tick'); },
      onAdvance: function () { updateStrokeDots(); setFeedback('Tốt lắm, nét tiếp theo!', 'ok'); },
      onDone: function () { ding('ok'); charDone(); },
      onFail: function (msg) { markItemFail(item); ding('bad'); setFeedback(msg, 'bad'); },
      onDemoEnd: function () { updateStrokeDots(); setFeedback('Giờ bạn viết theo nhé', ''); }
    });
    updateStrokeDots();
    updateWordLine();
    setFeedback('Bắt đầu ở chấm đỏ, đi theo nét mờ', '');
  }

  function updateStrokeDots() {
    var dots = document.getElementById('ses-strokes');
    if (!dots || !S.board) return;
    var n = S.board.paths.length, idx = S.board.idx;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<i class="' + (i < idx ? 'done' : (i === idx ? 'now' : '')) + '"></i>';
    }
    dots.innerHTML = html;
  }

  function updateWordLine() {
    var ses = S.session;
    if (!ses) return;
    var wfs = $all('#sensei .ses-word .wf');
    wfs.forEach(function (el, i) {
      el.classList.remove('done', 'active');
      if (i < ses.charIndex) el.classList.add('done');
      else if (i === ses.charIndex) el.classList.add('active');
    });
  }

  function setFeedback(msg, cls) {
    var el = document.getElementById('ses-feedback');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'ses-feedback' + (cls ? ' ' + cls : '');
  }

  function charDone() {
    var ses = S.session;
    if (!ses) return;
    var item = ses.items[ses.index];
    if (S.board) S.board.busy = true;
    ses.charIndex++;
    updateWordLine();
    setFeedback('Chính xác! 🎉', 'ok');
    if (ses.kind === 'kana') speak(item.chars[ses.charIndex - 1]);
    if (ses.charIndex < item.chars.length) {
      setTimeout(function () { if (S.session === ses) mountChar(); }, 520);
    } else {
      markItemDone(item);
      ding('win');
      var rec = practiceRecord(ses.kind, item);
      if (practiceComplete(ses.kind, item)) {
        toast('Chữ đã hoàn thành 100%! 🎉');
        setTimeout(function () { if (S.session === ses) nextItem(); }, 880);
      } else {
        toast('Đúng rồi! ' + rec.correct + '/' + rec.target + ' lần');
        ses.charIndex = 0;
        setTimeout(function () { if (S.session === ses) render(); }, 650);
      }
    }
  }

  function nextItem() {
    var ses = S.session;
    if (!ses) return;
    ses.index++;
    ses.charIndex = 0;
    ses.phase = ses.kind === 'vocab' ? 'type' : 'write';
    ses.typeError = false;
    if (ses.index >= ses.items.length) { finishSession(); return; }
    render();
  }

  function finishSession() {
    if (S.board) { S.board.destroy(); S.board = null; }
    S.view = { name: 'session-done' };
    render();
  }

  function renderSessionDone() {
    var ses = S.session;
    if (!ses) { exitSession(); return; }
    var total = ses.items.length;
    var kindTxt = ses.kind === 'vocab' ? 'từ' : (ses.kind === 'kanji' ? 'chữ Hán' : 'chữ');
    viewEl.innerHTML =
      '<div class="ses-finish">' +
        '<div class="seal">' + (ses.kind === 'kanji' ? '漢' : '✍️') + '</div>' +
        '<h2>Luyện xong rồi! 🎉</h2>' +
        '<p>Bạn vừa hoàn thành ' + total + ' ' + kindTxt + '.<br>Viết lại lần nữa cho chắc tay nhé!</p>' +
        '<div class="btns">' +
          '<button class="s-cta" style="width:auto;padding:12px 24px" data-act="ses-again">' + IC.reset + ' Luyện lại</button>' +
          '<button class="s-cta ghost" style="width:auto;padding:12px 24px" data-act="ses-exit">Về danh sách</button>' +
        '</div>' +
      '</div>';
  }

  /* ============================================================
     RENDER — các màn hình
     ============================================================ */
  function topBar(title, sub) {
    var sw = S.route === 'write'
      ? '<a class="s-switch" href="#/kanji" aria-label="Chuyển sang Hán tự">漢 Hán tự</a>'
      : '<a class="s-switch" href="#/write" aria-label="Chuyển sang Luyện viết">✍️ Luyện viết</a>';
    return '<div class="s-top">' +
      '<button class="s-back" data-act="back" aria-label="Quay lại">' + IC.back + '</button>' +
      '<div class="s-title-wrap">' +
        '<div class="s-eyebrow">Nihongo Travel</div>' +
        '<h1 class="s-title">' + title + (sub ? '<small>' + sub + '</small>' : '') + '</h1>' +
      '</div>' +
      sw +
    '</div>';
  }

  function renderWrite() {
    var view = S.view;
    var tab = view.tab || 'kana';
    var tabs =
      '<div class="s-seg" role="tablist">' +
        '<button data-act="tab" data-tab="kana" aria-pressed="' + (tab === 'kana') + '">✍️ Bảng chữ cái</button>' +
        '<button data-act="tab" data-tab="vocab" aria-pressed="' + (tab === 'vocab') + '">📚 Từ vựng</button>' +
      '</div>';

    var body = '';

    if (tab === 'kana') {
      var kind = view.kanaKind || 'hiragana';
      var groups = S.data.kana[kind];
      if (!groups[view.kanaGroup]) view.kanaGroup = 'seion';
      var items = groups[view.kanaGroup];
      var learned = items.filter(function (it) {
        return practiceComplete('kana', kanaItem(it));
      }).length;
      var unknownCount = items.length - learned;
      var progressPct = items.length ? (learned / items.length * 100).toFixed(0) : 0;

      var segKind =
        '<div class="s-seg">' +
          '<button data-act="kana-kind" data-kind="hiragana" aria-pressed="' + (kind === 'hiragana') + '"><span class="jp">あ</span> Hiragana</button>' +
          '<button data-act="kana-kind" data-kind="katakana" aria-pressed="' + (kind === 'katakana') + '"><span class="jp">ア</span> Katakana</button>' +
        '</div>';

      var chips = '<div class="s-chips">' + Object.keys(groups).map(function (g) {
        return '<button class="s-chip" data-act="kana-group" data-group="' + g + '" aria-pressed="' + (view.kanaGroup === g) + '">' +
          GROUP_LABEL[g] + ' <span class="cnt">' + groups[g].length + '</span></button>';
      }).join('') + '</div>';

      var grid = '<div class="s-grid" style="margin-top:14px">' + items.map(function (it, i) {
        var ok = practiceComplete('kana', kanaItem(it));
        return '<button class="kc' + (ok ? ' learned' : '') + '" data-act="pick-kana" data-idx="' + i + '">' +
          '<span class="ch">' + esc(it.c) + '</span>' +
          '<span class="rm">' + esc(it.r) + '</span>' +
          '<span class="tick">✓</span>' +
        '</button>';
      }).join('') + '</div>';

      body =
        segKind + chips +
        '<div class="s-card" style="margin-top:2px">' +
          '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px">' +
            '<div>' +
              '<div style="font-weight:700;font-size:15px">' + GROUP_LABEL[view.kanaGroup] + ' · ' + (kind === 'hiragana' ? 'Hiragana' : 'Katakana') + '</div>' +
              '<div class="s-small s-muted">Đã thuộc ' + learned + '/' + items.length + ' chữ · chạm 1 chữ để luyện riêng</div>' +
            '</div>' +
          '</div>' +
          '<div class="s-progress-meta"><span>Tiến độ</span><strong>' + learned + '/' + items.length + ' · ' + progressPct + '%</strong></div>' +
          '<div class="s-bar s-bar-duo" style="margin-top:7px" role="progressbar" aria-valuenow="' + learned + '" aria-valuemin="0" aria-valuemax="' + items.length + '"><i style="width:' + progressPct + '%"></i></div>' +
          '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">' +
            '<button class="s-cta" style="flex:1;min-width:170px" data-act="start-kana-group">' + IC.play + ' Luyện cả nhóm (' + items.length + ')</button>' +
            (unknownCount ? '<button class="s-cta ghost s-cta-secondary" style="flex:0 0 auto" data-act="start-kana-unknown">Luyện ' + unknownCount + ' chữ chưa thuộc</button>' : '') +
          '</div>' +
        '</div>' +
        grid;
    } else {
      // VOCAB
      var catSet = [];
      S.data.vocab.forEach(function (w) {
        if (!catSet.some(function (c) { return c.id === w.cat; })) catSet.push({ id: w.cat, name: w.catName });
      });
      if (!catSet.some(function (c) { return c.id === view.vocabCat; })) view.vocabCat = catSet[0].id;
      var words = S.data.vocab.filter(function (w) { return w.cat === view.vocabCat; });
      var curCat = catSet.filter(function (c) { return c.id === view.vocabCat; })[0];
      var learnedW = words.filter(function (w) { return practiceComplete('vocab', vocabItem(w)); }).length;

      var catChips = '<div class="s-chips">' + catSet.map(function (c) {
        return '<button class="s-chip" data-act="vocab-cat" data-cat="' + c.id + '" aria-pressed="' + (view.vocabCat === c.id) + '">' + esc(c.name) + '</button>';
      }).join('') + '</div>';

      var wordGrid = '<div class="s-words" style="margin-top:14px">' + words.map(function (w) {
        var ok = practiceComplete('vocab', vocabItem(w));
        return '<button class="wd' + (ok ? ' learned' : '') + '" data-act="pick-word" data-id="' + w.id + '">' +
          (w.emoji ? '<img src="/emoji/' + esc(w.emoji) + '.svg" alt="" loading="lazy" />' : '') +
          '<span style="min-width:0">' +
            '<span class="w-jp" style="display:block">' + esc(w.jp === w.kana ? w.kana : w.jp) + '</span>' +
            '<span class="w-vi" style="display:block">' + esc(w.vi) + '</span>' +
          '</span>' +
        '</button>';
      }).join('') + '</div>';

      body =
        catChips +
        '<div class="s-card" style="margin-top:2px">' +
          '<div style="font-weight:700;font-size:15px">' + esc(curCat.name) + '</div>' +
          '<div class="s-small s-muted">Đã luyện viết ' + learnedW + '/' + words.length + ' từ · chạm 1 từ để viết lại</div>' +
          '<div class="s-bar" style="margin-top:10px"><i style="width:' + (words.length ? (learnedW / words.length * 100).toFixed(1) : 0) + '%"></i></div>' +
          '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">' +
            '<button class="s-cta" style="flex:1;min-width:170px" data-act="start-vocab-cat">' + IC.play + ' Luyện cả chủ đề (' + words.length + ' từ)</button>' +
          '</div>' +
        '</div>' +
        wordGrid;
    }

    viewEl.innerHTML = topBar('Luyện viết <small>viết tay theo thứ tự nét</small>') + tabs + body;
  }

  function renderKanjiHome() {
    var lessons = S.data.kanji.lessons;
    var all = [];
    lessons.forEach(function (l) { all = all.concat(l.chars); });
    var done = all.filter(function (c) { return practiceComplete('kanji', kanjiItem(c)); }).length;
    var pct = all.length ? (done / all.length * 100) : 0;

    var nextLesson = lessons.filter(function (l) {
      return l.chars.some(function (c) { return !practiceComplete('kanji', kanjiItem(c)); });
    })[0] || lessons[0];
    var ctLabel = done === 0 ? 'Bắt đầu học từ bài 1' : (done >= all.length ? 'Ôn lại từ đầu' : 'Tiếp tục: Bài ' + nextLesson.id + ' · ' + nextLesson.title);

    var cards = lessons.map(function (l) {
      var d = l.chars.filter(function (c) { return practiceComplete('kanji', kanjiItem(c)); }).length;
      var remaining = l.chars.length - d;
      var status = d === l.chars.length ? '✓ Đã xong' : (d ? 'Ôn tiếp' : 'Học mới');
      return '<button class="ls' + (d === l.chars.length ? ' complete' : '') + '" data-act="kanji-lesson" data-id="' + l.id + '">' +
        '<div class="ls-head"><div class="ls-no">Bài ' + l.id + '</div><span class="ls-status">' + status + '</span></div>' +
        '<div class="ls-title">' + esc(l.title) + '</div>' +
        '<div class="ls-chars">' + l.chars.map(function (c) {
          return '<span class="' + (practiceComplete('kanji', kanjiItem(c)) ? 'done' : '') + '">' + esc(c) + '</span>';
        }).join('') + '</div>' +
        '<div class="ls-progress"><i style="width:' + (d / l.chars.length * 100).toFixed(1) + '%"></i></div>' +
        '<div class="ls-meta"><span>' + d + '/' + l.chars.length + ' đã thuộc' + (remaining ? ' · còn ' + remaining : '') + '</span><span>' + (d === l.chars.length ? 'Xem lại →' : 'Học bài →') + '</span></div>' +
      '</button>';
    }).join('');

    viewEl.innerHTML = topBar('Hán tự cơ bản <small>100 chữ N5 đầu tiên</small>') +
      '<div class="s-hero">' +
        '<div class="num">漢</div>' +
        '<div style="flex:1;min-width:0">' +
          '<h3>Học Kanji từ con số 0</h3>' +
          '<p>20 bài · 5 chữ mỗi bài. Có âm Hán Việt, on/kun, nghĩa, ví dụ và luyện viết theo thứ tự nét.</p>' +
          '<div class="s-bar" style="margin-top:10px"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
          '<div class="s-small s-muted" style="margin-top:6px">Đã thuộc ' + done + '/' + all.length + ' chữ</div>' +
        '</div>' +
      '</div>' +
      '<button class="s-cta kanji-main-cta" style="margin-top:14px" data-act="kanji-continue">' + IC.play + ' ' + esc(ctLabel) + '</button>' +
      '<div class="kanji-study-guide" aria-label="Cách học đề xuất">' +
        '<div class="guide-title">Cách học dễ nhớ nhất</div>' +
        '<div class="guide-steps">' +
          '<span><b>1</b> Xem nghĩa & âm</span><span><b>2</b> Xem thứ tự nét</span><span><b>3</b> Tự viết lại</span>' +
        '</div>' +
        '<div class="guide-note">Mỗi lần học chỉ 5 chữ · học xong hãy ôn nhanh để nhớ lâu hơn</div>' +
      '</div>' +
      '<div class="lesson-heading"><strong>20 bài học</strong><span>' + done + '/' + all.length + ' chữ đã thuộc</span></div>' +
      '<div class="s-lessons">' + cards + '</div>';
  }

  function findLessonOf(ch) {
    return S.data.kanji.lessons.filter(function (l) { return l.chars.indexOf(ch) >= 0; })[0] || null;
  }

  function renderKanjiLesson(id) {
    var l = S.data.kanji.lessons.filter(function (x) { return x.id === id; })[0];
    if (!l) { S.view = { name: 'kanji' }; render(); return; }
    var d = l.chars.filter(function (c) { return practiceComplete('kanji', kanjiItem(c)); }).length;

    var rows = l.chars.map(function (ch) {
      var k = S.data.kanji.kanji[ch];
      if (k) k = k; else k = {};
      return '<button class="kr' + (practiceComplete('kanji', kanjiItem(ch)) ? ' done' : '') + '" data-act="pick-kanji" data-ch="' + ch + '">' +
        '<span class="kc-big">' + esc(ch) + '</span>' +
        '<span style="min-width:0">' +
          '<span class="k-hv">' + esc(k.hv || '') + '</span>' +
          '<span class="k-m" style="display:block">' + esc(k.m || '') + '</span>' +
          '<span class="k-r" style="display:block">On: ' + esc(k.on || '—') + ' · Kun: ' + esc(k.kun || '—') + '</span>' +
        '</span>' +
        '<span class="k-arrow">' + IC.arrow + '</span>' +
      '</button>';
    }).join('');

    viewEl.innerHTML = topBar('Bài ' + l.id + ' · ' + esc(l.title), d + '/' + l.chars.length) +
      '<div class="s-bar"><i style="width:' + (d / l.chars.length * 100).toFixed(1) + '%"></i></div>' +
      '<div class="lesson-actions" style="margin-top:14px">' +
        '<button class="s-cta" data-act="start-kanji-lesson" data-id="' + l.id + '">' + IC.pencil + ' ' + (d === l.chars.length ? 'Luyện lại cả bài' : 'Luyện viết ' + (l.chars.length - d) + ' chữ mới') + '</button>' +
        '<button class="s-cta ghost" data-act="start-quiz" data-id="' + l.id + '">Ôn nhanh · 5 câu</button>' +
      '</div>' +
      '<div class="s-klist">' + rows + '</div>';
  }

  function glyphSVG(paths) {
    return '<svg viewBox="0 0 109 109" aria-hidden="true">' +
      paths.map(function (d) { return '<path class="g-stroke" d="' + d + '"/>'; }).join('') +
    '</svg>';
  }

  function renderKanjiDetail(ch) {
    var k = S.data.kanji.kanji[ch] || {};
    var paths = S.kvg[ch] || [];
    var l = findLessonOf(ch);
    var strokes = paths.length;

    var exHTML = (k.ex || []).map(function (e) {
      return '<div class="ex">' +
        '<span style="min-width:0">' +
          '<span class="w" style="display:block">' + esc(e[0]) + '</span>' +
          '<span class="r">' + esc(e[1]) + '</span>' +
        '</span>' +
        '<span class="v">' + esc(e[2]) + '</span>' +
        '<button class="speak-btn" data-act="speak" data-text="' + esc(e[0]) + '" aria-label="Nghe">' + IC.speaker + '</button>' +
      '</div>';
    }).join('');

    var readingForSpeak = (k.on && k.on !== '—') ? k.on.split('・')[0] : ((k.kun && k.kun !== '—') ? k.kun.split('・')[0].replace(/\(.*\)/, '') : ch);

    viewEl.innerHTML = topBar('Hán tự · ' + esc(ch), l ? ('Bài ' + l.id) : '') +
      '<div class="kd-glyph"><div class="glyph-box" id="kd-glyph">' + glyphSVG(paths) + '</div></div>' +
      '<div class="ses-actions" style="margin-top:10px">' +
        '<button class="ses-btn accent" data-act="glyph-play">' + IC.play + ' Xem thứ tự nét (' + strokes + ')</button>' +
        '<button class="ses-btn" data-act="speak" data-text="' + esc(readingForSpeak) + '">' + IC.speaker + ' Nghe</button>' +
        '<button class="ses-btn" data-act="luyen-viet-one" data-ch="' + ch + '">' + IC.pencil + ' Luyện viết chữ này</button>' +
      '</div>' +
      '<div class="kd-info">' +
        '<div class="kd-cell"><div class="lbl">Âm Hán Việt</div><div class="val">' + esc(k.hv || '—') + '</div></div>' +
        '<div class="kd-cell"><div class="lbl">Nghĩa</div><div class="val">' + esc(k.m || '—') + '</div></div>' +
        '<div class="kd-cell"><div class="lbl">On\'yomi</div><div class="val">' + esc(k.on || '—') + '</div></div>' +
        '<div class="kd-cell"><div class="lbl">Kun\'yomi</div><div class="val">' + esc(k.kun || '—') + '</div></div>' +
        '<div class="kd-cell"><div class="lbl">Số nét</div><div class="val">' + strokes + ' nét</div></div>' +
      '</div>' +
      (exHTML ? '<div class="kd-ex">' + exHTML + '</div>' : '');
  }

  /* ---------------- quiz (ôn tập nhanh) ---------------- */
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function makeQuestion(ch, type) {
    var K = S.data.kanji.kanji;
    var k = K[ch];
    var all = S.data.kanji.lessons.reduce(function (acc, l) { return acc.concat(l.chars); }, []);
    var prop = type === 'c2hv' ? 'hv' : 'm';
    var answer = type === 'm2c' ? ch : k[prop];
    var pool = shuffle(all.filter(function (c) {
      if (c === ch) return false;
      if (type === 'm2c') return true;
      return K[c] && K[c][prop] && K[c][prop] !== answer;
    }));
    var opts = [];
    pool.forEach(function (c) {
      if (opts.length >= 3) return;
      var v = type === 'm2c' ? c : K[c][prop];
      if (opts.indexOf(v) < 0) opts.push(v);
    });
    opts = shuffle(opts.concat([answer]));
    var header = type === 'm2c' ? 'Chữ nào có nghĩa là' :
      (type === 'c2hv' ? 'Âm Hán Việt của chữ này là gì?' : 'Chữ này có nghĩa là gì?');
    return {
      type: type,
      ch: ch,
      header: header,
      prompt: type === 'm2c' ? k.m : ch,
      isText: type === 'm2c',
      options: opts,
      answer: answer
    };
  }

  function startQuiz(lesson) {
    var types = ['m2c', 'c2hv', 'c2m'];
    var qs = shuffle(lesson.chars).map(function (ch, i) {
      return makeQuestion(ch, types[i % types.length]);
    });
    S.quiz = { lessonId: lesson.id, qs: qs, i: 0, score: 0, answered: null, chosen: null };
    S.view = { name: 'quiz' };
    render();
  }

  function renderQuiz() {
    var q = S.quiz;
    if (!q) { S.view = { name: 'kanji' }; render(); return; }
    if (q.i >= q.qs.length) {
      var pct = Math.round(q.score / q.qs.length * 100);
      viewEl.innerHTML =
        '<div class="ses-finish">' +
          '<div class="seal">' + (pct >= 80 ? '🌸' : '📖') + '</div>' +
          '<h2>Xong bài ôn tập!</h2>' +
          '<p>Bạn trả lời đúng <b>' + q.score + '/' + q.qs.length + '</b> câu.<br>' +
            (pct >= 80 ? 'Tuyệt vời, nhớ chắc rồi đó!' : 'Chưa sao — xem lại bài rồi thử lần nữa nhé.') + '</p>' +
          '<div class="btns">' +
            '<button class="s-cta" style="width:auto;padding:12px 24px" data-act="quiz-again">' + IC.reset + ' Ôn lại</button>' +
            '<button class="s-cta ghost" style="width:auto;padding:12px 24px" data-act="quiz-exit">Về bài học</button>' +
          '</div>' +
        '</div>';
      return;
    }

    var cur = q.qs[q.i];
    var pct = q.i / q.qs.length * 100;

    var optsHTML = cur.options.map(function (o) {
      var cls = '';
      if (q.answered) {
        if (o === cur.answer) cls = ' correct';
        else if (o === q.chosen) cls = ' wrong';
      }
      return '<button class="quiz-opt' + cls + '" data-act="quiz-option" data-val="' + esc(o) + '"' + (q.answered ? ' disabled' : '') + '>' +
        esc(o) + '</button>';
    }).join('');

    viewEl.innerHTML = topBar('Ôn tập nhanh', (q.i + 1) + '/' + q.qs.length) +
      '<div class="ses-progress" style="margin-bottom:14px"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
      '<div class="quiz-q">' +
        '<div class="quiz-header">' + cur.header + '</div>' +
        '<div class="quiz-prompt' + (cur.isText ? ' text' : '') + '">' + esc(cur.prompt) + '</div>' +
      '</div>' +
      '<div class="quiz-opts">' + optsHTML + '</div>' +
      (q.answered ? '<div class="ses-feedback ' + (q.chosen === cur.answer ? 'ok' : 'bad') + '" style="margin-top:14px">' +
          (q.chosen === cur.answer ? 'Chính xác! 🎉' : 'Chưa đúng — đáp án đúng: ' + esc(cur.answer)) + '</div>' +
        '<div class="ses-actions"><button class="s-cta" style="width:auto;padding:12px 26px" data-act="quiz-next">Câu tiếp →</button></div>' : '') +
      '<div style="text-align:center;margin-top:18px"><button class="ses-btn" data-act="quiz-exit">✕ Dừng ôn tập</button></div>';
  }

  function render() {
    if (!S.route || !S.data) return;
    if (S.view.name === 'session') { renderSession(); return; }
    if (S.view.name === 'session-done') { renderSessionDone(); return; }
    if (S.view.name === 'quiz') { renderQuiz(); return; }

    if (S.route === 'write') {
      if (S.view.name !== 'write') S.view = { name: 'write', tab: 'kana', kanaKind: 'hiragana', kanaGroup: 'seion', vocabCat: (S.data.vocab[0] || {}).cat };
      renderWrite();
    } else if (S.route === 'kanji') {
      if (S.view.name === 'kanji-lesson') renderKanjiLesson(S.view.id);
      else if (S.view.name === 'kanji-detail') renderKanjiDetail(S.view.ch);
      else { S.view = { name: 'kanji' }; renderKanjiHome(); }
    }
  }

  /* ---------------- glyph animation (kanji detail) ---------------- */
  function playGlyph(box) {
    if (!box || box._playing) return;
    var paths = $all('path.g-stroke', box);
    if (!paths.length) return;
    box._playing = true;
    var lens = paths.map(function (p) { try { return p.getTotalLength(); } catch (e) { return 100; } });
    paths.forEach(function (p, i) {
      p.style.transition = 'none';
      p.style.strokeDasharray = lens[i] + ' ' + lens[i];
      p.style.strokeDashoffset = lens[i];
      p.classList.add('anim');
    });
    var i = 0;
    function step() {
      if (i >= paths.length) {
        setTimeout(function () {
          paths.forEach(function (p) {
            p.style.transition = 'none';
            p.style.strokeDasharray = '';
            p.style.strokeDashoffset = '';
            p.classList.remove('anim');
          });
          box._playing = false;
        }, 650);
        return;
      }
      (function (p) {
        p.style.transition = 'stroke-dashoffset .48s linear';
        requestAnimationFrame(function () { p.style.strokeDashoffset = 0; });
      })(paths[i]);
      i++;
      setTimeout(step, 540);
    }
    setTimeout(step, 100);
  }

  /* ---------------- click handling ---------------- */
  function onOverlayClick(e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el || !overlay.contains(el)) return;
    var act = el.getAttribute('data-act');

    if (act === 'speak') { speak(el.getAttribute('data-text') || '', el); return; }

    if (act === 'tab') { S.view.tab = el.getAttribute('data-tab'); render(); return; }
    if (act === 'kana-kind') { S.view.kanaKind = el.getAttribute('data-kind'); render(); return; }
    if (act === 'kana-group') { S.view.kanaGroup = el.getAttribute('data-group'); render(); return; }
    if (act === 'vocab-cat') { S.view.vocabCat = el.getAttribute('data-cat'); render(); return; }

    if (act === 'start-kana-group') { openKanaSession(S.view.kanaKind, S.view.kanaGroup, 0); return; }
    if (act === 'start-kana-unknown') {
      var group = S.data.kana[S.view.kanaKind][S.view.kanaGroup];
      var items = group.map(kanaItem).filter(function (item) {
        return !practiceComplete('kana', item);
      });
      startSession('kana', items, {});
      return;
    }
    if (act === 'pick-kana') {
      var idx = parseInt(el.getAttribute('data-idx'), 10) || 0;
      openKanaSession(S.view.kanaKind, S.view.kanaGroup, idx);
      return;
    }

    if (act === 'start-vocab-cat') {
      var ws = S.data.vocab.filter(function (w) { return w.cat === S.view.vocabCat; }).map(vocabItem).filter(function (item) {
        return !practiceComplete('vocab', item);
      });
      if (!ws.length) { toast('Chủ đề này đã hoàn thành 100%'); return; }
      startSession('vocab', ws, {});
      return;
    }
    if (act === 'pick-word') {
      var id = el.getAttribute('data-id');
      var w0 = S.data.vocab.filter(function (w) { return w.id === id; })[0];
      if (w0) startSession('vocab', [vocabItem(w0)], {});
      return;
    }

    if (act === 'kanji-lesson') { S.view = { name: 'kanji-lesson', id: parseInt(el.getAttribute('data-id'), 10) }; render(); return; }
    if (act === 'kanji-continue') {
      var lessons = S.data.kanji.lessons;
      var next = lessons.filter(function (l) { return l.chars.some(function (c) { return !practiceComplete('kanji', kanjiItem(c)); }); })[0] || lessons[0];
      S.view = { name: 'kanji-lesson', id: next.id };
      render();
      return;
    }
    if (act === 'pick-kanji') { S.view = { name: 'kanji-detail', ch: el.getAttribute('data-ch') }; render(); return; }
    if (act === 'luyen-viet-one') {
      var ch = el.getAttribute('data-ch');
      startSession('kanji', [kanjiItem(ch)], {});
      return;
    }
    if (act === 'start-kanji-lesson') {
      var lid = parseInt(el.getAttribute('data-id'), 10);
      var ls = S.data.kanji.lessons.filter(function (x) { return x.id === lid; })[0];
      if (ls) {
        var chars = ls.chars.map(kanjiItem).filter(function (item) { return !practiceComplete('kanji', item); });
        if (!chars.length) chars = ls.chars.map(kanjiItem);
        if (chars.length) startSession('kanji', chars, {});
      }
      return;
    }
    if (act === 'glyph-play') {
      playGlyph(document.getElementById('kd-glyph'));
      return;
    }

    if (act === 'ses-exit') { exitSession(); return; }
    if (act === 'ses-guide') {
      if (S.session) S.session.guide = !S.session.guide;
      if (S.board) S.board.setGuide(S.session && S.session.guide);
      el.textContent = S.session && S.session.guide ? 'Tự viết' : 'Hiện gợi ý';
      return;
    }
    if (act === 'ses-demo') { if (S.board) S.board.demo(); return; }
    if (act === 'ses-clear') {
      if (S.board) { S.board.clearAll(); setFeedback('Viết lại từ đầu nhé', ''); }
      return;
    }
    if (act === 'type-submit') { submitVocabTyping(false); return; }
    if (act === 'type-skip') { submitVocabTyping(true); return; }
    if (act === 'ses-again') {
      var ses = S.session;
      if (ses) { ses.index = 0; ses.charIndex = 0; S.view = { name: 'session' }; render(); }
      return;
    }
    if (act === 'start-quiz') {
      var qid = parseInt(el.getAttribute('data-id'), 10);
      var ql = S.data.kanji.lessons.filter(function (x) { return x.id === qid; })[0];
      if (ql) startQuiz(ql);
      return;
    }
    if (act === 'quiz-option') {
      var q = S.quiz;
      if (!q || q.answered) return;
      var val = el.getAttribute('data-val');
      var cur = q.qs[q.i];
      q.answered = true;
      q.chosen = val;
      if (val === cur.answer) {
        q.score++;
        ding('ok');
        var quizItem = kanjiItem(cur.ch);
        var quizRecord = practiceRecord('kanji', quizItem);
        quizRecord.correct = Math.max(quizRecord.correct, quizRecord.target);
        quizRecord.attempts = Math.max(quizRecord.attempts || 0, 1);
        progress.kanji[cur.ch] = quizRecord;
        saveProgress();
      } else {
        ding('bad');
      }
      renderQuiz();
      return;
    }
    if (act === 'quiz-next') {
      var q2 = S.quiz;
      if (!q2) return;
      q2.i++;
      q2.answered = null;
      q2.chosen = null;
      renderQuiz();
      return;
    }
    if (act === 'quiz-again') {
      var q3 = S.quiz;
      if (!q3) return;
      var l3 = S.data.kanji.lessons.filter(function (x) { return x.id === q3.lessonId; })[0];
      if (l3) startQuiz(l3);
      return;
    }
    if (act === 'quiz-exit') {
      var lid3 = S.quiz ? S.quiz.lessonId : null;
      S.quiz = null;
      S.view = lid3 ? { name: 'kanji-lesson', id: lid3 } : { name: 'kanji' };
      render();
      return;
    }
    if (act === 'back') { goBack(); return; }
  }

  function goBack() {
    var v = S.view || {};
    if (v.name === 'session' || v.name === 'session-done') { exitSession(); return; }
    if (v.name === 'quiz') {
      var lid = S.quiz ? S.quiz.lessonId : null;
      S.quiz = null;
      S.view = lid ? { name: 'kanji-lesson', id: lid } : { name: 'kanji' };
      render();
      return;
    }
    if (v.name === 'kanji-lesson') { S.view = { name: 'kanji' }; render(); return; }
    if (v.name === 'kanji-detail') {
      var l = findLessonOf(v.ch);
      S.view = l ? { name: 'kanji-lesson', id: l.id } : { name: 'kanji' };
      render();
      return;
    }
    location.hash = '#/';
  }

  /* ---------------- boot ---------------- */
  function boot() {
    injectOverlay();
    injectNav();
    observeNav();
    window.addEventListener('hashchange', onRouteChange);
    onRouteChange();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
