/* 비급여 진료비 지도 — 클라이언트 스크립트
   (홈 3초 판정기, 항목 상세 비교, 전체 항목 필터, 계산기, 정렬, 복사, 시·도 지도). 외부 라이브러리 없음. */
(function () {
  "use strict";

  var root = "";
  try { root = document.documentElement.getAttribute("data-root") || ""; } catch (e) {}

  var dataPromise = null;
  function loadData() {
    if (!dataPromise) {
      dataPromise = fetch(root + "assets/data.json").then(function (r) { return r.json(); });
    }
    return dataPromise;
  }

  function won(n) {
    if (n === null || n === undefined) return "—";
    return Number(n).toLocaleString("ko-KR") + "원";
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (m) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m];
    });
  }

  function toNumber(v) {
    var s = String(v === null || v === undefined ? "" : v).replace(/[^0-9]/g, "");
    return s ? Number(s) : 0;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.className = "toast show";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = "toast"; }, 2200);
  }

  function copyText(text, msg) {
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        toast(msg || "복사했어요");
      } catch (e) { toast("복사에 실패했어요"); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(msg || "복사했어요"); }, fallback);
    } else {
      fallback();
    }
  }

  /* ---------- 판정 로직 (홈 위젯 · 항목 페이지 · 계산기 공용) ---------- */
  function judge(amt, cell) {
    var mn = cell[0], mx = cell[1], avg = cell[2], med = cell[3];
    if (med === null || med === undefined) med = avg;
    if (avg === null || avg === undefined) avg = med;
    if (mn === null || mx === null || mn === undefined || mx === undefined) return null;
    if (!(mx > mn)) {
      var same = amt > mx;
      return { tone: same ? "bad" : "good", badge: same ? "조금 비싼 편이에요" : "알뜰하게 잘 받으셨어요!",
               main: "공개된 금액은 " + won(mx) + " 한 가지예요", pos: 50, rel: 0 };
    }
    var pos = Math.max(0, Math.min(100, (amt - mn) / (mx - mn) * 100));
    var rel = med ? Math.round((amt / med - 1) * 100) : 0;
    var upper = Math.max(avg || med, med * 1.15);
    if (amt < mn) {
      return { tone: "good", badge: "알뜰하게 잘 받으셨어요!", main: "공개된 최저금액 " + won(mn) + "보다 낮아요", pos: 0, rel: rel };
    }
    if (amt <= med) {
      return { tone: "good", badge: "알뜰하게 잘 받으셨어요!",
               main: rel === 0 ? "딱 중간금액이에요 (" + won(med) + ")" : "중간금액 " + won(med) + "보다 " + Math.abs(rel) + "% 낮아요",
               pos: pos, rel: rel };
    }
    if (amt <= upper) {
      return { tone: "ok", badge: "딱 평균 수준이에요", main: "중간 " + won(med) + " · 평균 " + won(avg) + " 근처예요", pos: pos, rel: rel };
    }
    if (amt <= mx) {
      return { tone: "bad", badge: "비싼 편이에요", main: "중간금액보다 " + rel + "% 높아요", pos: pos, rel: rel };
    }
    return { tone: "bad", badge: "많이 비싼 편이에요", main: "공개된 최고금액 " + won(mx) + "보다 높아요", pos: 100, rel: rel };
  }

  function gaugeHtml(amt, cell, pos) {
    var mn = cell[0], mx = cell[1], med = cell[3];
    var medPos = (med !== null && med !== undefined && mx > mn) ? ((med - mn) / (mx - mn) * 100) : 50;
    return '<div class="gauge">' +
      '<div class="gauge-track">' +
        '<span class="gauge-fill" style="width:' + pos.toFixed(1) + '%"></span>' +
        '<span class="gauge-med" style="left:' + medPos.toFixed(1) + '%" title="중간금액"></span>' +
        '<span class="gauge-pin" style="left:' + pos.toFixed(1) + '%" title="내 금액"></span>' +
      '</div>' +
      '<div class="gauge-labels"><span>최저 ' + won(mn) + '</span><span>중간 ' + won(med) + '</span><span>최고 ' + won(mx) + '</span></div>' +
    '</div>';
  }

  function staticGauge(cell) {
    var mn = cell[0], mx = cell[1], med = cell[3];
    var medPos = (med !== null && med !== undefined && mx > mn) ? ((med - mn) / (mx - mn) * 100) : 50;
    return '<div class="gauge">' +
      '<div class="gauge-track">' +
        '<span class="gauge-med" style="left:' + medPos.toFixed(1) + '%" title="중간금액"></span>' +
      '</div>' +
      '<div class="gauge-labels"><span>최저 ' + won(mn) + '</span><span>중간 ' + won(med) + '</span><span>최고 ' + won(mx) + '</span></div>' +
    '</div>';
  }

  function refCard(amt, cell, label, itemName, extra) {
    var j = judge(amt, cell);
    if (!j) return '';
    return '<div class="vcard tone-' + j.tone + '">' +
      '<span class="vbadge">' + esc(j.badge) + '</span>' +
      '<div class="vmain">' + esc(j.main) + '</div>' +
      '<div class="vsub">' + esc(itemName) + ' · ' + esc(label) + ' 기준 · 중간 ' + won(cell[3]) + ' (최저 ' + won(cell[0]) + ' ~ 최고 ' + won(cell[1]) + ')</div>' +
      gaugeHtml(amt, cell, j.pos) + (extra || '') + '</div>';
  }

  var TYPE_PREF = ["의원", "치과의원", "한의원", "한방병원", "병원", "종합병원", "상급종합병원", "요양병원", "정신병원", "치과병원"];
  function defaultTypeIdx(data, item) {
    for (var i = 0; i < TYPE_PREF.length; i++) {
      var k = data.types.indexOf(TYPE_PREF[i]);
      if (k >= 0 && item.t[k]) return k;
    }
    var d = data.types.indexOf("의원");
    return d >= 0 ? d : 0;
  }

  /* ---------- 1) 홈: 3초 진료비 판정기 ---------- */
  function initChecker() {
    var box = document.getElementById("checker");
    if (!box) return;
    var elItem = document.getElementById("checkItem");
    var elFilter = document.getElementById("checkFilter");
    var elAmount = document.getElementById("checkAmount");
    var elType = document.getElementById("checkType");
    var elGo = document.getElementById("checkGo");
    var elOut = document.getElementById("checkResult");
    var chips = box.querySelectorAll(".chip-btn");
    var DATA = null;
    var map = {};

    loadData().then(function (data) {
      DATA = data;
      for (var i = 0; i < data.items.length; i++) map[data.items[i].c] = data.items[i];
      var f = document.createDocumentFragment();
      for (var t = 0; t < data.types.length; t++) {
        var ot = document.createElement("option");
        ot.value = String(t);
        ot.textContent = data.types[t];
        f.appendChild(ot);
      }
      elType.appendChild(f);
      populateItems("");
      var first = chips && chips.length ? chips[0].getAttribute("data-code") : (data.items[0] && data.items[0].c);
      selectCode(first, chips && chips.length ? chips[0].getAttribute("data-entity") : null);
    }).catch(function () {
      if (elOut) elOut.innerHTML = '<div class="vcard tone-ok"><div class="vmain">데이터를 불러오지 못했어요</div><div class="vsub">페이지를 새로고침해 주세요.</div></div>';
    });

    function populateItems(term) {
      var t = (term || "").trim().toLowerCase();
      var keep = elItem.value;
      var frag = document.createDocumentFragment();
      var shown = 0;
      for (var i = 0; i < DATA.items.length; i++) {
        var it = DATA.items[i];
        if (t && it.f.toLowerCase().indexOf(t) === -1) continue;
        var o = document.createElement("option");
        o.value = it.c;
        o.textContent = it.f;
        frag.appendChild(o);
        shown++;
      }
      elItem.innerHTML = "";
      elItem.appendChild(frag);
      if (keep && elItem.querySelector('option[value="' + keep.replace(/"/g, '\\"') + '"]')) elItem.value = keep;
      else if (shown) elItem.value = elItem.options[0].value;
    }

    function markChips(code) {
      for (var i = 0; i < chips.length; i++) {
        if (chips[i].getAttribute("data-code") === code) chips[i].className = "chip-btn on";
        else chips[i].className = "chip-btn";
      }
    }

    function selectCode(code, entity) {
      if (!DATA || !code) return;
      if (!map[code]) return;
      elItem.value = code;
      if (elItem.value !== code) {
        // 검색 필터로 목록에서 빠져 있으면 필터를 비우고 다시 채운다
        if (elFilter) elFilter.value = "";
        populateItems("");
        elItem.value = code;
      }
      var it = map[code];
      var idx = -1;
      if (entity) idx = DATA.types.indexOf(entity);
      if (idx < 0 || !it.t[idx]) idx = defaultTypeIdx(DATA, it);
      elType.value = String(idx);
      markChips(code);
      showRef();
    }

    function current() {
      if (!DATA) return null;
      var it = map[elItem.value];
      if (!it) return null;
      var idx = Number(elType.value);
      return { item: it, idx: idx, cell: it.t[idx], label: DATA.types[idx] };
    }

    function showRef() {
      var cur = current();
      if (!cur) return;
      if (!cur.cell) {
        elOut.innerHTML = '<div class="vcard tone-ok"><span class="vbadge">공개 금액 없음</span><div class="vmain">' + esc(cur.item.n) + '은(는) ' + esc(cur.label) + ' 규모의 공개 금액이 없어요</div><div class="vsub">다른 병원 규모를 골라 보세요.</div></div>';
        return;
      }
      elOut.innerHTML = '<div class="vcard tone-ok"><span class="vbadge">금액을 입력해 주세요</span>' +
        '<div class="vmain">' + esc(cur.item.n) + ' · ' + esc(cur.label) + ' 중간 ' + won(cur.cell[3]) + '</div>' +
        '<div class="vsub">최저 ' + won(cur.cell[0]) + ' ~ 최고 ' + won(cur.cell[1]) + ' (평균 ' + won(cur.cell[2]) + ')</div>' +
        staticGauge(cur.cell) + '</div>';
    }

    function run() {
      var cur = current();
      if (!cur) return;
      if (!cur.cell) { showRef(); return; }
      var amt = toNumber(elAmount.value);
      if (!amt) { showRef(); elAmount.focus(); return; }
      var base = String(location.href).replace(/[?#].*$/, "");
      var url = base + "item/" + cur.item.s + ".html?amt=" + amt;
      var copyStr = cur.item.n + " " + won(amt) + " → " + cur.label + " 중간 " + won(cur.cell[3]) + " (" + judge(amt, cur.cell).badge + ") · " + url;
      var extra = '<div class="vactions"><a class="btn ghost small" href="item/' + cur.item.s + '.html?amt=' + amt + '">자세히 보기 →</a>' +
        '<button type="button" class="btn ghost small" id="checkCopy">결과 링크 복사</button></div>';
      elOut.innerHTML = refCard(amt, cur.cell, cur.label, cur.item.n, extra);
      var cp = document.getElementById("checkCopy");
      if (cp) cp.addEventListener("click", function () { copyText(copyStr, "결과 링크를 복사했어요"); });
    }

    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener("click", function (ev) {
        ev.preventDefault();
        selectCode(this.getAttribute("data-code"), this.getAttribute("data-entity"));
        if (toNumber(elAmount.value)) run();
      });
    }
    elFilter.addEventListener("input", function () { if (DATA) populateItems(elFilter.value); });
    elItem.addEventListener("change", function () { if (DATA) selectCode(elItem.value, null); });
    elType.addEventListener("change", function () { if (toNumber(elAmount.value)) run(); else showRef(); });
    elGo.addEventListener("click", run);
    elAmount.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); run(); } });
  }

  /* ---------- 2) 항목 상세: 내가 낸 금액 비교 ---------- */
  function initItemCompare() {
    var panel = document.getElementById("cmpPanel");
    if (!panel) return;
    var raw = document.getElementById("cmpData");
    var elScope = document.getElementById("cmpScope");
    var elTarget = document.getElementById("cmpTarget");
    var elAmount = document.getElementById("cmpAmount");
    var elGo = document.getElementById("cmpGo");
    var elOut = document.getElementById("cmpOut");
    var DATA = null, ITEM = null;

    function firstRegionIdx() {
      for (var i = 0; i < ITEM.r.length; i++) if (ITEM.r[i]) return i;
      return 0;
    }

    function fillTargets(keepValue) {
      var scope = elScope.value;
      var list = scope === "types" ? DATA.types : DATA.regions;
      var cells = scope === "types" ? ITEM.t : ITEM.r;
      elTarget.innerHTML = "";
      for (var i = 0; i < list.length; i++) {
        var o = document.createElement("option");
        o.value = String(i);
        o.textContent = list[i] + (cells[i] ? "" : " (공개 금액 없음)");
        elTarget.appendChild(o);
      }
      if (keepValue && elTarget.querySelector('option[value="' + keepValue + '"]')) elTarget.value = keepValue;
      else elTarget.value = String(scope === "types" ? defaultTypeIdx(DATA, ITEM) : firstRegionIdx());
    }

    function run() {
      if (!DATA || !ITEM) return;
      var scope = elScope.value;
      var idx = Number(elTarget.value);
      var cell = scope === "types" ? ITEM.t[idx] : ITEM.r[idx];
      var label = (scope === "types" ? DATA.types[idx] + " (전국)" : DATA.regions[idx]);
      if (!cell) {
        elOut.innerHTML = '<div class="vcard tone-ok"><span class="vbadge">공개 금액 없음</span><div class="vmain">' + esc(label) + ' 기준 공개 금액이 없어요</div><div class="vsub">다른 기준을 골라 보세요.</div></div>';
        return;
      }
      var amt = toNumber(elAmount.value);
      if (!amt) { elOut.innerHTML = ''; elAmount.focus(); return; }
      elOut.innerHTML = refCard(amt, cell, label, ITEM.name, '<p class="tiny" style="margin-top:10px">통계값과의 단순 비교이며, 같은 진료라도 시술 범위·재료에 따라 달라질 수 있습니다. 특정 기관을 평가하려는 것이 아닙니다.</p>');
    }

    try {
      DATA = JSON.parse(raw.textContent);
      ITEM = DATA;
    } catch (e) { return; }
    fillTargets();
    elScope.addEventListener("change", function () { fillTargets(); if (toNumber(elAmount.value)) run(); });
    elTarget.addEventListener("change", function () { if (toNumber(elAmount.value)) run(); });
    elGo.addEventListener("click", run);
    elAmount.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); run(); } });

    try {
      var qp = new URLSearchParams(location.search);
      var a = qp.get("amt");
      if (a) { elAmount.value = a; run(); }
    } catch (e2) {}
  }

  /* ---------- 3) 전체 항목 페이지 필터 ---------- */
  function initItemsFilter() {
    var table = document.getElementById("items-table");
    if (!table) return;
    var q = document.getElementById("item-filter");
    var cat = document.getElementById("cat-filter");
    var kind = document.getElementById("kind-filter");
    var count = document.getElementById("filter-count");
    var rows = Array.prototype.slice.call(table.querySelectorAll("tbody tr"));

    try {
      var params = new URLSearchParams(window.location.search);
      var initQ = params.get("q");
      if (initQ) q.value = initQ;
    } catch (e) {}

    function apply() {
      var term = (q.value || "").trim().toLowerCase();
      var c = cat.value;
      var k = kind.value;
      var shown = 0;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var ok = true;
        if (term && r.getAttribute("data-name").indexOf(term) === -1) ok = false;
        if (ok && c && r.getAttribute("data-cat") !== c) ok = false;
        if (ok && k && r.getAttribute("data-kind") !== k) ok = false;
        r.style.display = ok ? "" : "none";
        if (ok) shown++;
      }
      if (count) count.textContent = shown + " / " + rows.length + "개 항목";
    }
    q.addEventListener("input", apply);
    cat.addEventListener("change", apply);
    kind.addEventListener("change", apply);
    apply();
  }

  /* ---------- 4) 계산기 ---------- */
  function initCalculator() {
    var rootEl = document.getElementById("calc");
    if (!rootEl) return;
    var elSearch = document.getElementById("calcSearch");
    var elItem = document.getElementById("calcItem");
    var elScope = document.getElementById("calcScope");
    var elTarget = document.getElementById("calcTarget");
    var elResult = document.getElementById("calcResult");
    var elAdd = document.getElementById("calcAdd");
    var elReset = document.getElementById("calcReset");
    var elBody = document.getElementById("basketBody");
    var elTotals = document.getElementById("basketTotals");
    var elCmpAmount = document.getElementById("cmpAmount");
    var elCmpBtn = document.getElementById("cmpBtn");
    var elCmpResult = document.getElementById("cmpResult");
    var chips = rootEl.querySelectorAll(".calc-chip");

    var DATA = null;
    var basket = [];

    loadData().then(function (data) {
      DATA = data;
      populateItems("");
      populateTargets();
      render();
    }).catch(function () {
      elResult.innerHTML = "<p class='muted'>데이터를 불러오지 못했습니다. 페이지를 새로고침해 주세요.</p>";
    });

    function scrollResultIntoView() {
      if (!elResult) return;
      try {
        var hdr = document.querySelector(".hdr");
        var off = (hdr ? hdr.offsetHeight : 64) + 12;
        var top = elResult.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop || 0) - off;
        window.scrollTo({ top: top > 0 ? top : 0, behavior: "smooth" });
      } catch (e) {}
    }

    function markChips(code) {
      for (var i = 0; i < chips.length; i++) {
        var on = chips[i].getAttribute("data-code") === code;
        chips[i].className = on ? "calc-chip on" : "calc-chip";
        chips[i].setAttribute("aria-pressed", on ? "true" : "false");
      }
    }

    function pickChip(code, entity) {
      if (!DATA || !code) return;
      var idx = -1;
      for (var i = 0; i < DATA.items.length; i++) {
        if (DATA.items[i].c === code) { idx = i; break; }
      }
      if (idx < 0) return;
      var it = DATA.items[idx];
      // 검색 필터로 드롭다운에서 빠져 있으면 필터를 비우고 다시 채운다
      if (elItem.querySelector('option[value="' + idx + '"]') === null) {
        if (elSearch) elSearch.value = "";
        populateItems("");
      }
      elItem.value = String(idx);
      elScope.value = "types";
      populateTargets();
      var want = entity ? DATA.types.indexOf(entity) : -1;
      if (want < 0 || !it.t[want]) want = defaultTypeIdx(DATA, it);
      elTarget.value = String(want);
      markChips(code);
      render();
      scrollResultIntoView();
    }

    function populateItems(term) {
      var t = (term || "").trim().toLowerCase();
      var keep = elItem.value;
      elItem.innerHTML = "";
      var frag = document.createDocumentFragment();
      var shown = 0;
      for (var i = 0; i < DATA.items.length; i++) {
        var it = DATA.items[i];
        if (t && (it.f.toLowerCase().indexOf(t) === -1 && it.c.toLowerCase().indexOf(t) === -1)) continue;
        var opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = it.f;
        frag.appendChild(opt);
        shown++;
      }
      elItem.appendChild(frag);
      if (keep && elItem.querySelector('option[value="' + keep + '"]')) elItem.value = keep;
      else if (shown) elItem.value = elItem.options[0].value;
    }

    function populateTargets() {
      var scope = elScope.value;
      var list = scope === "types" ? DATA.types : DATA.regions;
      elTarget.innerHTML = "";
      var frag = document.createDocumentFragment();
      for (var i = 0; i < list.length; i++) {
        var opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = list[i];
        frag.appendChild(opt);
      }
      elTarget.appendChild(frag);
      var want = scope === "types" ? DATA.types.indexOf("의원") : 0;
      if (want >= 0) elTarget.value = String(want);
    }

    function current() {
      if (!DATA) return null;
      var it = DATA.items[Number(elItem.value)] || DATA.items[0];
      var scope = elScope.value;
      var idx = Number(elTarget.value);
      var list = scope === "types" ? DATA.types : DATA.regions;
      var cells = scope === "types" ? it.t : it.r;
      return { item: it, scope: scope, idx: idx, list: list, cells: cells, cell: cells[idx], label: list[idx] };
    }

    function cellHtml(cell) {
      if (!cell) return "<p class='muted'>이 항목은 선택한 구분의 공개 금액이 없습니다. 다른 구분을 선택해 보세요.</p>";
      return (
        "<div class='price-row'>" +
        "<div><span>최저금액</span><b>" + won(cell[0]) + "</b></div>" +
        "<div><span>최고금액</span><b>" + won(cell[1]) + "</b></div>" +
        "<div><span>평균금액</span><b>" + won(cell[2]) + "</b></div>" +
        "<div><span>중간금액</span><b>" + won(cell[3]) + "</b></div>" +
        "</div>" + staticGauge(cell)
      );
    }

    function render() {
      var cur = current();
      if (!cur) return;
      markChips(cur.item.c);
      var head = "<p class='calc-headline'><strong>" + esc(cur.item.f) + "</strong> — " +
        (cur.scope === "types" ? "병원 규모별(전국)" : "지역별(시·도)") + " 통계, 선택: <strong>" + esc(cur.label) + "</strong></p>";
      var rows = "";
      for (var i = 0; i < cur.list.length; i++) {
        var c = cur.cells[i];
        rows += "<tr" + (i === cur.idx ? " style='background:#EAF2FF;font-weight:700'" : "") + ">" +
          "<td>" + esc(cur.list[i]) + "</td>" +
          "<td class='num'>" + (c ? won(c[0]) : "—") + "</td>" +
          "<td class='num'>" + (c ? won(c[1]) : "—") + "</td>" +
          "<td class='num'>" + (c ? won(c[2]) : "—") + "</td>" +
          "<td class='num'>" + (c ? won(c[3]) : "—") + "</td></tr>";
      }
      elResult.innerHTML = head + cellHtml(cur.cell) +
        "<div class='table-wrap' style='margin-top:12px'><table class='data-table'><thead><tr><th>구분</th><th class='num'>최저</th><th class='num'>최고</th><th class='num'>평균</th><th class='num'>중간</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
        "<p class='tiny'>단위: 원. 공개되지 않은 구분은 ‘—’로 표시합니다.</p>";
    }

    function renderBasket() {
      if (!basket.length) {
        elBody.innerHTML = "<tr><td colspan='8' class='muted'>아직 담은 항목이 없습니다.</td></tr>";
        elTotals.innerHTML = "";
        return;
      }
      var html = "";
      var sum = { min: 0, max: 0, avg: 0, med: 0, n: 0 };
      for (var i = 0; i < basket.length; i++) {
        var b = basket[i];
        html += "<tr><td>" + esc(b.item.f) + "</td><td>" + (b.scope === "types" ? "규모별" : "지역별") + "</td><td>" + esc(b.label) + "</td>" +
          "<td class='num'>" + won(b.cell[0]) + "</td><td class='num'>" + won(b.cell[1]) + "</td><td class='num'>" + won(b.cell[2]) + "</td><td class='num'><strong>" + won(b.cell[3]) + "</strong></td>" +
          "<td><button type='button' class='del' data-i='" + i + "' aria-label='삭제'>✕</button></td></tr>";
        if (b.cell[0] !== null) sum.min += b.cell[0];
        if (b.cell[1] !== null) sum.max += b.cell[1];
        if (b.cell[2] !== null) sum.avg += b.cell[2];
        if (b.cell[3] !== null) sum.med += b.cell[3];
        sum.n++;
      }
      elBody.innerHTML = html;
      elTotals.innerHTML =
        "<p><strong>합계 (" + sum.n + "개 항목)</strong></p><div class='price-row'>" +
        "<div><span>최저 합계</span><b>" + won(sum.min) + "</b></div>" +
        "<div><span>최고 합계</span><b>" + won(sum.max) + "</b></div>" +
        "<div><span>평균 합계</span><b>" + won(sum.avg) + "</b></div>" +
        "<div><span>중간값 합계</span><b>" + won(sum.med) + "</b></div></div>" +
        "<p class='tiny'>항목마다 선택한 구분의 통계를 단순 합산한 참고값입니다. 실제 총 진료비는 시술 범위·추가 검사에 따라 달라집니다.</p>";
      var dels = elBody.querySelectorAll(".del");
      for (var j = 0; j < dels.length; j++) {
        dels[j].addEventListener("click", function (ev) {
          var idx = Number(ev.currentTarget.getAttribute("data-i"));
          basket.splice(idx, 1);
          renderBasket();
        });
      }
    }

    elSearch.addEventListener("input", function () { populateItems(elSearch.value); render(); });
    elItem.addEventListener("change", render);
    elScope.addEventListener("change", function () { populateTargets(); render(); });
    elTarget.addEventListener("change", render);

    for (var ci = 0; ci < chips.length; ci++) {
      chips[ci].addEventListener("click", function () {
        pickChip(this.getAttribute("data-code"), this.getAttribute("data-entity"));
      });
    }

    elAdd.addEventListener("click", function () {
      var cur = current();
      if (!cur) return;
      if (!cur.cell) { toast("선택한 구분의 공개 금액이 없어 담을 수 없습니다."); return; }
      for (var i = 0; i < basket.length; i++) {
        var b = basket[i];
        if (b.item.c === cur.item.c && b.scope === cur.scope && b.idx === cur.idx) { toast("이미 담은 항목입니다."); return; }
      }
      basket.push({ item: cur.item, scope: cur.scope, idx: cur.idx, label: cur.label, cell: cur.cell });
      renderBasket();
    });
    elReset.addEventListener("click", function () { basket = []; renderBasket(); });

    elCmpBtn.addEventListener("click", function () {
      var cur = current();
      var amount = Number(elCmpAmount.value);
      if (!cur || !cur.cell) { elCmpResult.innerHTML = "<p class='muted'>먼저 공개 금액이 있는 항목·구분을 선택하세요.</p>"; return; }
      if (!amount || amount <= 0) { elCmpResult.innerHTML = "<p class='muted'>실제로 낸 금액을 입력하세요.</p>"; return; }
      elCmpResult.innerHTML = refCard(amount, cur.cell, cur.label, cur.item.f,
        "<p class='tiny'>통계값과의 단순 비교이며, 같은 진료라도 시술 범위·재료에 따라 달라질 수 있습니다. 특정 기관을 평가하려는 것이 아닙니다.</p>");
    });

    renderBasket();
  }

  /* ---------- 5) 정렬 버튼 (항목 상세 막대 목록) ---------- */
  function initSorters() {
    var groups = document.querySelectorAll(".sortbtns");
    for (var g = 0; g < groups.length; g++) {
      (function (grp) {
        var list = document.getElementById(grp.getAttribute("data-target"));
        if (!list) return;
        var btns = grp.querySelectorAll("button");
        function apply(mode) {
          var rows = Array.prototype.slice.call(list.children);
          rows.sort(function (a, b) {
            var ma = Number(a.getAttribute("data-med") || -1), mb = Number(b.getAttribute("data-med") || -1);
            if (mode === "name") return String(a.getAttribute("data-name")).localeCompare(String(b.getAttribute("data-name")), "ko");
            if (ma < 0 && mb < 0) return 0;
            if (ma < 0) return 1;
            if (mb < 0) return -1;
            return mode === "med-asc" ? ma - mb : mb - ma;
          });
          for (var i = 0; i < rows.length; i++) list.appendChild(rows[i]);
        }
        for (var i = 0; i < btns.length; i++) {
          btns[i].addEventListener("click", function (ev) {
            var b = ev.currentTarget;
            for (var k = 0; k < btns.length; k++) btns[k].className = "";
            b.className = "on";
            apply(b.getAttribute("data-sort"));
          });
        }
      })(groups[g]);
    }
  }

  /* ---------- 6) 복사 버튼 ---------- */
  function initCopyButtons() {
    var btns = document.querySelectorAll("[data-copy]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function (ev) {
        var b = ev.currentTarget;
        copyText(b.getAttribute("data-copy"), b.getAttribute("data-copy-msg") || "복사했어요");
      });
    }
  }

  /* ---------- 7) 시·도 타일 지도 정보 패널 ---------- */
  function initMap() {
    var map = document.getElementById("map");
    var info = document.getElementById("mapInfo");
    if (!map || !info) return;
    var tiles = map.querySelectorAll(".tile");
    function show(t) {
      var k = t.getAttribute("data-region");
      var total = Number(t.getAttribute("data-total") || 0).toLocaleString("ko-KR");
      var disc = t.getAttribute("data-disclosed");
      info.innerHTML = '<span class="map-info-k">선택한 지역</span><strong>' + esc(k) + '</strong>' +
        '<p>의료기관 <b>' + total + '곳</b> · 금액이 공개된 항목 <b>' + esc(disc) + '개</b></p>' +
        '<span class="map-go">' + esc(k) + ' 통계 보기 →</span>';
    }
    for (var i = 0; i < tiles.length; i++) {
      tiles[i].addEventListener("mouseenter", function (ev) { show(ev.currentTarget); });
      tiles[i].addEventListener("focus", function (ev) { show(ev.currentTarget); });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    initChecker();
    initItemCompare();
    initItemsFilter();
    initCalculator();
    initSorters();
    initCopyButtons();
    initMap();
  });
})();
