/* ---------------------------------------------------------------------
   scratch.js — lace scratch card over the date.
   new ScratchCard(canvas, { texture: 'url', onReveal: fn, threshold: .5 })
   --------------------------------------------------------------------- */
(function () {
  'use strict';

  function ScratchCard(canvas, opts) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
    this.opts = opts || {};
    this.threshold = this.opts.threshold || 0.5;
    this.done = false;
    this.moves = 0;
    this.last = null;
    this.tex = null;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    var self = this;
    if (this.opts.texture) {
      var img = new Image();
      img.onload = function () { self.tex = img; self.draw(); };
      img.src = this.opts.texture;
    }
    this.draw();

    canvas.addEventListener('pointerdown', function (e) { self.down(e); });
    canvas.addEventListener('pointermove', function (e) { self.move(e); });
    canvas.addEventListener('pointerup', function (e) { self.up(e); });
    canvas.addEventListener('pointercancel', function (e) { self.up(e); });
    canvas.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); self.reveal(); }
    });
    // stop iOS from scrolling while scratching (touch-action: none covers the rest)
    canvas.addEventListener('touchmove', function (e) { if (!self.done) e.preventDefault(); }, { passive: false });

    var w0 = 0;
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () {
        var w = canvas.clientWidth;
        if (!self.done && Math.abs(w - w0) > 1) { w0 = w; self.draw(); }
      }).observe(canvas);
    }
  }

  ScratchCard.prototype.draw = function () {
    if (this.done) return;
    var c = this.c, ctx = this.ctx, d = this.dpr;
    var w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    c.width = Math.round(w * d); c.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    var r = Math.min(12, h * 0.25);

    ctx.save();
    roundRect(ctx, 0, 0, w, h, r);
    ctx.clip();
    // base
    var base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#efe4f2'); base.addColorStop(1, '#e2d2e8');
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    // lace texture: centre motif of the band, tiled across
    if (this.tex) {
      var t = this.tex;
      var sh = t.height * 0.62, sy = t.height * 0.19;        // inner part of the band
      var scale = h / sh;
      var sw = Math.min(t.width, w / scale);
      var tileW = sw * scale;
      for (var x = -((tileW - w) / 2 % tileW); x < w; x += tileW) {
        ctx.drawImage(t, (t.width - sw) / 2, sy, sw, sh, x, 0, tileW, h);
      }
    }
    // soft sheen
    var sheen = ctx.createLinearGradient(0, 0, w, h);
    sheen.addColorStop(0, 'rgba(255,255,255,.35)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(255,255,255,.25)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // border
    ctx.strokeStyle = 'rgba(139,106,156,.55)'; ctx.lineWidth = 1;
    roundRect(ctx, 0.5, 0.5, w - 1, h - 1, r); ctx.stroke();

    // pearls along the top and bottom edges
    var pr = Math.max(1.8, h * 0.045);
    var gap = pr * 3.4;
    var n = Math.floor((w - r * 2) / gap);
    var off = (w - (n - 1) * gap) / 2;
    for (var i = 0; i < n; i++) {
      pearl(ctx, off + i * gap, pr + 2.5, pr);
      pearl(ctx, off + i * gap, h - pr - 2.5, pr);
    }

    // hint pill
    var fs = Math.max(11, Math.min(16, h * 0.2));
    ctx.font = '600 ' + fs + 'px "Cormorant Garamond", Georgia, serif';
    var label = 'SCRATCH TO REVEAL ✦';
    if (ctx.letterSpacing !== undefined) ctx.letterSpacing = (fs * 0.16) + 'px';
    var tw = ctx.measureText(label).width;
    var pw = tw + fs * 2, ph = fs * 2;
    ctx.fillStyle = 'rgba(251,246,242,.9)';
    roundRect(ctx, (w - pw) / 2, (h - ph) / 2, pw, ph, ph / 2); ctx.fill();
    ctx.strokeStyle = 'rgba(139,106,156,.4)'; ctx.stroke();
    ctx.fillStyle = '#8B6A9C';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 1);
    if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
  };

  function pearl(ctx, x, y, r) {
    var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#f3eaf2'); g.addColorStop(1, '#c4afcf');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  ScratchCard.prototype.pos = function (e) {
    var b = this.c.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  ScratchCard.prototype.down = function (e) {
    if (this.done) return;
    e.preventDefault();
    try { this.c.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    this.last = this.pos(e);
    this.stamp(this.last.x, this.last.y);
  };

  ScratchCard.prototype.move = function (e) {
    if (this.done || !this.last) return;
    var p = this.pos(e);
    var dx = p.x - this.last.x, dy = p.y - this.last.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var step = 4;
    for (var s = step; s <= dist; s += step) {
      this.stamp(this.last.x + dx * s / dist, this.last.y + dy * s / dist);
    }
    this.stamp(p.x, p.y);
    this.last = p;
    if (++this.moves % 6 === 0) this.check();
  };

  ScratchCard.prototype.up = function () {
    if (!this.last) return;
    this.last = null;
    this.check();
  };

  /* soft round brush */
  ScratchCard.prototype.stamp = function (x, y) {
    var ctx = this.ctx;
    var r = Math.max(16, this.c.clientHeight * 0.32);
    ctx.globalCompositeOperation = 'destination-out';
    var g = ctx.createRadialGradient(x, y, r * 0.35, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  };

  ScratchCard.prototype.check = function () {
    if (this.done) return;
    var c = this.c;
    var data;
    try { data = this.ctx.getImageData(0, 0, c.width, c.height).data; } catch (err) { return; }
    var clear = 0, total = 0, stride = 4 * 6;
    for (var i = 3; i < data.length; i += stride) { total++; if (data[i] < 90) clear++; }
    if (total && clear / total >= this.threshold) this.reveal();
  };

  ScratchCard.prototype.reveal = function () {
    if (this.done) return;
    this.done = true;
    this.c.classList.add('cleared');
    this.c.setAttribute('aria-hidden', 'true');
    this.c.tabIndex = -1;
    if (this.opts.onReveal) this.opts.onReveal();
  };

  window.ScratchCard = ScratchCard;
})();
