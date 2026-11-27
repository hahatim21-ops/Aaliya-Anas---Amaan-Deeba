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

  /* ================================================================ lettering + placement */
  // Lettering is cut from the original artwork (tools/prep_assets.py) and every piece, lace band,
  // medallion and the sign is placed at its position in the image its section is shaped like.
  var REVEAL = { caps: 'r-caps', script: 'r-script', fade: 'r-fade', glow: 'r-glow', draw: 'r-draw' };
  function boxDims(el) {
    var b = el.closest('[data-w]');
    // data-y0 crops the top of the image the section is shaped like
    return { W: +b.getAttribute('data-w'), H: +b.getAttribute('data-h'), y0: +b.getAttribute('data-y0') || 0 };
  }
  function placeRect(el, x, y, w, h, W, H) {
    el.style.left = (x / W * 100) + '%';
    el.style.top = (y / H * 100) + '%';
    el.style.width = (w / W * 100) + '%';
    el.style.height = (h / H * 100) + '%';
  }
  function placeOf(ref) { var k = ref.split(':'); return ART[k[0]].place[k[1]]; }

  var pieceBySrc = {};
  $$('[data-text-pieces]').forEach(function (box) {
    var key = box.getAttribute('data-text-pieces'), d = ART[key];
    var only = box.getAttribute('data-only'), frameRef = box.getAttribute('data-frame');
    var fx = 0, fy = 0, W, H;
    if (frameRef) { var f = placeOf(frameRef); fx = f[0]; fy = f[1]; W = f[2]; H = f[3]; }
    else { var dims = boxDims(box); W = dims.W; H = dims.H; fy = dims.y0; }
    var n = 0;
    (d.text || []).forEach(function (t) {
      var name = t.src.split('-').slice(1).join('-');
      if (only && name !== only) return;
      if (frameRef && (t.x < fx || t.y < fy || t.x + t.w > fx + W || t.y + t.h > fy + H)) return;
      if (!only && !frameRef && box.parentElement.querySelector('[data-only="' + name + '"]')) return;
      var el = document.createElement('span');
      el.className = 'piece' + (t.kind === 'static' ? '' : t.kind === 'mono' ? ' mono' : ' rv ' + (REVEAL[t.kind] || 'r-fade'));
      el.setAttribute('data-src', t.src);
      placeRect(el, t.x - fx, t.y - fy, t.w, t.h, W, H);
      var url = 'assets/web/text-' + t.src;
      el.style.setProperty('--img', 'url("' + url + '.png?v=5")');
      el.innerHTML = '<picture><source srcset="' + url + '.webp?v=5" type="image/webp">' +
        '<img src="' + url + '.png?v=5" alt="" decoding="async" draggable="false"></picture>';
      if (key === 's1t') el.setAttribute('data-intro', ++n);
      pieceBySrc[t.src] = { el: el, t: t };
      box.appendChild(el);
    });
  });
  $$('[data-place]').forEach(function (el) {
    var r = placeOf(el.getAttribute('data-place')), dims = boxDims(el);
    placeRect(el, r[0], r[1] - dims.y0 + (+el.getAttribute('data-dy') || 0), r[2], r[3], dims.W, dims.H);
  });
  $$('[data-place-text]').forEach(function (el) {
    var t = pieceBySrc[el.getAttribute('data-place-text')].t, dims = boxDims(el);
    var pad = +el.getAttribute('data-pad') || 0;
    placeRect(el, t.x - pad, t.y - dims.y0 - pad, t.w + 2 * pad, t.h + 2 * pad, dims.W, dims.H);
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
      if (key === 's1:tl') {            // relative to the 941x1672 intro box
        st.left = (gx / 941 * 100) + '%';
        st.top = (gy / 1672 * 100) + '%';
        st.width = (gw / 941 * 100) + '%';
        st.height = (gh / 1672 * 100) + '%';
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

  // design aid: ?align lays each original image over its section to check placement
  if (params.has('align')) {
    [['.intro-box', '01-envelope.png', 1672], ['.s2', '02-invitation.jpg', 1920], ['.s3', '03-save-the-date.jpg', 1920],
     ['.s4', '04-venue.jpg', 1920], ['.s5', '05-closing.jpg', 1920]].forEach(function (a) {
      var host = $(a[0]), ov = new Image();
      var H = +(host.getAttribute('data-h') || 1920);
      ov.src = 'assets/originals/' + a[1];
      ov.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:' + (a[2] / H * 100) +
        '%;opacity:.45;z-index:9;pointer-events:none;mix-blend-mode:multiply';
      host.appendChild(ov);
    });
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
    ]).then(function () {
      // decode the full-size card for the lift-off now, not at the moment it is needed
      var s = card.querySelector('img');
      flightImg.src = s.currentSrc || s.src;
      return flightImg.decode ? flightImg.decode().catch(function () {}) : null;
    });
  }

  /* ================================================================ envelope
     Choreography follows the reference render (rukhsati-invite.mp4 / EnvelopeAndCard.tsx):
     3D fly-in -> tap -> seal pressed -> flap folds back -> card slides straight out ->
     card lifts off towards the camera while the envelope swings away -> card settles
     exactly onto the invitation page. Same keyframes, easing curves and camera. */
  var envFly = $('.env-fly'), envStage = $('.env-stage'), envelope = $('.envelope');
  var flap = $('.env-flap'), seal = $('.seal'), card = $('.card'), hint = $('.tap-hint');
  var canOpen = false, opened = false;

  function bezier(p1x, p1y, p2x, p2y) {
    function A(a1, a2) { return 1 - 3 * a2 + 3 * a1; }
    function B(a1, a2) { return 3 * a2 - 6 * a1; }
    function Cc(a1) { return 3 * a1; }
    function at(t, a1, a2) { return ((A(a1, a2) * t + B(a1, a2)) * t + Cc(a1)) * t; }
    function slope(t, a1, a2) { return 3 * A(a1, a2) * t * t + 2 * B(a1, a2) * t + Cc(a1); }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 8; i++) {
        var sl = slope(t, p1x, p2x);
        if (Math.abs(sl) < 1e-6) break;
        t -= (at(t, p1x, p2x) - x) / sl;
      }
      return at(Math.min(1, Math.max(0, t)), p1y, p2y);
    };
  }
  var easeInOut = bezier(0.45, 0, 0.25, 1), easeOut = bezier(0.16, 1, 0.3, 1), easeIn = bezier(0.5, 0, 0.75, 0);
  function clamp01(x) { return Math.min(1, Math.max(0, x)); }
  function prog(t, a, b, e) { return (e || easeInOut)(clamp01((t - a) / (b - a))); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  var KEYS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 's'];
  function P(x, y, z, rx, ry, rz, s) { return { x: x, y: y, z: z, rx: rx, ry: ry, rz: rz, s: s }; }
  // cubic Hermite through keyframes; zero velocity at the ends, smooth through the middle
  function pathAt(t, ks) {
    var T0 = ks[0][0], T1 = ks[ks.length - 1][0];
    if (t <= T0) return ks[0][1];
    if (t >= T1) return ks[ks.length - 1][1];
    var i = 0;
    while (t > ks[i + 1][0]) i++;
    var ta = ks[i][0], a = ks[i][1], tb = ks[i + 1][0], b = ks[i + 1][1];
    var h = tb - ta, u = (t - ta) / h;
    var h00 = 2 * u * u * u - 3 * u * u + 1, h10 = u * u * u - 2 * u * u + u;
    var h01 = -2 * u * u * u + 3 * u * u, h11 = u * u * u - u * u;
    var out = {};
    KEYS.forEach(function (k) {
      function tan(j) {
        if (j === 0 || j === ks.length - 1) return 0;
        return (ks[j + 1][1][k] - ks[j - 1][1][k]) / (ks[j + 1][0] - ks[j - 1][0]);
      }
      out[k] = h00 * a[k] + h10 * h * tan(i) + h01 * b[k] + h11 * h * tan(i + 1);
    });
    return out;
  }
  function css(p) {
    return 'translate3d(' + p.x.toFixed(2) + 'px,' + p.y.toFixed(2) + 'px,' + p.z.toFixed(2) + 'px) rotateZ(' +
      p.rz.toFixed(4) + 'rad) rotateX(' + p.rx.toFixed(4) + 'rad) rotateY(' + p.ry.toFixed(4) + 'rad) scale(' + p.s.toFixed(4) + ')';
  }
  // the reference works in a 1080-wide frame with y pointing up; convert to CSS pixels (y down)
  function toCss(k) { return function (x, y, z, rx, ry, rz, s) { return P(x * k, -y * k, z * k, -rx, ry, -rz, s); }; }
  function play(dur, fn) {
    return new Promise(function (res) {
      var t0 = null;
      function f(now) {
        if (t0 === null) t0 = now;
        var t = Math.min((now - t0) / 1000, dur);
        fn(t);
        if (t < dur) requestAnimationFrame(f); else res();
      }
      requestAnimationFrame(f);
    });
  }
  // camera for the envelope: same field of view as the reference (camera 2400 px from a 1920 frame)
  function stageCamera() {
    var k = $('.intro-box').offsetWidth / 1080;
    var r = envStage.getBoundingClientRect();
    envStage.style.perspective = (2400 * k) + 'px';
    envStage.style.perspectiveOrigin = (window.innerWidth / 2 - r.left) + 'px ' + (window.innerHeight / 2 - r.top) + 'px';
    return k;
  }

  async function flyIn() {
    envFly.classList.add('landed');
    if (REDUCE) { envFly.animate && envFly.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700 }); return sleep(700); }
    var C = toCss(stageCamera());
    var ks = [                              // poses relative to where the envelope lands
      [0, C(-600, -930, 120, -0.8, 0.7, 0.95, 0.72)],
      [0.87, C(-230, -400, 70, -0.55, 0.45, 0.62, 0.8)],
      [1.29, C(-90, -230, 40, -0.36, 0.28, 0.4, 0.88)],
      [1.89, C(12, -80, 14, -0.1, 0.06, 0.1, 0.97)],
      [2.58, C(6, -6, 3, 0.03, -0.025, -0.03, 1.004)],
      [3.0, P(0, 0, 0, 0, 0, 0, 1)]
    ];
    envFly.style.transform = css(ks[0][1]);
    await play(3.0, function (t) { envFly.style.transform = css(pathAt(t, ks)); });
    envFly.style.transform = '';
  }

  function revealIntroText() {
    $$('[data-intro]', intro).forEach(function (el) {
      var k = +el.getAttribute('data-intro');
      el.style.setProperty('--d', ((k - 1) * 950) + 'ms');
      el.classList.add('in');
    });
  }

  async function startIntro() {
    revealIntroText();
    await sleep(REDUCE ? 300 : 1700);
    await flyIn();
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

    // 1. the wax seal is pressed (sparkles), then rides up with the flap
    var c = centerOf(seal);
    Sparkles.burst(c.x, c.y, { count: 18, pearls: 9, spread: 1 });
    if (seal.animate) {
      seal.animate([
        { transform: 'translate(-50%,-50%) translateZ(1px) scale(1)' },
        { transform: 'translate(-50%,-50%) translateZ(1px) scale(.86)' },
        { transform: 'translate(-50%,-50%) translateZ(1px) scale(1)' }
      ], { duration: 350, easing: 'ease-in-out' });
    }
    await sleep(250);

    // 2. the flap hinges open and folds back past vertical (1.2 s)
    await play(REDUCE ? 0.01 : 1.2, function (t) {
      var a = 188 * easeInOut(t / 1.2);
      flap.style.transform = 'rotateX(' + a.toFixed(2) + 'deg)';
      if (a > 90) flap.classList.add('behind');
    });
    flap.classList.add('behind');
    if (TRANSITION === 'grow') prepareFlight();   // lay out the flying card while nothing else moves
    await sleep(REDUCE ? 0 : 400);

    // 3. the card slides straight up, fully out of the envelope (1.5 s)
    await play(REDUCE ? 0.01 : 1.5, function (t) {
      var r = easeInOut(t / 1.5);
      card.style.transform = 'translateY(' + lerp(36.7, -70.3, r).toFixed(3) + '%) rotate(' + (0.015 * Math.sin(r * Math.PI)).toFixed(4) + 'rad)';
    });

    // 4. hand over to Section 2
    if (TRANSITION === 'fade') return fadeTransition();
    if (TRANSITION === 'bloom') return bloomTransition();
    return flightTransition();
  }

  envelope.addEventListener('click', openEnvelope);
  envelope.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEnvelope(); }
  });
  // tapping anywhere on the intro (not just the envelope) opens it once it has landed
  intro.addEventListener('click', function (e) { if (!envelope.contains(e.target)) openEnvelope(); });
  intro.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });

  /* The flying copy of the card is built ahead of time (its image decoded during loading and
     the element laid out, invisible, while the flap opens) so the hand-off from the card in
     the envelope to the flying card happens on the very next frame, with no stall. */
  var flightImg = new Image();
  flightImg.alt = '';
  flightImg.decoding = 'async';
  var flightCard = null;
  function prepareFlight() {
    if (flightCard) return flightCard;
    var layer = $('#grow-layer');
    layer.classList.add('on');
    var Wc = layer.getBoundingClientRect().width;
    layer.style.perspective = (2400 * Wc / 1080) + 'px';
    layer.style.perspectiveOrigin = '50% 50%';
    flightCard = document.createElement('div');
    flightCard.className = 'flight-card';
    flightCard.style.opacity = '0';
    flightCard.style.transform = 'translate3d(0,0,0) scale(.3)';
    flightCard.appendChild(flightImg);
    layer.appendChild(flightCard);
    return flightCard;
  }

  /* 'grow' (default): the card lifts off towards the camera with a tilt while the envelope swings
     round and falls away, then the card straightens and settles exactly onto the invitation page */
  async function flightTransition() {
    var layer = $('#grow-layer');
    window.scrollTo(0, 0);
    layoutArt();
    layer.classList.add('on');
    var L = layer.getBoundingClientRect();
    var Wc = L.width, vh = L.height, Hc = Wc * 1920 / 1080;
    var kc = Wc / 1080, C = toCss(kc), Ce = toCss($('.intro-box').offsetWidth / 1080);
    layer.style.perspective = (2400 * kc) + 'px';
    layer.style.perspectiveOrigin = '50% 50%';

    var r = card.getBoundingClientRect();
    var fc = prepareFlight();               // already built, decoded and composited: no hitch
    fc.style.top = ((vh - Hc) / 2) + 'px';

    // the reference card is 2.3x taller than wide; keep its top edge where the reference has it
    function K(x, y, z, rx, ry, rz, s) { var top = y + s * 2447 / 2; return C(x, top - s * 1891.6 / 2, z, rx, ry, rz, s); }
    var ks = [
      [0, P(r.left + r.width / 2 - (L.left + Wc / 2), r.top + r.height / 2 - (L.top + vh / 2), 0, 0, 0, 0, r.width / Wc)],
      [0.63, K(110, 300, 150, -0.28, 0.3, -0.3, 0.5)],
      [1.4, K(70, -330, 300, -0.5, 0.16, -0.2, 0.72)],
      [2.39, K(30, -820, 160, -0.3, 0.05, -0.12, 0.92)],
      [3.2, K(12, -760, 50, -0.12, 0, -0.07, 1)],
      [4.2, P(0, Hc / 2 - vh / 2, 0, 0, 0, 0, 1)]   // top edge on the top of the page, full width
    ];
    fc.style.transform = css(ks[0][1]);
    fc.style.opacity = '1';
    card.style.visibility = 'hidden';

    var faded = false;
    await play(4.2, function (t) {
      fc.style.transform = css(pathAt(t, ks));
      var sh = 0.32 * clamp01((t - 0.2) / 1.2) * (1 - clamp01((t - 3.4) / 0.8));
      fc.style.boxShadow = '0 ' + (30 * kc * 3).toFixed(1) + 'px ' + (70 * kc * 3).toFixed(1) + 'px rgba(60,35,50,' + sh.toFixed(3) + ')';
      // the envelope swings round (we see its side) and falls back, down and left, out of frame
      var e = easeIn(clamp01(t / 2.0)), back = prog(t, 0, 1.2, easeOut);
      envFly.style.transform = css(Ce(lerp(0, -780, e), lerp(0, -900, e), lerp(0, -380, back),
        lerp(0, -0.15, e), lerp(0, 1.25, prog(t, 0, 1.4)), lerp(0, 0.2, e), 1));
      envFly.style.opacity = (1 - clamp01((t - 1.7) / 0.5)).toFixed(3);
      if (t > 3.2 && !faded) { faded = true; intro.classList.add('fade-out'); }
    });

    // landed exactly on the invitation page: hand over to it, then (only now that the card is
    // completely out and in position) its lettering writes itself in, line by line
    intro.classList.add('gone');
    var fade = fc.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease', fill: 'forwards' });
    await fade.finished;
    layer.classList.remove('on');
    unlock();
    layer.innerHTML = '';
  }

  /* 'bloom': a soft cream light opens out of the card and fills the screen,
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
  var STEP = 380;                          // gap between lines as they reveal
  function startReveals() {
    var targets = $$('#main .rv').filter(function (el) { return !el.closest('.sign'); });
    if (!('IntersectionObserver' in window)) { targets.forEach(function (el) { el.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      var batch = entries.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
      batch.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
      batch.forEach(function (el, i) {
        el.style.setProperty('--d', (i * STEP) + 'ms');
        el.classList.add('in');
        penTrail(el, i * STEP);
        io.unobserve(el);
      });
      if (batch.length) showScrollCue(batch.length * STEP + 2200);
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    targets.forEach(function (el) { io.observe(el); });

    // closing sign: drop + pendulum, then its lines, then a sparkle shower
    var signIO = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) { signIO.disconnect(); dropSign(); }
    }, { threshold: 0.2 });
    signIO.observe($('.sign'));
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
    var lines = $$('.sign .rv');
    var step = 420;
    lines.forEach(function (el, i) { el.style.setProperty('--d', (i * step) + 'ms'); el.classList.add('in'); penTrail(el, i * step); });
    setTimeout(function () { Sparkles.shower(REDUCE ? 12 : 52); }, lines.length * step + 1200);
  }

  /* a few tiny sparkles ride along the tip of the "pen" while a hand-written line writes in */
  var WRITE_MS = 2600;                         // matches --wd in style.css
  function penTrail(el, delay) {
    if (REDUCE || !el.classList.contains('r-script')) return;
    var t0 = performance.now() + delay, last = 0;
    function tick(now) {
      if (now < t0) { requestAnimationFrame(tick); return; }
      var p = (now - t0) / WRITE_MS;
      if (p >= 1) return;
      if (now - last > 110) {
        last = now;
        var b = el.getBoundingClientRect();
        if (b.bottom > 0 && b.top < window.innerHeight) {
          var e = easeInOut(p);
          Sparkles.burst(b.left + b.width * (e * 1.04 - 0.02), b.top + b.height * (0.35 + Math.random() * 0.35),
            { count: 2, pearls: Math.random() < 0.4 ? 1 : 0, spread: 0.22, size: 0.55, max: 0.55 });
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* gentle "scroll" cue once the invitation has written itself in; gone after the first scroll */
  var cueShown = false;
  function showScrollCue(after) {
    if (cueShown || window.scrollY > 40) return;
    cueShown = true;
    var cue = $('#scroll-cue');
    var t = setTimeout(function () { if (window.scrollY < 40) cue.classList.add('show'); }, after);
    window.addEventListener('scroll', function hide() {
      if (window.scrollY > 40) { clearTimeout(t); cue.classList.remove('show'); window.removeEventListener('scroll', hide); }
    }, { passive: true });
  }

  /* smoother scrolling with a mouse wheel / trackpad: the page glides to where the wheel sends
     it instead of jumping in steps. Touch screens keep their own natural momentum scrolling. */
  function smoothWheel() {
    if (REDUCE || !window.matchMedia('(pointer: fine)').matches) return;
    var target = window.scrollY, current = target, running = false;
    function step() {
      current += (target - current) * 0.11;
      if (Math.abs(target - current) < 0.5) { current = target; running = false; }
      window.scrollTo(0, current);
      if (running) requestAnimationFrame(step);
    }
    window.addEventListener('wheel', function (e) {
      if (e.ctrlKey || html.classList.contains('is-locked')) return;
      if (e.target.closest && e.target.closest('.cal-menu, .scratch')) return;
      e.preventDefault();
      var unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (!running) { current = window.scrollY; target = current; }
      target = Math.max(0, Math.min(max, target + e.deltaY * unit));
      if (!running) { running = true; requestAnimationFrame(step); }
    }, { passive: false });
    // keyboard, scrollbar or anchor jumps: follow them
    window.addEventListener('scroll', function () { if (!running) { target = current = window.scrollY; } }, { passive: true });
  }
  smoothWheel();

  /* ---------------- parallax + scroll sparkles */
  function startScrollFx() {
    $$('#main .lace').forEach(function (el, i) { el.setAttribute('data-para', i % 2 ? '-0.035' : '0.035'); });
    var paraEls = $$('#main .fl[data-para], #main .lace[data-para]');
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
    var dateEl = pieceBySrc['s3-date'].el;
    var mono = pieceBySrc['s3-monogram'] && pieceBySrc['s3-monogram'].el;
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
        if (mono) setTimeout(function () { mono.classList.add('show'); }, 400);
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
