/* 2027 혜택·지원금 지도 — 클라이언트 스크립트 (의존성 0)
   - D-day 자동 계산 (KST)
   - 내 혜택 10초 계산기
   - 달력·목록 필터
   - 요약 복사 + 토스트 */
(function () {
  'use strict';

  var GAUGE_MAX = 10000000;
  var DAY_MS = 86400000;

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* 오늘 날짜를 한국 시간(UTC+9) 기준 YYYY-MM-DD 로 */
  function kstToday(nowMs) {
    var ms = (nowMs == null ? Date.now() : nowMs) + 9 * 3600 * 1000;
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function dateToDays(iso) {
    var p = String(iso).slice(0, 10).split('-');
    return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY_MS);
  }

  /* D-day 텍스트: 마감(date) / 시작(opens) 구분 */
  function ddayText(iso, kind, todayIso) {
    var today = todayIso || kstToday();
    var days = dateToDays(iso) - dateToDays(today);
    if (kind === 'opens') {
      if (days < 0) return '시작됨';
      if (days === 0) return '오늘 시작';
      return 'D-' + days + ' 시작';
    }
    if (days < 0) return '마감';
    if (days === 0) return 'D-DAY';
    return 'D-' + days;
  }

  function updateDdays(root) {
    var scope = root || document;
    var today = kstToday();
    var nodes = scope.querySelectorAll('[data-deadline]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var kind = el.getAttribute('data-kind') || 'deadline';
      var iso = el.getAttribute('data-deadline');
      var txt = ddayText(iso, kind, today);
      var target = el.querySelector ? (el.querySelector('[data-dday]') || el) : el;
      if (target.textContent !== txt) target.textContent = txt;
      var days = dateToDays(iso) - dateToDays(today);
      if (el.classList && el.classList.contains('dday-card')) {
        el.classList.remove('tone-hot', 'tone-warm', 'tone-cool', 'tone-soon', 'tone-muted');
        if (kind === 'opens') {
          el.classList.add(days <= 7 ? 'tone-hot' : 'tone-soon');
        } else if (days < 0) {
          el.classList.add('tone-muted');
        } else {
          el.classList.add(days <= 7 ? 'tone-hot' : (days <= 14 ? 'tone-warm' : 'tone-cool'));
        }
      }
      if (el.classList && el.classList.contains('mini-dday') && days < 0) {
        el.style.display = 'none';
      }
    }
    var todayEls = scope.querySelectorAll('[data-today]');
    for (var j = 0; j < todayEls.length; j++) {
      todayEls[j].textContent = '오늘 ' + today + ' (KST) 기준';
    }
  }

  /* ---------- 계산기 ---------- */
  function householdKey(house) {
    var n = parseInt(String(house), 10);
    if (!n || n < 1) return '1';
    return String(Math.min(n, 4));
  }

  function amountFor(item, houseKey) {
    if (item.hh && item.hh[houseKey] != null) return item.hh[houseKey];
    return item.w || 0;
  }

  function computeMatches(items, state) {
    var age = state.age || '';
    var active = {};
    (state.tags || []).forEach(function (t) { active[t] = true; });
    if (age === '19~34세') active.youth = true;
    if (age === '65세 이상') active.senior = true;
    var hk = householdKey(state.house);
    var hits = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it.calc) continue;
      var reg = it.regions || [];
      if (reg.indexOf('전국') < 0 && reg.indexOf(state.region) < 0) continue;
      var aud = it.audiences || [];
      var ok = aud.indexOf('all') >= 0;
      if (!ok) {
        for (var k = 0; k < aud.length; k++) {
          if (active[aud[k]]) { ok = true; break; }
        }
      }
      if (!ok) continue;
      hits.push({ item: it, amount: amountFor(it, hk) });
    }
    hits.sort(function (a, b) {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return a.item.slug < b.item.slug ? -1 : 1;
    });
    var total = 0;
    for (var j = 0; j < hits.length; j++) total += hits[j].amount;
    return { total: total, hits: hits };
  }

  function formatWon(n) {
    var s = String(Math.round(n));
    var out = '';
    while (s.length > 3) {
      out = ',' + s.slice(-3) + out;
      s = s.slice(0, -3);
    }
    return s + out + '원';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function readCalcData() {
    var tag = document.getElementById('benefit-data');
    if (tag && tag.textContent) {
      try { return JSON.parse(tag.textContent); } catch (e) { /* fallthrough */ }
    }
    return null;
  }

  function renderCalc(result, state, hitLimit) {
    var total = result.total;
    var hits = result.hits;
    var vcard = document.getElementById('c-result');
    var badge = document.getElementById('c-badge');
    var totalEl = document.getElementById('c-total');
    var subEl = document.getElementById('c-sub');
    var gauge = document.getElementById('c-gauge');
    var hitsEl = document.getElementById('c-hits');
    if (!vcard || !totalEl) return;
    var limit = hitLimit == null ? 4 : hitLimit;
    vcard.classList.remove('tone-good', 'tone-ok');
    vcard.classList.add(total >= 1500000 ? 'tone-good' : 'tone-ok');
    if (badge) {
      badge.textContent = total >= 3000000 ? '혜택 부자! ' + hits.length + '개 해당'
        : (hits.length > 0 ? '받을 수 있는 혜택 ' + hits.length + '개' : '해당 혜택 없음');
    }
    totalEl.textContent = total > 0 ? '연 최대 약 ' + formatWon(total) + ' 절약 가능!' : '아직 해당되는 혜택이 없어요';
    if (subEl) {
      subEl.textContent = state.region + ' · ' + state.age + ' · ' + state.house + ' 기준' +
        (total > 0 ? ' · 실제 금액은 소득·재산에 따라 달라져요' : ' · 해당되는 칩을 눌러 보세요');
    }
    if (gauge) {
      var pct = Math.min(100, Math.round(total / GAUGE_MAX * 1000) / 10);
      gauge.style.width = pct + '%';
    }
    if (hitsEl) {
      var html = '';
      for (var i = 0; i < hits.length && i < limit; i++) {
        var h = hits[i];
        html += '<a class="hit" href="benefit/' + esc(h.item.slug) + '.html">' +
          '<span class="hit-l"><span class="hit-emoji" aria-hidden="true">' + esc(h.item.category_emoji) + '</span>' +
          '<span class="hit-title">' + esc(h.item.short) + '</span></span>' +
          '<span class="hit-amt">' + esc(formatWon(h.amount)) + '</span></a>';
      }
      if (hits.length > limit) {
        html += '<div class="hit-more">외 ' + (hits.length - limit) + '개 · 전체 목록은 <a href="calendar.html">전체·달력</a>에서</div>';
      }
      hitsEl.innerHTML = html;
    }
  }

  function initCalc() {
    var widget = document.getElementById('calc-widget');
    if (!widget) return;
    var data = readCalcData();
    if (!data || !data.items) return;
    var selRegion = document.getElementById('c-region');
    var selAge = document.getElementById('c-age');
    var selHouse = document.getElementById('c-house');
    var chips = widget.querySelectorAll('.chip-btn');
    var state = {
      region: selRegion ? selRegion.value : '부산',
      age: selAge ? selAge.value : '35~64세',
      house: selHouse ? selHouse.value : '1인',
      tags: []
    };
    for (var i = 0; i < chips.length; i++) {
      if (chips[i].classList.contains('on')) state.tags.push(chips[i].getAttribute('data-tag'));
    }
    function run() {
      var res = computeMatches(data.items, state);
      renderCalc(res, state, 4);
    }
    if (selRegion) selRegion.addEventListener('change', function () { state.region = selRegion.value; run(); });
    if (selAge) selAge.addEventListener('change', function () { state.age = selAge.value; run(); });
    if (selHouse) selHouse.addEventListener('change', function () { state.house = selHouse.value; run(); });
    Array.prototype.forEach.call(chips, function (btn) {
      btn.addEventListener('click', function () {
        var tag = btn.getAttribute('data-tag');
        var idx = state.tags.indexOf(tag);
        if (idx >= 0) { state.tags.splice(idx, 1); btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); }
        else { state.tags.push(tag); btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); }
        run();
      });
    });
    run();
  }

  /* ---------- 달력·목록 필터 ---------- */
  function cardMatches(card, f) {
    if (f.month !== 'all') {
      var months = (card.getAttribute('data-months') || '').split(',');
      if (months.indexOf(String(f.month)) < 0) return false;
    }
    if (f.cat !== 'all' && card.getAttribute('data-category') !== f.cat) return false;
    if (f.region !== 'all') {
      var regs = (card.getAttribute('data-region') || '').split('|');
      if (f.region === '부산전용') {
        if (regs.indexOf('부산') < 0) return false;
      } else if (regs.indexOf('전국') < 0 && regs.indexOf(f.region) < 0) {
        return false;
      }
    }
    if (f.q) {
      var text = card.getAttribute('data-text') || '';
      var words = f.q.toLowerCase().split(/\s+/);
      for (var i = 0; i < words.length; i++) {
        if (words[i] && text.indexOf(words[i]) < 0) return false;
      }
    }
    return true;
  }

  function initCalendar() {
    var list = document.getElementById('f-list');
    if (!list) return;
    var cards = list.querySelectorAll('.bcard');
    var qEl = document.getElementById('f-q');
    var regionEl = document.getElementById('f-region');
    var catEl = document.getElementById('f-cat');
    var countEl = document.getElementById('f-count');
    var emptyEl = document.getElementById('f-empty');
    var monthBtns = document.querySelectorAll('.sortbtns [data-month]');
    var monthCards = document.querySelectorAll('.month-card');
    var state = { month: 'all', q: '', region: 'all', cat: 'all' };

    var params = new URLSearchParams(window.location.search || '');
    if (params.get('q')) state.q = params.get('q');
    if (params.get('region')) state.region = params.get('region');
    if (params.get('cat')) state.cat = params.get('cat');
    var hash = (window.location.hash || '');
    if (hash.indexOf('#cat-') === 0) state.cat = hash.slice(5);
    if (qEl) qEl.value = state.q;
    if (regionEl && state.region !== 'all') {
      var found = false;
      for (var r = 0; r < regionEl.options.length; r++) if (regionEl.options[r].value === state.region) found = true;
      if (found) regionEl.value = state.region; else state.region = 'all';
    }
    if (catEl && state.cat !== 'all') {
      var foundCat = false;
      for (var c = 0; c < catEl.options.length; c++) if (catEl.options[c].value === state.cat) foundCat = true;
      if (foundCat) catEl.value = state.cat; else state.cat = 'all';
    }

    function apply() {
      var shown = 0;
      for (var i = 0; i < cards.length; i++) {
        var ok = cardMatches(cards[i], state);
        if (ok) { cards[i].classList.remove('is-hidden'); shown++; }
        else cards[i].classList.add('is-hidden');
      }
      if (countEl) countEl.textContent = shown + '개';
      if (emptyEl) emptyEl.hidden = shown !== 0;
      Array.prototype.forEach.call(monthBtns, function (b) {
        b.classList.toggle('on', String(b.getAttribute('data-month')) === String(state.month));
      });
      Array.prototype.forEach.call(monthCards, function (b) {
        var on = String(b.getAttribute('data-month')) === String(state.month);
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    function setMonth(m, scroll) {
      state.month = (m === 'all' ? 'all' : String(m));
      apply();
      if (scroll) {
        var target = document.getElementById('all-list');
        if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    Array.prototype.forEach.call(monthBtns, function (b) {
      b.addEventListener('click', function () { setMonth(b.getAttribute('data-month'), false); });
    });
    Array.prototype.forEach.call(monthCards, function (b) {
      b.addEventListener('click', function () {
        var m = b.getAttribute('data-month');
        setMonth(state.month === m ? 'all' : m, true);
      });
    });
    if (qEl) qEl.addEventListener('input', function () { state.q = qEl.value.trim(); apply(); });
    if (regionEl) regionEl.addEventListener('change', function () { state.region = regionEl.value; apply(); });
    if (catEl) catEl.addEventListener('change', function () { state.cat = catEl.value; apply(); });
    var reset = document.getElementById('f-reset');
    if (reset) reset.addEventListener('click', function () {
      state = { month: 'all', q: '', region: 'all', cat: 'all' };
      if (qEl) qEl.value = '';
      if (regionEl) regionEl.value = 'all';
      if (catEl) catEl.value = 'all';
      apply();
    });
    apply();
  }

  /* ---------- 복사 + 토스트 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }

  function initCopy() {
    var btns = document.querySelectorAll('[data-copy]');
    Array.prototype.forEach.call(btns, function (btn) {
      btn.addEventListener('click', function () {
        var text = btn.getAttribute('data-copy') || '';
        copyText(text).then(function () {
          toast('요약을 복사했어요. 카톡에 붙여 넣어 보세요!');
        }).catch(function () {
          toast('복사가 안 됐어요. 주소창의 링크를 복사해 주세요.');
        });
      });
    });
  }

  function init() {
    updateDdays(document);
    initCalc();
    initCalendar();
    initCopy();
  }

  window.__benefitApp = {
    computeMatches: computeMatches,
    ddayText: ddayText,
    kstToday: kstToday,
    cardMatches: cardMatches,
    formatWon: formatWon,
    householdKey: householdKey
  };

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
