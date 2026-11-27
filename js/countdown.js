/* ---------------------------------------------------------------------
   countdown.js — Days · Hours · Minutes · Seconds to the celebration.
   Target is hard-coded in IST: 20 December 2026, 8:30 PM (+05:30).
   --------------------------------------------------------------------- */
(function () {
  'use strict';

  var TARGET = new Date('2026-12-20T20:30:00+05:30');

  function parts(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return {
      days: Math.floor(s / 86400),
      hours: Math.floor((s % 86400) / 3600),
      minutes: Math.floor((s % 3600) / 60),
      seconds: s % 60
    };
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function Countdown(root, target) {
    this.root = root;
    this.target = target || TARGET;
    this.vals = {};
    this.timer = 0;
    var self = this;
    root.querySelectorAll('.cd-unit').forEach(function (u) {
      self.vals[u.getAttribute('data-unit')] = { el: u.querySelector('.cd-val'), v: null };
    });
    this.tick(true);
  }

  Countdown.prototype.set = function (unit, value, instant) {
    var slot = this.vals[unit];
    if (!slot || slot.v === value) return;
    slot.v = value;
    var el = slot.el;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (instant || reduce || document.hidden) {
      el.innerHTML = '<span>' + value + '</span>';
      return;
    }
    // soft roll: old number rises and fades, new one rolls up from below
    var old = el.querySelectorAll('span');
    old.forEach(function (s) {
      s.classList.add('leave');
      setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 650);
    });
    var span = document.createElement('span');
    span.className = 'enter';
    span.textContent = value;
    el.appendChild(span);
    // next frame: let it roll in
    requestAnimationFrame(function () { requestAnimationFrame(function () { span.classList.remove('enter'); }); });
  };

  Countdown.prototype.tick = function (instant) {
    var self = this;
    var left = this.target.getTime() - Date.now();
    if (left <= 0) {
      this.root.querySelector('.cd-grid').hidden = true;
      this.root.querySelector('.cd-done').hidden = false;
      return;
    }
    var p = parts(left);
    this.set('days', String(p.days), instant);
    this.set('hours', pad(p.hours), instant);
    this.set('minutes', pad(p.minutes), instant);
    this.set('seconds', pad(p.seconds), instant);
    // re-align to the next whole second
    this.timer = setTimeout(function () { self.tick(false); }, 1000 - (Date.now() % 1000) + 15);
  };

  Countdown.TARGET = TARGET;
  Countdown.parts = parts;
  window.Countdown = Countdown;
})();
