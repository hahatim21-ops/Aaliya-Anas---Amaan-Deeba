/* ---------------------------------------------------------------------
   sparkles.js — one full-screen canvas (pointer-events: none) for
   tap bursts, scroll sparkles, ambient drift and falling petals.
   Exposes window.Sparkles.
   --------------------------------------------------------------------- */
(function () {
  'use strict';

  var canvas = document.getElementById('sparkles');
  var ctx = canvas.getContext('2d');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var W = 0, H = 0;
  var parts = [];
  var running = false;
  var last = 0;
  var MAX = 260;

  var COLORS = ['#B79BC9', '#C9B1D9', '#E3C98F', '#F1DFB4', '#FFFFFF'];
  var PETALS = ['#C7AED6', '#B79BC9', '#D9C6E4'];

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize, { passive: true });
  resize();

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }

  /* the column bounds (sparkles at the edges of the phone column on desktop) */
  function colBounds() {
    var cw = Math.min(W, 480);
    var x0 = (W - cw) / 2;
    return { x0: x0, x1: x0 + cw };
  }

  function add(p) {
    if (parts.length > MAX) parts.shift();
    parts.push(p);
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
  }

  function star(x, y, o) {
    o = o || {};
    var a = o.angle != null ? o.angle : rand(0, Math.PI * 2);
    var sp = o.speed != null ? o.speed : rand(60, 230);
    add({
      type: 'star', x: x, y: y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift || 0),
      g: o.g != null ? o.g : 60, drag: o.drag || 2.4,
      r: o.r || rand(3, 7.5), rot: rand(0, Math.PI), vr: rand(-3, 3),
      color: o.color || pick(COLORS), life: 0, max: o.max || rand(0.55, 0.85),
      tw: rand(10, 18)
    });
  }

  function pearl(x, y, o) {
    o = o || {};
    var a = rand(0, Math.PI * 2), sp = rand(40, 170);
    add({
      type: 'pearl', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      g: 120, drag: 2.2, r: o.r || rand(1.6, 3.2),
      life: 0, max: o.max || rand(0.6, 0.85)
    });
  }

  /* tap / programmatic burst */
  function burst(x, y, opts) {
    opts = opts || {};
    var n = opts.count || 12;
    var spread = opts.spread || 1;
    for (var i = 0; i < n; i++) {
      star(x, y, { speed: rand(70, 240) * spread, r: rand(3, 7.5) * (opts.size || 1), max: opts.max });
    }
    var pn = opts.pearls != null ? opts.pearls : Math.round(n * 0.5);
    for (var j = 0; j < pn; j++) pearl(x, y, { max: opts.max });
  }

  /* a few stars near the edges of the column while scrolling */
  function edge(dir) {
    if (reduce) return;
    var b = colBounds();
    var n = 1 + (Math.random() < 0.5 ? 1 : 0);
    for (var i = 0; i < n; i++) {
      var left = Math.random() < 0.5;
      var x = left ? b.x0 + rand(6, 34) : b.x1 - rand(6, 34);
      var y = rand(H * 0.12, H * 0.88);
      star(x, y, { speed: rand(10, 40), angle: dir > 0 ? -Math.PI / 2 : Math.PI / 2, g: 0, drag: 1, r: rand(2.5, 5), max: rand(0.6, 0.9) });
    }
  }

  /* gentle shower from the top of the column */
  function shower(count) {
    var b = colBounds();
    count = count || 46;
    for (var i = 0; i < count; i++) {
      (function (k) {
        setTimeout(function () {
          var x = rand(b.x0 + 10, b.x1 - 10);
          if (Math.random() < 0.72) {
            add({
              type: 'star', x: x, y: rand(-20, H * 0.2), vx: rand(-14, 14), vy: rand(40, 110),
              g: 18, drag: 0.2, r: rand(2.5, 6.5), rot: rand(0, 3), vr: rand(-2, 2),
              color: pick(COLORS), life: 0, max: rand(2.2, 3.6), tw: rand(6, 12)
            });
          } else {
            add({
              type: 'pearl', x: x, y: rand(-20, H * 0.15), vx: rand(-10, 10), vy: rand(50, 110),
              g: 20, drag: 0.2, r: rand(1.6, 3), life: 0, max: rand(2.2, 3.4)
            });
          }
        }, k * 55);
      })(i);
    }
  }

  /* ambient: very sparse drifting sparkles + an occasional falling petal */
  var ambientOn = false, ambientTimer = 0, petalTimer = 0;
  function ambientSparkle() {
    if (!ambientOn) return;
    if (!document.hidden) {
      var b = colBounds();
      add({
        type: 'star', x: rand(b.x0 + 8, b.x1 - 8), y: rand(H * 0.05, H * 0.95),
        vx: rand(-6, 6), vy: rand(-14, -4), g: 0, drag: 0, r: rand(2, 4.2),
        rot: rand(0, 3), vr: rand(-1, 1), color: pick(COLORS), life: 0, max: rand(1.6, 2.6), tw: rand(3, 6), soft: true
      });
    }
    ambientTimer = setTimeout(ambientSparkle, rand(900, 1700));
  }
  function ambientPetal() {
    if (!ambientOn) return;
    if (!document.hidden) {
      var b = colBounds();
      add({
        type: 'petal', x: rand(b.x0 + 20, b.x1 - 20), y: -20,
        vx: rand(-8, 8), vy: rand(26, 40), g: 0, drag: 0, r: rand(5, 8),
        rot: rand(0, 6), vr: rand(-1.2, 1.2), phase: rand(0, 6), color: pick(PETALS),
        life: 0, max: (H + 60) / 30
      });
    }
    petalTimer = setTimeout(ambientPetal, rand(6500, 11000));
  }
  function ambient(on) {
    if (reduce) return;
    if (on && !ambientOn) {
      ambientOn = true;
      ambientTimer = setTimeout(ambientSparkle, 800);
      petalTimer = setTimeout(ambientPetal, 3500);
    } else if (!on) {
      ambientOn = false; clearTimeout(ambientTimer); clearTimeout(petalTimer);
    }
  }

  /* ------------------------------------------------ drawing */
  function drawStar(p, alpha) {
    var r = p.r;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = alpha;
    // soft glow
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
    g.addColorStop(0, hexA(p.color, 0.55));
    g.addColorStop(1, hexA(p.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2); ctx.fill();
    // 4-point star
    var k = r * 0.22;
    ctx.fillStyle = p.color === '#FFFFFF' ? '#FFFFFF' : p.color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(k, -k, r, 0);
    ctx.quadraticCurveTo(k, k, 0, r);
    ctx.quadraticCurveTo(-k, k, -r, 0);
    ctx.quadraticCurveTo(-k, -k, 0, -r);
    ctx.fill();
    // white core
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPearl(p, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    var g = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.1, p.x, p.y, p.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.6, '#f4ecf3');
    g.addColorStop(1, '#cdb9d6');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPetal(p, alpha) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(p.life * 1.7 + p.phase))); // tumbling
    ctx.globalAlpha = alpha * 0.8;
    var g = ctx.createLinearGradient(-p.r, 0, p.r, 0);
    g.addColorStop(0, p.color);
    g.addColorStop(1, '#efe4f4');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-p.r, 0);
    ctx.bezierCurveTo(-p.r * 0.5, -p.r * 0.9, p.r * 0.6, -p.r * 0.75, p.r, 0);
    ctx.bezierCurveTo(p.r * 0.6, p.r * 0.75, -p.r * 0.5, p.r * 0.9, -p.r, 0);
    ctx.fill();
    ctx.restore();
  }

  var hexCache = {};
  function hexA(hex, a) {
    var c = hexCache[hex];
    if (!c) {
      var n = parseInt(hex.slice(1), 16);
      c = hexCache[hex] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function tick(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    ctx.clearRect(0, 0, W, H);
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life += dt;
      var t = p.life / p.max;
      if (t >= 1 || p.y > H + 40) { parts.splice(i, 1); continue; }
      if (p.type === 'petal') {
        p.x += (p.vx + Math.sin(p.life * 1.3 + p.phase) * 18) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        var pa = Math.min(1, p.life / 1.2) * Math.min(1, (1 - t) * 6);
        drawPetal(p, pa);
        continue;
      }
      var damp = Math.exp(-p.drag * dt);
      p.vx *= damp; p.vy = p.vy * damp + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type === 'star') {
        p.rot += p.vr * dt;
        // pop in, twinkle, fade
        var pop = Math.min(1, t * 6);
        var tw = 0.75 + 0.25 * Math.sin(p.life * p.tw);
        var fade = p.soft ? Math.sin(Math.PI * t) : (1 - t) * (1 - t);
        var scale = p.soft ? 1 : (0.4 + 0.6 * pop) * (1 - 0.3 * t);
        var r0 = p.r; p.r = r0 * scale;
        drawStar(p, Math.max(0, fade * tw * pop));
        p.r = r0;
      } else {
        drawPearl(p, Math.max(0, (1 - t)));
      }
    }
    if (parts.length) requestAnimationFrame(tick);
    else { running = false; ctx.clearRect(0, 0, W, H); }
  }

  /* taps anywhere (never blocks: canvas has pointer-events none) */
  document.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.classList && e.target.classList.contains('scratch')) return;
    burst(e.clientX, e.clientY, { count: reduce ? 5 : 10, pearls: reduce ? 2 : 5 });
  }, { passive: true });

  window.Sparkles = { burst: burst, edge: edge, shower: shower, ambient: ambient };
})();
