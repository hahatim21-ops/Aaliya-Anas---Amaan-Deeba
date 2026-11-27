/* ---------------------------------------------------------------------
   main.js — sections, scroll reveals, envelope, music.
   --------------------------------------------------------------------- */

/* How the opened envelope hands over to the invitation:
   'grow'  – the card is drawn out of the envelope, settles in the centre, then zooms
             until it fills the screen and becomes Section 2
   'bloom' – the card is drawn out, then a soft cream light opens from it and clears
             to reveal Section 2
   'fade'  – the envelope screen fades out and Section 2 fades in
   Override on any URL with ?t=grow, ?t=bloom or ?t=fade                         */
const OPEN_TRANSITION = 'grow';

(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var TRANSITION = (params.get('t') || OPEN_TRANSITION).toLowerCase();
  if (['grow', 'bloom', 'fade'].indexOf(TRANSITION) < 0) TRANSITION = 'grow';
  if (REDUCE) TRANSITION = 'fade';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var sleep = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };

  var html = document.documentElement;
  var intro = $('#intro');
  var main = $('#main');
  var ART = window.ART_DATA;

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  /* ================================================================ wax seal SVG */
  var sealN = 0;
  function sealSVG() {
    var id = 'sl' + (++sealN);
    var pts = [], n = 30;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      var r = 46 + Math.sin(i * 2.3) * 1.6 + Math.cos(i * 5.1) * 1.1 + (i % 4 === 0 ? 1.4 : 0);
      pts.push([50 + Math.cos(a) * r, 50 + Math.sin(a) * r]);
    }
    var d = '';
    for (var j = 0; j < n; j++) {
      var p = pts[j], q = pts[(j + 1) % n];
      var mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      d += (j === 0 ? 'M' + ((pts[n - 1][0] + p[0]) / 2).toFixed(2) + ' ' + ((pts[n - 1][1] + p[1]) / 2).toFixed(2) : '') +
        ' Q' + p[0].toFixed(2) + ' ' + p[1].toFixed(2) + ' ' + mx.toFixed(2) + ' ' + my.toFixed(2);
    }
    d += 'Z';
    var leaves = '';
    var L = [[-1, 62, 28], [1, 57, 30], [-1, 50, 32], [1, 44, 32], [-1, 38, 30], [1, 33, 26]];
    L.forEach(function (l) {
      var side = l[0], y = l[1], ang = side * l[2];
      leaves += '<ellipse cx="' + (50 + side * 6.2) + '" cy="' + y + '" rx="6.4" ry="2.5" transform="rotate(' + (-ang) + ' ' + (50 + side * 6.2) + ' ' + y + ')"/>';
    });
    return '<defs>' +
      '<radialGradient id="' + id + 'a" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#d9c7e6"/><stop offset=".5" stop-color="#b79bc9"/><stop offset="1" stop-color="#8d6ca5"/></radialGradient>' +
      '<radialGradient id="' + id + 'b" cx="60%" cy="65%" r="70%"><stop offset="0" stop-color="#c7aed8"/><stop offset="1" stop-color="#a687bd"/></radialGradient>' +
      '</defs>' +
      '<path d="' + d + '" fill="url(#' + id + 'a)"/>' +
      '<circle cx="50" cy="50" r="34" fill="url(#' + id + 'b)" stroke="#9576ad" stroke-width="2.2" stroke-opacity=".75"/>' +
      '<circle cx="50" cy="50" r="31" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1"/>' +
      '<g fill="#8f6fa7" stroke="#f2e8f6" stroke-opacity=".35" stroke-width=".5">' +
      '<path d="M50 72 C49 60 50.5 44 50 27" fill="none" stroke="#8f6fa7" stroke-opacity="1" stroke-width="1.8" stroke-linecap="round"/>' +
      leaves + '<ellipse cx="50" cy="26" rx="2.4" ry="4.4"/></g>' +
      '<ellipse cx="36" cy="30" rx="9" ry="4.5" fill="#fff" opacity=".22" transform="rotate(-35 36 30)"/>';
  }
  $$('[data-seal]').forEach(function (s) { s.innerHTML = sealSVG(); });

  /* Section 2 lettering: pieces cut from the original artwork, placed at their image positions */
  var REVEAL = { caps: 'r-caps', script: 'r-script', fade: 'r-fade', glow: 'r-glow' };
  $$('[data-text-pieces]').forEach(function (box) {
    var d = ART[box.getAttribute('data-text-pieces')];
    (d.text || []).forEach(function (t) {
      var el = document.createElement('span');
      el.className = 'piece rv ' + (REVEAL[t.kind] || 'r-fade');
      el.style.left = (t.x / d.W * 100) + '%';
      el.style.top = (t.y / d.H * 100) + '%';
      el.style.width = (t.w / d.W * 100) + '%';
      el.style.height = (t.h / d.H * 100) + '%';
      el.innerHTML = '<picture><source srcset="assets/web/text-' + t.src + '.webp?v=3" type="image/webp">' +
        '<img src="assets/web/text-' + t.src + '.png?v=3" alt="" decoding="async" draggable="false"></picture>';
      box.appendChild(el);
    });
  });

  /* hand-written sweep: wrap each script line's content in an inner span that carries the clip */
  $$('.r-script').forEach(function (el) {
    var w = document.createElement('span');
    w.className = 'w';
    while (el.firstChild) w.appendChild(el.firstChild);
    el.appendChild(w);
  });

  /* ================================================================ flowers */
  var GROUPS = {
    's1:tl': { origin: '6% 4%', dur: 7.2, delay: -1.3, amp: 2.2, wdur: 4.8 },
    's1:ml': { origin: '72% 42%', dur: 6.1, delay: -3.0, amp: 2.6, wdur: 4.2 },
    's1:br': { origin: '30% 30%', dur: 6.8, delay: -0.6, amp: 2.4, wdur: 5.1 },
    's2:tl': { origin: '4% 4%', dur: 7.6, delay: -2.0, amp: 2.0, wdur: 4.6, para: 0.05 },
    's2:br': { origin: '88% 92%', dur: 6.4, delay: -4.1, amp: 2.3, wdur: 5.3, para: -0.04 }
  };

  function picture(src) {
    var p = document.createElement('picture');
    p.innerHTML = '<source srcset="assets/web/' + src + '.webp" type="image/webp"><img src="assets/web/' + src + '.png" alt="" decoding="async" draggable="false">';
    return p;
  }

  function partsFor(key) {
    var sec = key.split(':')[0], g = key.split(':')[1];
    if (sec === 's1') {
      var P = ART.s1.parts, base = 's1-flower-' + g;
      return [base, base + '-wisteria'].map(function (n) {
        return { src: n, x: P[n].x, y: P[n].y, w: P[n].w, h: P[n].h, wis: /wisteria/.test(n) };
      });
    }
    return ART.s2.parts.filter(function (p) { return p.group === g; }).map(function (p) {
      return { src: p.src, x: p.x, y: p.y, w: p.w, h: p.h, wis: /wisteria/.test(p.src) };
    });
  }

  function buildFlowers(anchor) {
    var keys = anchor.getAttribute('data-flowers').split(':');
    var sec = keys[0];
    keys[1].split(',').forEach(function (g) {
      var key = sec + ':' + g, cfg = GROUPS[key];
      var parts = partsFor(key);
      var gx = Math.min.apply(null, parts.map(function (p) { return p.x; }));
      var gy = Math.min.apply(null, parts.map(function (p) { return p.y; }));
      var gw = Math.max.apply(null, parts.map(function (p) { return p.x + p.w; })) - gx;
      var gh = Math.max.apply(null, parts.map(function (p) { return p.y + p.h; })) - gy;

      var fl = document.createElement('div');
      fl.className = 'fl fl-' + g;
      var st = fl.style;
      if (key === 's1:tl') {            // relative to the column width (units of 941px source)
        st.left = (gx / 941 * 100) + '%';
        st.width = (gw / 941 * 100) + '%';
        st.top = 'calc(' + (gy / 941 * 100) + ' * var(--cq))';
        st.height = 'calc(' + (gh / 941 * 100) + ' * var(--cq))';
      } else if (sec === 's1') {        // relative to the envelope box
        var e = ART.s1.envelope, ew = e[2] - e[0], eh = e[3] - e[1];
        st.left = ((gx - e[0]) / ew * 100) + '%';
        st.top = ((gy - e[1]) / eh * 100) + '%';
        st.width = (gw / ew * 100) + '%';
        st.height = (gh / eh * 100) + '%';
      } else {                          // relative to the 1080x1920 artwork box
        st.left = (gx / 1080 * 100) + '%';
        st.top = (gy / 1920 * 100) + '%';
        st.width = (gw / 1080 * 100) + '%';
        st.height = (gh / 1920 * 100) + '%';
      }
      if (cfg.para) fl.setAttribute('data-para', cfg.para);

      var sway = document.createElement('div');
      sway.className = 'fl-sway';
      sway.style.setProperty('--ox', cfg.origin.split(' ')[0]);
      sway.style.setProperty('--oy', cfg.origin.split(' ')[1]);
      sway.style.setProperty('--dur', cfg.dur + 's');
      sway.style.setProperty('--delay', cfg.delay + 's');
      sway.style.setProperty('--amp', cfg.amp + 'deg');
      sway.style.setProperty('--wdur', cfg.wdur + 's');
      sway.style.setProperty('--wdelay', (cfg.delay * 0.7) + 's');

      // wisteria first so the bunch sits on top of the strands' tops
      parts.sort(function (a, b) { return (b.wis ? 1 : 0) - (a.wis ? 1 : 0); });
      parts.forEach(function (p) {
        var pic = picture(p.src);
        var img = pic.querySelector('img');
        img.style.left = ((p.x - gx) / gw * 100) + '%';
        img.style.top = ((p.y - gy) / gh * 100) + '%';
        img.style.width = (p.w / gw * 100) + '%';
        img.style.height = (p.h / gh * 100) + '%';
        if (p.wis) img.className = 'wis';
        sway.appendChild(pic);
      });
      fl.appendChild(sway);
      anchor.appendChild(fl);
    });
  }
  $$('[data-flowers]').forEach(buildFlowers);

  /* ================================================================ artwork boxes (cover-fit) */
  function layoutArt() {
    $$('.art').forEach(function (art) {
      var sec = art.parentElement;
      var W = sec.clientWidth, H = sec.offsetHeight;
      var aw = +art.getAttribute('data-w'), ah = +art.getAttribute('data-h');
      var s = Math.max(W / aw, H / ah);
      var w = aw * s, h = ah * s;
      art.style.width = w + 'px';
      art.style.height = h + 'px';
      art.style.left = ((W - w) / 2) + 'px';
      art.style.top = ((H - h) / 2) + 'px';
    });
    // the envelope card's text is sized in 1% of the card's own width
    var cardEl = $('.card');
    if (cardEl && cardEl.offsetWidth) cardEl.style.setProperty('--cw', (cardEl.offsetWidth / 100) + 'px');
  }
  layoutArt();

  // design aid: ?align lays the original invitation over Section 2 to check text placement
  if (params.has('align')) {
    var ov = new Image();
    ov.src = 'assets/originals/02-invitation.jpg';
    ov.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:.45;z-index:9;pointer-events:none;mix-blend-mode:multiply';
    $('.s2').appendChild(ov);
  }
  window.addEventListener('resize', layoutArt, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(layoutArt).observe($('.s2'));

  /* ================================================================ preload */
  function whenImg(img) {
    return new Promise(function (res) {
      if (img.complete && img.naturalWidth) { (img.decode ? img.decode() : Promise.resolve()).then(res, res); return; }
      img.addEventListener('load', function () { (img.decode ? img.decode() : Promise.resolve()).then(res, res); }, { once: true });
      img.addEventListener('error', res, { once: true });
    });
  }
  function preload() {
    var imgs = $$('#intro img, .s2 img');
    var fonts = document.fonts ? Promise.all([
      document.fonts.load('40px "Pinyon Script"'),
      document.fonts.load('600 20px "Cormorant Garamond"'),
      document.fonts.load('italic 600 20px "Cormorant Garamond"'),
      document.fonts.load('700 20px "Amiri"')
    ]).catch(function () {}) : Promise.resolve();
    return Promise.race([
      Promise.all(imgs.map(whenImg).concat([fonts])),
      sleep(8000)
    ]);
  }

  /* ================================================================ envelope */
  var envFly = $('.env-fly'), envFloat = $('.env-float'), envelope = $('.envelope');
  var flap = $('.env-flap'), seal = $('.seal'), card = $('.card'), hint = $('.tap-hint');
  var canOpen = false, opened = false;

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { var c1 = 1.35, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

  function flyIn() {
    envFly.classList.add('landed');
    if (REDUCE || !envFly.animate) {
      envFly.animate && envFly.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, fill: 'both' });
      return sleep(700);
    }
    var r = envFly.getBoundingClientRect();
    var vh = window.innerHeight;
    var dx = -(r.right + 30);               // fully off-screen left
    var dy = vh - r.top + 40;               // fully below the screen
    var frames = [], N = 48, flight = 0.72;
    for (var i = 0; i <= N; i++) {
      var t = i / N;
      var f = Math.min(1, t / flight);
      var x = dx * (1 - easeOutCubic(f));
      var y = dy * (1 - easeOutBack(Math.min(1, f * 1.04)));
      var rot = -25 * (1 - easeOutBack(f));
      if (t > flight) {                       // soft bounce after landing
        var tau = (t - flight) * 1.6;
        y += 7 * Math.exp(-7 * tau) * Math.sin(17 * tau);
        rot += 0.8 * Math.exp(-6 * tau) * Math.sin(15 * tau);
      }
      frames.push({ transform: 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) rotate(' + rot.toFixed(2) + 'deg)' });
    }
    frames[N] = { transform: 'translate(0px,0px) rotate(0deg)' };
    var anim = envFly.animate(frames, { duration: 1600, easing: 'linear', fill: 'both' });
    return anim.finished.then(function () { anim.cancel(); });
  }

  function revealIntroText() {
    $$('[data-intro]', intro).forEach(function (el) {
      var k = +el.getAttribute('data-intro');
      el.style.setProperty('--d', ((k - 1) * 650) + 'ms');
      el.classList.add('in');
    });
  }

  async function startIntro() {
    revealIntroText();
    await sleep(REDUCE ? 300 : 1500);
    await flyIn();
    envFloat.classList.add('floating');
    canOpen = true;
    await sleep(250);
    hint.classList.add('show');
  }

  function centerOf(el) {
    var b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }

  async function openEnvelope() {
    if (!canOpen || opened) return;
    opened = true;
    Music.start();
    hint.classList.remove('show');
    envelope.setAttribute('aria-disabled', 'true');
    intro.classList.add('opening');          // names drift up and make room for the card

    // 1. wax seal: press, sparkle burst, fade
    var c = centerOf(seal);
    if (seal.animate) {
      seal.animate([
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: 'translate(-50%,-50%) scale(.86)', opacity: 1, offset: .3 },
        { transform: 'translate(-50%,-50%) scale(1.28)', opacity: 0 }
      ], { duration: 520, easing: 'ease-out', fill: 'forwards' });
    } else { seal.style.opacity = 0; }
    setTimeout(function () { Sparkles.burst(c.x, c.y, { count: 20, pearls: 10, spread: 1.1 }); }, 150);
    await sleep(430);

    // 2. flap opens in 3D, swapping behind the card halfway
    envFloat.classList.remove('floating');
    if (flap.animate) {
      var flip = flap.animate([
        { transform: 'rotateX(0deg)' },
        { transform: 'rotateX(180deg)' }
      ], { duration: REDUCE ? 10 : 850, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'forwards' });
      setTimeout(function () { flap.classList.add('behind'); }, REDUCE ? 5 : 400);
      await flip.finished;
    } else { flap.style.transform = 'rotateX(180deg)'; flap.classList.add('behind'); }
    flap.classList.add('behind');

    // 3. card slides up out of the envelope (each step waits for the previous one to finish,
    //    so the measurements below are always taken from where things really are)
    if (card.animate) {
      await card.animate([
        { transform: 'translateY(56%)' },
        { transform: 'translateY(-8%)' }
      ], { duration: REDUCE ? 10 : 950, easing: 'cubic-bezier(.3,.7,.25,1)', fill: 'forwards' }).finished;
    }
    await sleep(REDUCE ? 20 : 150);

    // 4. hand over to Section 2
    if (TRANSITION === 'fade') return fadeTransition();
    await pullCardFree();
    if (TRANSITION === 'bloom') await bloomTransition();
    else await growTransition();
  }

  /* The envelope slides away below the screen while the card holds still and settles in
     the centre, so it reads as the card being drawn out of the envelope. */
  async function pullCardFree() {
    var vh = window.innerHeight;
    var r = card.getBoundingClientRect();
    var drop = Math.round(vh - envFly.getBoundingClientRect().top + 60);
    var lift = Math.round(vh * 0.5 - (r.top + r.height / 2));
    var dur = REDUCE ? 10 : 1350, ease = 'cubic-bezier(.6,0,.25,1)';
    card.classList.add('free');
    card.animate([
      { transform: 'translateY(-8%) scale(1)' },
      { transform: 'translateY(calc(-8% + ' + (lift - drop) + 'px)) scale(1.05)' }
    ], { duration: dur, easing: ease, fill: 'forwards' });
    var envAnim = envFly.animate([
      { transform: 'translateY(0px)' },
      { transform: 'translateY(' + drop + 'px)' }   // no tilt: the card inside must not swing
    ], { duration: dur, easing: ease, fill: 'forwards' });
    await envAnim.finished;
    // a soft shimmer around the freed card
    var b = card.getBoundingClientRect();
    [[0, .1], [1, .25], [0, .7], [1, .9], [.5, 0]].forEach(function (p, i) {
      setTimeout(function () {
        Sparkles.burst(b.left + b.width * p[0], b.top + b.height * p[1], { count: 5, pearls: 2, spread: .6, size: .8 });
      }, i * 70);
    });
    await sleep(REDUCE ? 50 : 420);
  }

  envelope.addEventListener('click', openEnvelope);
  envelope.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEnvelope(); }
  });
  // tapping anywhere on the intro (not just the envelope) opens it once it has landed
  intro.addEventListener('click', function (e) { if (!envelope.contains(e.target)) openEnvelope(); });
  intro.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });

  /* 'grow': the freed card (a copy of it, with its text) zooms until it is Section 2 */
  async function growTransition() {
    var layer = $('#grow-layer');
    window.scrollTo(0, 0);
    layoutArt();
    var art = $('.s2 .art');
    layer.classList.add('on');
    var L = layer.getBoundingClientRect();
    var a = art.getBoundingClientRect();
    var r = card.getBoundingClientRect();

    var clone = card.cloneNode(true);
    clone.getAnimations && clone.getAnimations().forEach(function (an) { an.cancel(); });
    clone.className = 'card card-clone';
    clone.removeAttribute('style');
    var s = clone.style;
    s.left = (a.left - L.left) + 'px';
    s.top = (a.top - L.top) + 'px';
    s.width = a.width + 'px';
    s.height = a.height + 'px';
    s.setProperty('--cw', (a.width / 100) + 'px');
    var from = 'translate(' + (r.left - a.left) + 'px,' + (r.top - a.top) + 'px) scale(' + (r.width / a.width) + ')';
    s.transform = from;
    layer.appendChild(clone);
    var cimg = clone.querySelector('img');
    if (cimg && cimg.decode) { try { await cimg.decode(); } catch (e) { /* ignore */ } }
    card.style.visibility = 'hidden';

    intro.classList.add('fade-out');
    var grow = clone.animate([
      { transform: from, boxShadow: '0 18px 50px rgba(90,60,90,.32)', borderRadius: '6px' },
      { transform: 'translate(0px,0px) scale(1)', boxShadow: '0 0 0 rgba(90,60,90,0)', borderRadius: '0px' }
    ], { duration: REDUCE ? 10 : 1450, easing: 'cubic-bezier(.7,0,.16,1)', fill: 'forwards' });
    await grow.finished;

    // the card already carries the lettering, so Section 2's text is shown as it is
    var s2c = $('.s2-content');
    s2c.classList.add('instant');
    $$('.rv', s2c).forEach(function (el) { el.classList.add('in'); });
    intro.classList.add('gone');
    unlock();
    requestAnimationFrame(function () { requestAnimationFrame(function () { s2c.classList.remove('instant'); }); });
    var fade = clone.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: 'ease', fill: 'forwards' });
    await fade.finished;
    layer.classList.remove('on');
    layer.innerHTML = '';
  }

  /* 'bloom': a soft cream light opens out of the freed card and fills the screen,
     then clears to reveal Section 2 */
  async function bloomTransition() {
    var layer = $('#grow-layer');
    window.scrollTo(0, 0);
    layer.classList.add('on');
    var L = layer.getBoundingClientRect();
    var c = centerOf(card);
    var size = Math.hypot(window.innerWidth, window.innerHeight) * 2.2;
    var glow = document.createElement('div');
    glow.className = 'bloom';
    glow.style.width = glow.style.height = size + 'px';
    glow.style.left = (c.x - L.left - size / 2) + 'px';
    glow.style.top = (c.y - L.top - size / 2) + 'px';
    layer.appendChild(glow);
    Sparkles.burst(c.x, c.y, { count: 16, pearls: 8, spread: 1.3 });
    card.animate([{ transform: getComputedStyle(card).transform }, { transform: getComputedStyle(card).transform + ' scale(1.12)' }],
      { duration: 1300, easing: 'ease-in', fill: 'forwards' });
    var open = glow.animate([
      { transform: 'scale(0.04)', opacity: 0 },
      { transform: 'scale(0.22)', opacity: 1, offset: 0.3 },
      { transform: 'scale(1)', opacity: 1 }
    ], { duration: REDUCE ? 10 : 1500, easing: 'cubic-bezier(.5,0,.25,1)', fill: 'forwards' });
    await open.finished;

    intro.classList.add('gone');
    unlock();
    var fade = glow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1000, easing: 'ease-out', fill: 'forwards' });
    await fade.finished;
    layer.classList.remove('on');
    layer.innerHTML = '';
  }

  async function fadeTransition() {
    main.style.opacity = 0;
    intro.classList.add('fade-out');
    await sleep(700);
    window.scrollTo(0, 0);
    intro.classList.add('gone');
    unlock();
    if (main.animate) {
      await main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease' }).finished;
    }
    main.style.opacity = '';
  }

  /* ================================================================ unlock + page */
  function unlock() {
    html.classList.remove('is-locked');
    Music.showButton();
    Sparkles.ambient(true);
    layoutArt();
    startReveals();
    startScrollFx();
    initScratch();
  }

  /* ---------------- scroll reveals */
  var STEP = 230;
  function startReveals() {
    var targets = $$('#main .rv').filter(function (el) { return !el.closest('.sign-text'); });
    if (!('IntersectionObserver' in window)) { targets.forEach(function (el) { el.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      var batch = entries.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
      batch.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
      batch.forEach(function (el, i) {
        el.style.setProperty('--d', (i * STEP) + 'ms');
        el.classList.add('in');
        io.unobserve(el);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    targets.forEach(function (el) { io.observe(el); });

    // closing sign: drop + pendulum, then its lines, then a sparkle shower
    var signIO = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) { signIO.disconnect(); dropSign(); }
    }, { threshold: 0.2 });
    signIO.observe($('.sign-stage'));
  }

  var sign = $('.sign');
  sign.classList.add('pending');
  async function dropSign() {
    sign.classList.remove('pending');
    if (!REDUCE && sign.animate) {
      var frames = [], N = 60, fall = 0.26;
      for (var i = 0; i <= N; i++) {
        var t = i / N, y, rot, o;
        if (t < fall) {
          var f = t / fall;
          y = -55 * (1 - f * f);                // accelerate down
          rot = -3 * f;
          o = Math.min(1, f * 2.2);
        } else {
          var tau = (t - fall) * 2.4;           // seconds after the catch
          y = 1.2 * Math.exp(-9 * tau) * Math.sin(20 * tau);
          rot = -6.5 * Math.exp(-2.1 * tau) * Math.cos(2 * Math.PI * tau / 0.95);
          o = 1;
        }
        frames.push({ transform: 'translateY(' + y.toFixed(2) + '%) rotate(' + rot.toFixed(2) + 'deg)', opacity: o });
      }
      frames[N] = { transform: 'translateY(0%) rotate(0deg)', opacity: 1 };
      var swing = sign.animate(frames, { duration: 2600, easing: 'linear' });
      setTimeout(revealLines, 620);          // text starts writing as the sign is caught
      await swing.finished;
      sign.animate([
        { transform: 'rotate(0deg)' }, { transform: 'rotate(.45deg)' }, { transform: 'rotate(0deg)' }, { transform: 'rotate(-.45deg)' }, { transform: 'rotate(0deg)' }
      ], { duration: 6000, iterations: Infinity, easing: 'ease-in-out' });
    } else if (sign.animate) {
      sign.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 800 });
      revealLines();
    } else {
      revealLines();
    }
  }

  var linesShown = false;
  function revealLines() {
    if (linesShown) return;
    linesShown = true;
    var lines = $$('.sign-text .rv');
    var step = 280;
    lines.forEach(function (el, i) { el.style.setProperty('--d', (i * step) + 'ms'); el.classList.add('in'); });
    setTimeout(function () { Sparkles.shower(REDUCE ? 12 : 52); }, lines.length * step + 1200);
  }

  /* ---------------- parallax + scroll sparkles */
  function startScrollFx() {
    var paraEls = $$('#main .fl[data-para]');
    var lastY = window.scrollY, lastSpark = 0, ticking = false;
    function frame() {
      ticking = false;
      var y = window.scrollY, vh = window.innerHeight;
      if (!REDUCE) {
        paraEls.forEach(function (el) {
          var sec = el.closest('.sec');
          var b = sec.getBoundingClientRect();
          if (b.bottom < -100 || b.top > vh + 100) return;
          var off = (b.top + b.height / 2 - vh / 2) * parseFloat(el.getAttribute('data-para'));
          el.style.transform = 'translate3d(0,' + off.toFixed(1) + 'px,0)';
        });
        var now = performance.now();
        if (Math.abs(y - lastY) > 6 && now - lastSpark > 160) {
          lastSpark = now;
          Sparkles.edge(y > lastY ? 1 : -1);
        }
      }
      lastY = y;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(frame); }
    }, { passive: true });
    frame();
  }

  /* ---------------- scratch card + countdown */
  var scratchReady = false;
  function initScratch() {
    if (scratchReady) return;
    scratchReady = true;
    var canvas = $('.scratch');
    var dateEl = $('.the-date');
    var webp = document.createElement('canvas').toDataURL('image/webp').indexOf('data:image/webp') === 0;
    new ScratchCard(canvas, {
      texture: 'assets/web/lace-lavender.' + (webp ? 'webp' : 'png'),
      threshold: 0.5,
      onReveal: function () {
        var b = dateEl.getBoundingClientRect();
        var pts = [[0.15, 0.5], [0.5, 0.2], [0.85, 0.5], [0.5, 0.85], [0.32, 0.3], [0.7, 0.7]];
        pts.forEach(function (p, i) {
          setTimeout(function () {
            Sparkles.burst(b.left + b.width * p[0], b.top + b.height * p[1], { count: 9, pearls: 5, spread: 0.9 });
          }, i * 90);
        });
        dateEl.classList.add('shimmer');
        setTimeout(function () { $('.monogram').classList.add('show'); }, 400);
      }
    });
  }
  new Countdown($('.countdown'), new Date('2026-12-20T20:30:00+05:30'));

  /* ---------------- calendar */
  (function calendar() {
    var title = 'Nikah & Walima, Aaliya & Anas · Amaan & Deeba';
    var where = 'Kohinoor Marriage Lawn, Veera Desai Road, Andheri West, Mumbai';
    var details = 'With the blessings of our elders, you are warmly invited to the Nikah and Walima ceremonies of Aaliya & Anas and Amaan & Deeba. 8:30 pm onwards.';
    var g = 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent(title) +
      '&dates=20261220T150000Z/20261220T190000Z' +
      '&ctz=Asia/Kolkata' +
      '&details=' + encodeURIComponent(details) +
      '&location=' + encodeURIComponent(where);
    $('.cal-google').href = g;

    var btn = $('.cal .btn'), menu = $('#cal-menu');
    function close() { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('a').focus({ preventScroll: true });
    });
    document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { close(); btn.focus(); } });
    $$('a', menu).forEach(function (a) { a.addEventListener('click', function () { setTimeout(close, 50); }); });
  })();

  /* ================================================================ music */
  var Music = (function () {
    var audio = $('#bgm'), btn = $('#music-btn');
    var muted = false, wanted = false, fadeRaf = 0;
    var TARGET_VOL = 0.75;

    function setUI() {
      var playing = !audio.paused;
      btn.classList.toggle('playing', playing && !muted);
      btn.classList.toggle('muted', muted);
      btn.setAttribute('aria-pressed', String(muted));
      btn.setAttribute('aria-label', muted ? 'Play music' : 'Mute music');
    }
    function fadeTo(v, ms, done) {
      cancelAnimationFrame(fadeRaf);
      var from = audio.volume, t0 = performance.now();
      (function step(now) {
        var t = Math.min(1, (now - t0) / ms);
        try { audio.volume = from + (v - from) * t; } catch (e) { /* iOS: volume is read-only */ }
        if (t < 1) fadeRaf = requestAnimationFrame(step); else if (done) done();
      })(t0);
    }
    function play() {
      try { audio.volume = 0; } catch (e) { /* ignore */ }
      var p = audio.play();
      if (p && p.then) p.then(function () { fadeTo(TARGET_VOL, 2000); setUI(); }, function () { setUI(); });
      else fadeTo(TARGET_VOL, 2000);
    }
    function start() { wanted = true; if (!muted) play(); }
    function toggle() {
      muted = !muted;
      if (muted) fadeTo(0, 350, function () { audio.pause(); setUI(); });
      else play();
      setUI();
    }
    btn.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
    audio.addEventListener('play', setUI);
    audio.addEventListener('pause', setUI);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (!audio.paused) audio.pause(); }
      else if (wanted && !muted) play();
    });
    return {
      start: start,
      showButton: function () { btn.hidden = false; requestAnimationFrame(function () { btn.classList.add('show'); }); setUI(); }
    };
  })();

  /* ================================================================ go */
  preload().then(function () {
    layoutArt();
    $('#loader').classList.add('done');
    if (params.has('skip')) {             // testing shortcut: ?skip jumps straight to the page
      opened = true; intro.classList.add('gone'); unlock();
      return;
    }
    setTimeout(startIntro, 350);
  });
})();
