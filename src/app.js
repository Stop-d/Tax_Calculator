/* 화면 로직: 상태 저장(localStorage) + 탭별 렌더링 + SVG 차트 */
(function () {
  const E = window.TaxEngine;
  const R = E.RULES;
  const KEY = 'taxcalc.v1';
  const TODAY = E.fmtDate(new Date());
  const THIS_YEAR = Number(TODAY.slice(0, 4));

  // ── 아이콘 (24px 선 아이콘) ─────────────────────────────
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v12h13V9"/><path d="M10 21v-6h4v6"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v14H8a3 3 0 0 1-3-3z"/><path d="M5 18a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    won: '<circle cx="12" cy="12" r="9"/><path d="M7.5 8.5l1.8 7 2.7-6 2.7 6 1.8-7M6.8 12h10.4"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 14h2M14 14h2M8 17h2"/>',
    alert: '<path d="M10.3 4 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>',
    list: '<path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    up: '<path d="M7 17 17 7M9 7h8v8"/>',
    down: '<path d="M17 7 7 17M15 17H7V9"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    wallet: '<path d="M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 7l11-3v3"/><circle cx="16" cy="13.5" r="1.3"/>',
    shield: '<path d="M12 3 5 6v6c0 4.4 3 7.7 7 9 4-1.3 7-4.6 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5"/><path d="M16 4.5a3 3 0 0 1 0 6M18 14.8c1.7.7 2.8 2.5 3 5.2"/>',
    building: '<path d="M4 21V5l8-2v18M12 8h8v13M8 8v.01M8 12v.01M8 16v.01M16 12v.01M16 16v.01M2 21h20"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    piggy: '<path d="M5 11a7 6 0 0 1 12.5-3.7L20 6v4l1 1v3l-2 .5-1.5 2.5V20h-3v-2h-4v2h-3v-3.2A6 6 0 0 1 5 11z"/><path d="M3 10c0 1.5 1 2.5 2 2.5M15.5 10h.01"/>',
  };
  const ic = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  const BIZ_COLOR = { portal: 'var(--biz-portal)', sns: 'var(--biz-sns)', consulting: 'var(--biz-consulting)' };
  const TAX_ICON = { '부가가치세': 'receipt', '종합소득세': 'won', '원천세': 'users', '지방세': 'building', '지급명세서': 'file' };

  // ── 상태 ────────────────────────────────────────────────
  function defaultState() {
    return {
      tab: 'dashboard',
      sampleMode: false,
      profile: {
        year: R.meta.taxYear,
        isNewBusiness: false, isProfessional: false, hasEmployees: false, paysFreelancers: false, localResidentTax: false,
        prevYearSupply: 0, prevIncomeTax: 0, prevVatHalf: 0,
        businesses: R.defaultBusinesses.map((b) => ({ ...b, prevRevenue: 0, manualRevenue: '', manualExpense: '' })),
        ded: {
          basic: 1, elderly: 0, disabled: 0, womanHead: false, singleParent: false,
          nationalPension: 0, yellowUmbrella: 0, pensionSavings: 0, irp: 0, otherDeductions: 0,
          otherIncome: 0, smeReductionRate: 0, otherCredits: 0, doubleEntryBookkeepingCredit: false,
        },
        prepaid: { interim: 0, withheld: 0, withheldLocal: 0, other: 0 },
      },
      vat: {},
      vatKey: `${THIS_YEAR}-${Number(TODAY.slice(5, 7)) <= 6 ? 1 : 2}`,
      txs: [],
      ledgerFilter: { year: String(R.meta.taxYear), kind: 'all' },
      penalty: { type: 'noFiling', taxAmount: 1000000, dueDate: `${R.meta.taxYear + 1}-05-31`, filedDate: `${R.meta.taxYear + 1}-06-20`, paidDate: `${R.meta.taxYear + 1}-06-20`, fraud: false, doubleEntry: false, revenue: 0 },
      calYear: THIS_YEAR,
      guideFilter: 'all',
    };
  }
  function sampleTxs(y) {
    const id = () => Math.random().toString(36).slice(2, 10);
    const T = (date, kind, bizId, x, supply, vat, memo) => ({ id: id(), sample: true, date: `${y}-${date}`, kind, bizId, ...x, supply, vat, memo });
    return [
      T('01-15', 'sale', 'sns', { channel: 'platform' }, 6_200_000, 620_000, '스마트스토어 1월 정산'),
      T('02-10', 'sale', 'sns', { channel: 'card' }, 3_000_000, 300_000, '인스타 공구 카드결제'),
      T('02-25', 'sale', 'portal', { channel: 'taxInvoice' }, 1_100_000, 110_000, '중개 수수료'),
      T('03-20', 'sale', 'consulting', { channel: 'taxInvoice' }, 5_000_000, 500_000, 'A사 경영자문'),
      T('04-14', 'sale', 'sns', { channel: 'platform' }, 4_800_000, 480_000, '스마트스토어 4월 정산'),
      T('05-08', 'sale', 'portal', { channel: 'taxInvoice' }, 2_000_000, 200_000, '플랫폼 광고 수수료'),
      T('06-18', 'sale', 'sns', { channel: 'card' }, 3_600_000, 360_000, '라이브커머스'),
      T('07-22', 'sale', 'consulting', { channel: 'taxInvoice' }, 4_000_000, 400_000, 'C사 사업계획 자문'),
      T('08-12', 'sale', 'sns', { channel: 'platform' }, 7_500_000, 750_000, '쿠팡 정산'),
      T('09-30', 'sale', 'consulting', { channel: 'taxInvoice' }, 6_000_000, 600_000, 'B사 컨설팅'),
      T('10-17', 'sale', 'portal', { channel: 'taxInvoice' }, 1_800_000, 180_000, '중개 수수료'),
      T('11-05', 'sale', 'sns', { channel: 'card' }, 5_200_000, 520_000, '블랙프라이데이'),
      T('01-20', 'expense', 'sns', { category: 'goods', evidence: 'taxInvoice' }, 3_800_000, 380_000, '상품 사입'),
      T('02-01', 'expense', 'sns', { category: 'adForeign', evidence: 'foreign' }, 900_000, 0, '메타 광고'),
      T('02-15', 'expense', 'sns', { category: 'platformFee', evidence: 'taxInvoice' }, 600_000, 60_000, '스마트스토어 수수료'),
      T('03-03', 'expense', 'consulting', { category: 'saasDomestic', evidence: 'card' }, 300_000, 30_000, '협업툴 연간'),
      T('04-10', 'expense', 'sns', { category: 'goods', evidence: 'taxInvoice' }, 2_600_000, 260_000, '상품 사입'),
      T('05-11', 'expense', 'consulting', { category: 'entertainment', evidence: 'card' }, 300_000, 30_000, '거래처 식사'),
      T('06-01', 'expense', 'consulting', { category: 'carPassenger', evidence: 'card' }, 200_000, 20_000, '주유'),
      T('07-07', 'expense', 'sns', { category: 'shipping', evidence: 'card' }, 900_000, 90_000, '택배비'),
      T('08-01', 'expense', 'consulting', { category: 'other', evidence: 'simpleReceipt' }, 80_000, 0, '사무용품(간이영수증)'),
      T('08-05', 'expense', 'sns', { category: 'goods', evidence: 'taxInvoice' }, 4_100_000, 410_000, '상품 사입'),
      T('09-01', 'expense', 'sns', { category: 'healthInsurance', evidence: 'transfer' }, 1_500_000, 0, '지역 건강보험료(1~9월)'),
      T('10-02', 'expense', 'portal', { category: 'saasForeign', evidence: 'foreign' }, 400_000, 0, '클라우드 서버'),
      T('11-01', 'expense', 'sns', { category: 'adDomestic', evidence: 'card' }, 1_200_000, 120_000, '네이버 광고'),
    ];
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.profile) return deepMerge(defaultState(), s);
    } catch (e) { /* 저장소 사용 불가 */ }
    const st = defaultState();
    st.txs = sampleTxs(st.profile.year);
    st.sampleMode = true;
    return st;
  }
  function deepMerge(base, over) {
    for (const k of Object.keys(over || {})) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') base[k] = deepMerge(base[k], over[k]);
      else base[k] = over[k];
    }
    return base;
  }
  let S = load();
  S.confirmReset = false;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }

  // ── 유틸 ────────────────────────────────────────────────
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? 0 : Number(v));
  const W = (v) => `${Math.round(n(v)).toLocaleString('ko-KR')}원`;
  const pct = (r) => `${(Math.round(r * 1000) / 10).toLocaleString()}%`;
  function short(v) {
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e8) return `${s}${+(a / 1e8).toFixed(a >= 1e9 ? 0 : 1)}억`;
    if (a >= 1e4) return `${s}${Math.round(a / 1e4).toLocaleString()}만`;
    return `${s}${Math.round(a)}`;
  }
  const shortBiz = (id) => ({ portal: '포털·인터넷', sns: 'SNS마켓', consulting: '경영컨설팅' }[id] || id);
  const bizDot = (id) => `<i class="dot" style="background:${BIZ_COLOR[id] || 'var(--bar-neutral)'}"></i>`;
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  function setPath(obj, path, val) {
    const ks = path.split('.'); const last = ks.pop();
    ks.reduce((o, k) => (o[k] = o[k] ?? {}), obj)[last] = val;
  }
  let fid = 0;
  function field(label, path, opt = {}) {
    const v = getPath(S, path);
    const id = `f-${path.replace(/\./g, '-')}`;
    if (opt.type === 'checkbox') return `<label class="check" for="${id}"><input id="${id}" type="checkbox" data-bind="${path}" ${v ? 'checked' : ''}/>${label}</label>`;
    if (opt.options) {
      return `<label for="${id}">${label}<select id="${id}" data-bind="${path}" ${opt.num ? 'data-num="1"' : ''}>${opt.options
        .map(([val, txt]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(txt)}</option>`).join('')}</select></label>`;
    }
    const type = opt.type || 'number';
    return `<label for="${id}">${label}${opt.hint ? ` <span class="muted">· ${opt.hint}</span>` : ''}<input id="${id}" type="${type}" data-bind="${path}" ${
      type === 'number' ? 'data-num="1" step="any" inputmode="numeric"' : ''} ${opt.allowEmpty ? 'data-allow-empty="1"' : ''} value="${esc(v ?? '')}" ${opt.placeholder ? `placeholder="${esc(opt.placeholder)}"` : ''}/></label>`;
  }
  const note = (kind, html, icon) => `<div class="note ${kind}">${ic(icon || ({ warn: 'alert', bad: 'alert', good: 'check' }[kind] || 'info'))}<div>${html}</div></div>`;
  const head = (title, sub, right = '') => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</div>`;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600);
  }

  // ── 공통 계산 ───────────────────────────────────────────
  function periodRange(key) {
    const [y, h] = key.split('-').map(Number);
    return { from: `${y}-${h === 1 ? '01-01' : '07-01'}`, to: `${y}-${h === 1 ? '06-30' : '12-31'}`, y, h };
  }
  function yearData(year) {
    const p = S.profile;
    const sum = E.summarize(S.txs, { year });
    const biz = p.businesses.map((b) => {
      const ledgerRev = sum.revenueByBiz[b.id] || 0;
      const ledgerExp = sum.expenseByBiz[b.id] || 0;
      const revenue = b.manualRevenue !== '' && b.manualRevenue != null ? n(b.manualRevenue) : ledgerRev;
      const expense = b.manualExpense !== '' && b.manualExpense != null ? n(b.manualExpense) : ledgerExp;
      const majorExpenses = S.txs
        .filter((t) => t.kind === 'expense' && t.bizId === b.id && E.parseDate(t.date).getFullYear() === Number(year) &&
          ['goods', 'rent', 'salary', 'outsourcing', 'outsourcingCorp'].includes(t.category))
        .reduce((s, t) => s + E.classifyExpense(t).expenseAmount, 0);
      return { ...b, revenue, expense, majorExpenses, ledgerRev, ledgerExp };
    });
    const cls = E.classifyBookkeeping({ businesses: biz, isNewBusiness: p.isNewBusiness, isProfessional: p.isProfessional });
    const totalRev = biz.reduce((s, b) => s + b.revenue, 0);
    const totalExp = biz.reduce((s, b) => s + b.expense, 0);
    const entExcess = Math.max(0, sum.entertainment - E.entertainmentLimit(totalRev));
    const bookIncome = Math.max(0, totalRev - totalExp + entExcess);
    const missingRates = biz.filter((b) => b.revenue > 0 && (b.simpleRate == null || b.simpleRate === '' || b.standardRate == null || b.standardRate === ''));
    let estIncome = null, estDetail = [];
    if (!missingRates.length) {
      estDetail = biz.filter((b) => b.revenue > 0).map((b) => ({ b, r: E.estimateIncome(b, { useSimpleRate: cls.simpleRateAllowed, isSimpleBook: cls.isSimpleBook }) }));
      estIncome = estDetail.reduce((s, x) => s + x.r.income, 0);
    }
    const d = p.ded;
    const base = {
      otherIncome: d.otherIncome, dependents: { basic: d.basic, elderly: d.elderly, disabled: d.disabled, womanHead: d.womanHead, singleParent: d.singleParent },
      nationalPension: d.nationalPension, yellowUmbrella: d.yellowUmbrella, otherDeductions: d.otherDeductions,
      pensionSavings: d.pensionSavings, irp: d.irp, smeReductionRate: n(d.smeReductionRate) / 100, otherCredits: d.otherCredits, prepaid: p.prepaid,
    };
    const book = E.calcIncomeTax({ ...base, businessIncome: bookIncome, doubleEntryBookkeepingCredit: cls.isSimpleBook && d.doubleEntryBookkeepingCredit });
    let est = null, estPenalty = 0;
    if (estIncome != null) {
      est = E.calcIncomeTax({ ...base, businessIncome: estIncome });
      estPenalty = cls.isSimpleBook ? E.noBookkeepingPenalty(est.calculatedTax, cls.smallBusiness) : Math.round(est.calculatedTax * 0.2);
    }
    return { sum, biz, cls, totalRev, totalExp, entExcess, bookIncome, estIncome, estDetail, missingRates, book, est, estPenalty };
  }
  function vatData(key) {
    const { from, to, y, h } = periodRange(key);
    const sum = E.summarize(S.txs, { from, to });
    const issuerIds = S.profile.businesses.filter((b) => b.receiptIssuer).map((b) => b.id);
    const issuerCard = issuerIds.reduce((s, id) => s + (sum.sales.cardReceiptByBiz[id] || 0), 0);
    const used = h === 2 ? vatData(`${y}-1`).res.cardCredit : 0;
    const res = E.calcVat({
      sales: { taxable: sum.sales.taxable, zeroRated: sum.sales.zeroRated, cardAndCashReceipt: issuerCard, receiptIssuerShare: 1 },
      purchases: sum.purchases, prevYearSupply: S.profile.prevYearSupply, cardCreditUsedThisYear: used,
      preliminaryPaid: n((S.vat[key] || {}).preliminaryPaid), periodEnd: to,
    });
    return { from, to, y, h, sum, res, issuerCard };
  }
  function calendarOpts() {
    const p = S.profile;
    const yd = yearData(p.year);
    return {
      sincerityCheck: yd.cls.sincerityCheck, hasEmployees: p.hasEmployees, paysFreelancers: p.paysFreelancers,
      localResidentTax: p.localResidentTax || n(p.prevYearSupply) >= 80_000_000,
      vatPreliminaryExpected: n(p.prevVatHalf) / 2 >= R.vat.preliminaryNoticeMin || n(p.prevVatHalf) === 0,
      interimExpected: n(p.prevIncomeTax) / 2 >= 500_000 || n(p.prevIncomeTax) === 0,
    };
  }
  function upcoming(limit = 5) {
    const opts = calendarOpts();
    return [...E.buildCalendar(THIS_YEAR, opts), ...E.buildCalendar(THIS_YEAR + 1, opts)]
      .filter((e) => e.date >= TODAY && (e.required || e.conditional) && !e.monthly).slice(0, limit);
  }
  function tipsFor(yd) {
    return E.savingTips({ income: yd.book, profile: S.profile.ded, classification: yd.cls, summary: yd.sum,
      compare: yd.est ? { book: yd.book.totalBurden, estimate: yd.est.totalBurden + yd.estPenalty } : null });
  }

  // ── 차트 ────────────────────────────────────────────────
  function niceMax(v) {
    if (v <= 0) return 1;
    const exp = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * exp >= v) return m * exp;
    return 10 * exp;
  }
  // 월별 매출(업종별 누적 막대) + 경비(선)
  function monthlyChart(year) {
    const ids = S.profile.businesses.map((b) => b.id);
    const months = Array.from({ length: 12 }, (_, i) => ({ m: i + 1, rev: Object.fromEntries(ids.map((id) => [id, 0])), exp: 0 }));
    for (const t of S.txs) {
      const d = E.parseDate(t.date);
      if (d.getFullYear() !== Number(year)) continue;
      const mo = months[d.getMonth()];
      if (t.kind === 'sale') mo.rev[t.bizId] = (mo.rev[t.bizId] || 0) + n(t.supply);
      else mo.exp += E.classifyExpense(t).expenseAmount;
    }
    const tot = months.map((m) => ids.reduce((s, id) => s + m.rev[id], 0));
    const max = niceMax(Math.max(1, ...tot, ...months.map((m) => m.exp)));
    const Wd = 720, H = 250, L = 46, Rr = 8, T = 14, B = 26;
    const pw = Wd - L - Rr, ph = H - T - B, bw = pw / 12;
    const y = (v) => T + ph - (v / max) * ph;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
    let svg = `<svg class="chart" viewBox="0 0 ${Wd} ${H}" role="img" aria-label="${year}년 월별 매출과 경비">`;
    svg += `<g class="grid">${ticks.map((t) => `<line x1="${L}" x2="${Wd - Rr}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>`;
    svg += ticks.map((t) => `<text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`).join('');
    months.forEach((m, i) => {
      const x = L + i * bw + bw * 0.22, w = bw * 0.56;
      let acc = 0;
      const segs = ids.filter((id) => m.rev[id] > 0);
      segs.forEach((id, k) => {
        const h = (m.rev[id] / max) * ph;
        const top = y(acc + m.rev[id]);
        const gap = k < segs.length - 1 ? 2 : 0;
        const isTop = k === segs.length - 1;
        // 맨 위 조각만 위쪽 모서리 둥글게
        if (isTop && h > 4) {
          const r = Math.min(4, w / 2), yb = y(acc) - (k > 0 ? 2 : 0);
          svg += `<path d="M${x} ${yb} V${top + r} Q${x} ${top} ${x + r} ${top} H${x + w - r} Q${x + w} ${top} ${x + w} ${top + r} V${yb} Z" fill="${BIZ_COLOR[id]}"/>`;
        } else svg += `<rect x="${x}" y="${top}" width="${w}" height="${Math.max(0, h - gap - (k > 0 ? 2 : 0))}" fill="${BIZ_COLOR[id]}"/>`;
        acc += m.rev[id];
      });
      svg += `<text x="${L + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${m.m}월</text>`;
    });
    const pts = months.map((m, i) => [L + i * bw + bw / 2, y(m.exp)]);
    svg += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="var(--expense-ink)" stroke-width="2" stroke-linejoin="round"/>`;
    svg += pts.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="4" fill="var(--expense-ink)" stroke="var(--surface)" stroke-width="2"/>`).join('');
    months.forEach((m, i) => {
      const tip = `<b>${year}년 ${m.m}월</b>` + ids.map((id) => `<div class="k"><span>${bizDot(id)}${shortBiz(id)}</span><span>${W(m.rev[id])}</span></div>`).join('') +
        `<div class="k"><span>매출 합계</span><b>${W(tot[i])}</b></div><div class="k"><span>경비</span><span>${W(m.exp)}</span></div>`;
      svg += `<rect class="hit" tabindex="0" x="${L + i * bw}" y="${T}" width="${bw}" height="${ph}" data-tip="${esc(tip)}"/>`;
    });
    svg += '</svg>';
    const legend = `<div class="legend">${ids.map((id) => `<span>${bizDot(id)}${shortBiz(id)} 매출</span>`).join('')}<span><i class="line"></i>경비</span></div>`;
    return svg + legend;
  }
  function shareBar(items) {
    const total = items.reduce((s, x) => s + x.v, 0) || 1;
    return `<div class="share">${items.filter((x) => x.v > 0).map((x) => `<div style="flex:${x.v};background:${x.c}" data-tip="${esc(`${x.l}: ${W(x.v)} (${pct(x.v / total)})`)}"></div>`).join('')}</div>
      <div class="shares">${items.map((x) => `<div class="r"><i class="dot" style="background:${x.c}"></i><span>${esc(x.l)}</span><b class="num">${W(x.v)}</b><span class="muted num tiny">${pct(x.v / total)}</span></div>`).join('')}</div>`;
  }
  function hbars(rows, max) {
    max = max || Math.max(1, ...rows.map((r) => r.v));
    return `<div class="hbars">${rows.map((r) => `<div class="hbar"><span class="nm" title="${esc(r.l)}">${esc(r.l)}</span><div class="tr"><div style="width:${(r.v / max) * 100}%;${r.c ? `background:${r.c}` : ''}"></div></div><span class="v">${short(r.v)}원</span></div>`).join('')}</div>`;
  }

  // ── 탭 ─────────────────────────────────────────────────
  const TABS = [
    { grp: '한눈에' },
    { id: 'dashboard', label: '대시보드', icon: 'home' },
    { id: 'calendar', label: '세무 일정', icon: 'calendar' },
    { grp: '기록·계산' },
    { id: 'ledger', label: '거래 장부', icon: 'book' },
    { id: 'vat', label: '부가세', icon: 'receipt' },
    { id: 'income', label: '종합소득세', icon: 'won' },
    { id: 'penalty', label: '가산세', icon: 'alert' },
    { grp: '도움말' },
    { id: 'tips', label: '절세 체크', icon: 'bulb' },
    { id: 'guide', label: '비용 가이드', icon: 'list' },
    { id: 'settings', label: '설정', icon: 'sliders' },
  ];
  function renderTabs() {
    $('#tabs').innerHTML = TABS.map((t) => (t.grp ? `<div class="grp">${t.grp}</div>`
      : `<button role="tab" data-tab="${t.id}" aria-selected="${S.tab === t.id}">${ic(t.icon)}<span>${t.label}</span></button>`)).join('');
  }
  function render() {
    renderTabs();
    $('#disclaimer').textContent = R.meta.disclaimer + ` (세법 기준: ${R.meta.taxYear}년 귀속, 점검일 ${R.meta.lastReviewed})`;
    const banner = S.sampleMode ? `<div class="banner"><span>${ic('info')} 지금 보이는 거래는 <b>예시 데이터</b>입니다. 둘러본 뒤 지우고 내 거래를 입력하세요.</span><button class="btn sm" data-act="clearSample">${ic('trash')}예시 지우고 시작하기</button></div>` : '';
    $('#view').innerHTML = banner + (VIEWS[S.tab] || VIEWS.dashboard)();
  }
  const VIEWS = {};

  // ── 대시보드 ────────────────────────────────────────────
  function ddayText(date) {
    const dd = E.daysBetween(TODAY, date);
    return dd === 0 ? 'D-DAY' : dd > 0 ? `D-${dd}` : `D+${-dd}`;
  }
  VIEWS.dashboard = () => {
    const y = S.profile.year;
    const yd = yearData(y);
    const vd = vatData(S.vatKey);
    const ev = upcoming(5);
    const nx = ev[0];
    const tips = tipsFor(yd);
    const saving = tips.reduce((s, t) => s + (t.saving || 0), 0);
    const ids = S.profile.businesses.map((b) => b.id);
    const cats = Object.entries(yd.sum.expenseByCategory).sort((a, b) => b[1] - a[1]);
    const catName = (id) => (R.expenseCategories.find((c) => c.id === id) || {}).name || id;
    const topCats = cats.slice(0, 6).map(([id, v]) => ({ l: catName(id), v }));
    if (cats.length > 6) topCats.push({ l: '그 외', v: cats.slice(6).reduce((s, x) => s + x[1], 0) });
    const kpi = (icon, tone, label, value, hint) => `<div class="kpi"><div class="ico ${tone}">${ic(icon)}</div><div class="label">${label}</div><div class="value">${value}</div>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
    const dd = nx ? E.daysBetween(TODAY, nx.date) : 0;
    return `${head(`${y}년 사업 현황`, `오늘 ${TODAY.replace(/-/g, '.')} · ${yd.cls.obligation}${yd.cls.sincerityCheck ? ' · 성실신고확인대상' : ''}`)}
      <div class="stack">
        ${nx ? `<div class="card next">
          <div class="dday ${dd <= 14 ? 'soon' : ''}"><div><small>다음 기한</small><div class="dday-num">${ddayText(nx.date)}</div><small>${nx.date.slice(5).replace('-', '월 ')}일</small></div></div>
          <div><div class="row"><span class="chip">${ic(TAX_ICON[nx.tax] || 'file')}${esc(nx.tax)}</span>${nx.conditional ? '<span class="chip warn">고지서 받은 경우</span>' : '<span class="chip accent">필수</span>'}</div>
            <h2>${esc(nx.title)}</h2><div class="small muted">${esc(nx.period)}</div><div class="small">${esc(nx.desc)}</div>
            <div class="small" style="color:var(--bad);margin-top:4px">${ic('alert')} 놓치면: ${esc(nx.penalty)}</div></div></div>` : ''}
        <div class="kpis">
          ${kpi('up', 't-good', '매출 (공급가액)', W(yd.totalRev), `${yd.sum.count}건 기록`)}
          ${kpi('down', 't-warn', '인정 경비', W(yd.totalExp - yd.entExcess), yd.entExcess ? `접대비 한도초과 ${short(yd.entExcess)}원 제외` : '')}
          ${kpi('won', 't-accent', '예상 종소세 + 지방세', W(yd.book.totalBurden), `과세표준 ${short(yd.book.taxBase)}원 · ${pct(yd.book.marginalRate)} 구간`)}
          ${kpi('receipt', '', `${S.vatKey.replace('-', '년 ')}기 부가세`, vd.res.payable < 0 ? `환급 ${W(-vd.res.payable)}` : W(vd.res.payable), '이번 과세기간 누적 기준')}
        </div>
        <div class="cols-3">
          <div class="card"><h3>${ic('trend')}월별 매출과 경비</h3><p class="sub">막대에 마우스를 올리면 업종별 금액이 보입니다</p>${monthlyChart(y)}</div>
          <div class="card"><h3>${ic('wallet')}업종별 매출 비중</h3>${shareBar(ids.map((id) => ({ l: shortBiz(id), v: yd.biz.find((b) => b.id === id).revenue, c: BIZ_COLOR[id] })))}
            <h3 style="margin-top:18px">${ic('down')}경비 상위 항목</h3>${topCats.length ? hbars(topCats) : '<p class="muted small">경비 기록 없음</p>'}</div>
        </div>
        <div class="cols-2">
          <div class="card"><h3>${ic('calendar')}다가오는 일정</h3>${timeline(ev)}
            <button class="btn plain sm" data-goto="calendar">전체 일정 보기</button></div>
          <div class="card"><h3>${ic('piggy')}먼저 챙길 것</h3>
            ${saving ? `<div class="note good">${ic('piggy')}<div>아래 항목을 실행하면 약 <b>${W(saving)}</b>을 더 줄일 수 있습니다 (추정).</div></div>` : ''}
            <div style="display:grid;gap:10px;margin-top:10px">${tips.filter((t) => t.level !== 'info').slice(0, 4).map(tipRow).join('') || '<p class="muted small">특이사항 없음</p>'}</div>
            ${yd.sum.warnings.length ? `<div style="margin-top:10px">${note('warn', `장부 점검 필요 ${yd.sum.warnings.length}건 · <a href="#" data-goto="ledger">거래 장부에서 보기</a>`)}</div>` : ''}
            <div style="margin-top:12px"><button class="btn plain sm" data-goto="tips">절세 체크 전체 보기</button></div></div>
        </div>
      </div>`;
  };
  function timeline(events) {
    if (!events.length) return '<p class="muted small">일정 없음</p>';
    return `<div class="tl">${events.map((e) => {
      const dd = E.daysBetween(TODAY, e.date);
      return `<div class="tl-item ${dd < 0 ? 'past' : dd <= 14 ? 'urgent' : ''}">
        <div class="tl-date"><b>${Number(e.date.slice(5, 7))}.${Number(e.date.slice(8))}</b><span>${ddayText(e.date)}</span></div>
        <div class="tl-rail"><i></i></div>
        <div class="tl-body"><div class="row"><span class="chip">${ic(TAX_ICON[e.tax] || 'file')}${esc(e.tax)}</span>${e.conditional ? '<span class="chip warn">해당 시</span>' : ''}${e.shifted ? '<span class="chip">휴일 연장</span>' : ''}</div>
          <div class="t">${esc(e.title)}</div><div class="small muted">${esc(e.period)}</div></div></div>`;
    }).join('')}</div>`;
  }
  const TIP_ICON = { high: 'piggy', mid: 'piggy', warn: 'alert', info: 'info' };
  const tipRow = (t) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:10px">
      <span class="chip ${t.level === 'warn' ? 'warn' : 'good'}" style="margin-top:2px">${ic(TIP_ICON[t.level])}${t.level === 'warn' ? '주의' : '절세'}</span>
      <div style="min-width:0"><b class="small">${esc(t.title)}</b>${t.saving ? ` <span class="tiny" style="color:var(--good);font-weight:700">약 ${W(t.saving)}</span>` : ''}</div></div>`;

  // ── 세무 일정 ───────────────────────────────────────────
  VIEWS.calendar = () => {
    const ev = E.buildCalendar(S.calYear, calendarOpts());
    const byMonth = Array.from({ length: 12 }, () => []);
    ev.forEach((e) => { if (e.date.startsWith(String(S.calYear))) byMonth[Number(e.date.slice(5, 7)) - 1].push(e); });
    const nowM = S.calYear === THIS_YEAR ? Number(TODAY.slice(5, 7)) - 1 : -1;
    const seg = [THIS_YEAR - 1, THIS_YEAR, THIS_YEAR + 1].map((y) => `<button data-set="calYear" data-val="${y}" aria-pressed="${y === S.calYear}">${y}년</button>`).join('');
    return `${head('세무 일정', '기한이 주말·공휴일이면 다음 영업일로 옮겨 표시합니다. 일정을 누르면 자세한 설명이 나옵니다.', `<div class="seg">${seg}</div>`)}
      <div class="stack">
        <div class="row small">
          ${Object.entries(TAX_ICON).map(([k, v]) => `<span class="chip">${ic(v)}${k}</span>`).join('')}
          <span class="chip warn">해당 시 = 고지서를 받았거나 해당 사항이 있을 때만</span>
        </div>
        <div class="months">${byMonth.map((list, i) => {
          const main = list.filter((e) => !e.monthly);
          const monthly = list.filter((e) => e.monthly);
          return `<div class="month ${i === nowM ? 'now' : ''}"><h4><span>${i + 1}월</span>${i === nowM ? '<span class="chip accent">이번 달</span>' : ''}</h4>
            ${main.map((e) => `<div class="ev ${e.date < TODAY ? 'past' : ''}" data-ev="${esc(JSON.stringify(e))}" tabindex="0">
              <b class="num">${Number(e.date.slice(8))}일</b><div><span class="muted">${ic(TAX_ICON[e.tax] || 'file')}</span> ${esc(e.title)}${e.conditional ? ' <span class="chip warn">해당 시</span>' : ''}</div></div>`).join('')}
            ${monthly.length ? `<div class="ev"><b>매월</b><div class="muted">${[...new Set(monthly.map((e) => e.tax))].join(', ')} (${monthly.map((e) => Number(e.date.slice(8)) + '일').filter((v, k, a) => a.indexOf(v) === k).join(', ')})</div></div>` : ''}
            ${!list.length ? '<div class="tiny muted">신고 없음</div>' : ''}</div>`;
        }).join('')}</div>
        <div class="card" id="evDetail">${note('', '위 일정을 누르면 내용과 기한을 놓쳤을 때 붙는 가산세를 여기서 보여줍니다.')}</div>
        <div class="card small"><h3>${ic('x')}일반과세자인 나에게는 해당 없는 신고</h3>
          <ul style="margin:0;padding-left:18px"><li>사업장현황신고(2월 10일)는 부가세 면세사업자만 합니다.</li>
          <li>부가세 예정신고(4·10월)는 개인 일반과세자에게 선택 사항입니다. 원칙은 고지서 납부입니다.</li>
          <li>간이과세자 연 1회 신고는 해당 없습니다.</li></ul></div>
      </div>`;
  };
  function evDetail(e) {
    return `<div class="row">${`<span class="chip">${ic(TAX_ICON[e.tax] || 'file')}${esc(e.tax)}</span>`}${e.conditional ? '<span class="chip warn">해당 시</span>' : '<span class="chip accent">필수</span>'}<span class="chip">${ddayText(e.date)}</span></div>
      <h3 style="margin:10px 0 4px">${esc(e.date)} · ${esc(e.title)}</h3><div class="small muted">${esc(e.period)}${e.shifted ? ` · 원래 기한 ${e.originalDate} (휴일이라 연장)` : ''}</div>
      <p class="small">${esc(e.desc)}</p>${note('bad', `<b>기한을 넘기면</b> ${esc(e.penalty)}`)}`;
  }

  // ── 거래 장부 ───────────────────────────────────────────
  VIEWS.ledger = () => {
    const f = S.ledgerFilter;
    const years = [...new Set([String(S.profile.year), ...S.txs.map((t) => t.date.slice(0, 4))])].sort();
    const list = S.txs.filter((t) => (f.year === 'all' || t.date.startsWith(f.year)) && (f.kind === 'all' || t.kind === f.kind)).sort((a, b) => (a.date < b.date ? 1 : -1));
    const tot = list.reduce((a, t) => { if (t.kind === 'sale') a.sale += n(t.supply); else a.exp += n(t.supply); return a; }, { sale: 0, exp: 0 });
    const issues = list.filter((t) => t.kind === 'expense' && E.classifyExpense(t).warnings.length).length;
    const opts = (arr) => arr.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    const seg = (key, items) => `<div class="seg">${items.map(([v, l]) => `<button data-set="ledgerFilter.${key}" data-val="${v}" aria-pressed="${f[key] === v}">${l}</button>`).join('')}</div>`;
    return `${head('거래 장부', '매출과 비용을 기록하면 비용마다 경비 인정, 부가세 공제, 증빙 문제를 바로 판정합니다.')}
      <div class="stack">
        <div class="card"><h3>${ic('plus')}거래 추가</h3>
          <form id="txForm">
            <div class="seg" style="margin-bottom:12px"><button type="button" data-kind="sale" aria-pressed="true">${ic('up')} 매출</button><button type="button" data-kind="expense" aria-pressed="false">${ic('down')} 비용</button></div>
            <input type="hidden" name="kind" id="txKind" value="sale"/>
            <div class="form-grid">
              <label for="tx-date">날짜<input id="tx-date" type="date" name="date" value="${TODAY}" required /></label>
              <label for="tx-biz">업종<select id="tx-biz" name="bizId">${S.profile.businesses.map((b) => `<option value="${b.id}">${esc(shortBiz(b.id))}</option>`).join('')}</select></label>
              <label class="sale-only" for="tx-ch">어떻게 받았나<select id="tx-ch" name="channel">${opts(R.salesChannels)}</select></label>
              <label class="exp-only" for="tx-cat" hidden>비용 항목<select id="tx-cat" name="category">${opts(R.expenseCategories)}</select></label>
              <label class="exp-only" for="tx-ev" hidden>증빙<select id="tx-ev" name="evidence">${opts(R.evidenceTypes)}</select></label>
              <label for="tx-amt">금액<input id="tx-amt" type="number" name="amount" min="0" step="1" required inputmode="numeric" placeholder="예: 110000"/></label>
              <label for="tx-mode">금액 기준<select id="tx-mode" name="amountMode"><option value="gross">부가세 포함 합계</option><option value="supply">공급가액(부가세 별도)</option><option value="novat">부가세 없음(면세·해외·급여)</option></select></label>
              <label for="tx-memo">메모<input id="tx-memo" type="text" name="memo" placeholder="거래처·내용" /></label>
            </div>
            <div id="catHint" style="margin-top:10px"></div>
            <div class="row" style="margin-top:12px"><button class="btn" type="submit">${ic('plus')}기록하기</button></div>
          </form>
        </div>
        <div class="kpis">
          <div class="kpi"><div class="ico t-good">${ic('up')}</div><div class="label">매출 (공급가액)</div><div class="value">${W(tot.sale)}</div></div>
          <div class="kpi"><div class="ico t-warn">${ic('down')}</div><div class="label">비용 (공급가액)</div><div class="value">${W(tot.exp)}</div></div>
          <div class="kpi"><div class="ico">${ic('book')}</div><div class="label">거래 수</div><div class="value">${list.length}건</div></div>
          <div class="kpi"><div class="ico ${issues ? 't-warn' : 't-good'}">${ic(issues ? 'alert' : 'shield')}</div><div class="label">점검 필요</div><div class="value">${issues}건</div></div>
        </div>
        <div class="card">
          <div class="spread" style="margin-bottom:10px">
            <div class="row">${seg('year', [['all', '전체'], ...years.map((y) => [y, y])])}${seg('kind', [['all', '전체'], ['sale', '매출'], ['expense', '비용']])}</div>
            <div class="row"><button class="btn plain sm" data-act="csvExport">${ic('download')}CSV 내보내기</button>
              <label class="btn plain sm" for="csvImport" style="margin:0">${ic('upload')}CSV 가져오기<input type="file" accept=".csv,text/csv" id="csvImport" hidden /></label></div>
          </div>
          <div class="table-wrap"><table>
            <thead><tr><th></th><th>날짜</th><th>업종</th><th>내용</th><th class="num">공급가액</th><th class="num">부가세</th><th>판정</th><th></th></tr></thead>
            <tbody>${list.map((t) => {
              const c = t.kind === 'expense' ? E.classifyExpense(t) : null;
              const what = t.kind === 'sale' ? esc((R.salesChannels.find((x) => x.id === t.channel) || {}).name) : `${esc(c.cat.name)}<div class="tiny muted">${esc(c.ev.name)}</div>`;
              const check = c ? (c.warnings.length ? `<div class="issues">${c.warnings.map((w) => `<div>${ic('alert')}<span>${esc(w)}</span></div>`).join('')}</div>`
                : `<span class="chip good">${ic('check')}${c.vatDeductible ? '매입세액 공제' : '경비 인정'}</span>`) : '<span class="chip">매출</span>';
              return `<tr><td><span class="txkind ${t.kind}">${ic(t.kind === 'sale' ? 'up' : 'down')}</span></td><td class="num">${t.date.slice(2).replace(/-/g, '.')}</td>
                <td><span class="row" style="flex-wrap:nowrap">${bizDot(t.bizId)}${esc(shortBiz(t.bizId))}</span></td><td>${what}${t.memo ? `<div class="tiny muted">${esc(t.memo)}</div>` : ''}</td>
                <td class="num ${t.kind === 'sale' ? 'amt-sale' : ''}">${n(t.supply).toLocaleString()}</td><td class="num">${n(t.vat).toLocaleString()}</td><td>${check}</td>
                <td><button class="btn plain sm" data-del="${t.id}" aria-label="삭제">${ic('trash')}</button></td></tr>`;
            }).join('') || '<tr><td colspan="8" class="muted">거래가 없습니다. 위에서 첫 거래를 기록하세요.</td></tr>'}</tbody></table></div>
          <details style="margin-top:10px"><summary>CSV 형식 보기</summary>
            <p class="small">첫 줄: <code>date,kind,bizId,channel,category,evidence,supply,vat,memo</code><br/>
            kind = sale|expense · bizId = ${S.profile.businesses.map((b) => b.id).join('|')}<br/>
            channel = ${R.salesChannels.map((c) => c.id).join('|')}<br/>category = ${R.expenseCategories.map((c) => c.id).join('|')}<br/>
            evidence = ${R.evidenceTypes.map((c) => c.id).join('|')}</p></details>
        </div>
      </div>`;
  };

  // ── 부가가치세 ──────────────────────────────────────────
  VIEWS.vat = () => {
    const keys = [];
    for (let y = R.meta.taxYear - 1; y <= R.meta.taxYear + 1; y++) keys.push(`${y}-1`, `${y}-2`);
    const key = S.vatKey;
    const v = vatData(key); const r = v.res;
    if (!S.vat[key]) S.vat[key] = { preliminaryPaid: 0 };
    const dueDate = E.fmtDate(E.nextBusinessDay(v.h === 1 ? `${v.y}-07-25` : `${v.y + 1}-01-25`));
    const credits = r.cardCredit + r.eFiling + r.preliminaryPaid;
    const term = (l, val, cls = '') => `<div class="term ${cls}"><div class="l">${l}</div><div class="v">${val}</div></div>`;
    const op = (s) => `<div class="op">${s}</div>`;
    const sel = `<label for="vat-period" style="min-width:220px">과세기간<select id="vat-period" data-bind="vatKey">${keys.map((k) => `<option value="${k}" ${k === key ? 'selected' : ''}>${k.replace('-', '년 ')}기 (${k.endsWith('1') ? '1~6월' : '7~12월'})</option>`).join('')}</select></label>`;
    return `${head('부가가치세', `일반과세자 · 확정신고 기한 <b>${dueDate}</b> (${ddayText(dueDate)}) · 거래 장부 ${v.sum.count}건 자동 집계`, sel)}
      <div class="stack">
        <div class="card"><h3>${ic('receipt')}이번 기간 납부세액 계산</h3>
          <div class="eq">
            ${term('매출세액 (매출의 10%)', W(r.outputVat))}${op('−')}
            ${term('매입세액 공제', W(r.inputVat))}${op('−')}
            ${term('세액공제·기납부', W(credits))}${op('=')}
            ${term(r.payable < 0 ? '환급받을 세액' : '납부할 세액', W(Math.abs(r.payable)), r.payable < 0 ? 'refund' : 'result')}
          </div>
          <div class="cols-2" style="margin-top:16px">
            <div>${hbars([
              { l: '과세 매출 공급가액', v: v.sum.sales.taxable, c: 'var(--accent)' },
              { l: '매출세액', v: r.outputVat, c: 'var(--bar-neutral)' },
              { l: '공제 매입세액', v: r.inputVat, c: 'var(--good)' },
              { l: '불공제 매입세액', v: v.sum.purchases.nonDeductibleVat, c: 'var(--warn)' },
            ])}</div>
            <table class="small">
              <tr><td>신용카드매출전표 등 발행세액공제 (${pct(r.cardCreditRate)})${r.cardCreditNeedsCheck ? ' <span class="chip warn">연장 확인</span>' : ''}${!r.cardCreditEligible ? ' <span class="chip bad">10억 초과</span>' : ''}</td><td class="num">${W(r.cardCredit)}</td></tr>
              <tr><td>전자신고세액공제</td><td class="num">${W(r.eFiling)}</td></tr>
              <tr><td>예정고지(신고) 기납부</td><td class="num">${W(r.preliminaryPaid)}</td></tr>
              <tr><td>영세율 매출</td><td class="num">${W(v.sum.sales.zeroRated)}</td></tr>
            </table>
          </div>
          <div style="margin-top:12px">${r.nextPreliminary ? note('', `다음 예정고지 예상: 약 <b>${W(r.nextPreliminary)}</b> (${v.h === 1 ? '10월' : '4월'} 25일 납부)`, 'clock')
            : note('good', '다음 예정고지는 50만원 미만이라 고지되지 않을 예정입니다. 다음 확정신고 때 한 번에 냅니다.')}</div>
          <p class="small muted">불공제 매입세액은 사라지지 않고 소득세 계산 때 비용으로 들어갑니다.</p>
        </div>
        <div class="cols-2">
          <div class="card"><h3>${ic('sliders')}입력·보정</h3>
            <div class="form-grid">${field(`${v.h === 1 ? '4월' : '10월'} 예정고지로 낸 세액`, `vat.${key}.preliminaryPaid`)}${field('직전연도 공급가액 합계', 'profile.prevYearSupply', { hint: '카드공제 10억 판정' })}</div>
            <p class="small">카드공제 대상 카드·현금영수증 매출: <b>${W(v.issuerCard)}</b><br/><span class="muted">대상 업종은 설정에서 지정합니다. 기본값은 SNS마켓(소매)만 대상입니다.</span></p>
          </div>
          <div class="card"><h3>${ic('shield')}신고 전 홈택스 대조</h3>
            <div style="display:grid;gap:8px" class="small">
              ${['전자세금계산서 매출·매입 합계', '신용카드 매출자료 (카드사·PG·플랫폼)', '사업용 신용카드 매입내역', '현금영수증 매출·매입'].map((x) => `<div class="row">${ic('check')}${x}</div>`).join('')}
            </div>
            <div style="margin-top:10px">${note('warn', '장부와 다르면 홈택스 자료가 기준입니다.')}</div>
            <details style="margin-top:10px"><summary>매입세액 공제가 안 되는 대표 사례</summary>
              <ul class="small" style="padding-left:18px"><li>일반 승용차 구입·렌트·유류비·수리비</li><li>접대비(기업업무추진비)</li><li>사업과 무관한 지출, 면세사업 관련 매입</li>
              <li>간이영수증만 받은 경우</li><li>해외 결제 (메타·구글 광고, 해외 SaaS)</li><li>항공권·택시, 도서·상품권 등 면세 품목</li></ul></details>
          </div>
        </div>
      </div>`;
  };

  // ── 종합소득세 ──────────────────────────────────────────
  function bracketMeter(base) {
    const br = R.incomeTaxBrackets.slice(0, 5); // 3억까지 표시
    const idx = R.incomeTaxBrackets.findIndex((b) => base <= b.upTo);
    const shown = Math.min(idx, br.length - 1);
    let lo = shown === 0 ? 0 : br[shown - 1].upTo;
    const hi = br[shown].upTo;
    const pos = ((shown + Math.min(1, (base - lo) / (hi - lo))) / br.length) * 100;
    const next = R.incomeTaxBrackets[idx + 1];
    return `<div class="brackets">${br.map((b, i) => `<div class="${i === shown ? 'on' : i < shown ? 'past' : ''}">${b.rate * 100}%</div>`).join('')}
        <span class="marker" style="left:${Math.max(4, Math.min(96, pos))}%">과세표준 ${short(base)}</span></div>
      <div class="bracket-scale">${br.map((b) => `<span>${short(b.upTo)}</span>`).join('')}</div>
      <p class="small">현재 <b>${pct(R.incomeTaxBrackets[idx].rate)}</b> 구간 (지방세 포함 ${pct(R.incomeTaxBrackets[idx].rate * 1.1)}).
      ${next ? `다음 ${pct(next.rate)} 구간까지 ${W(R.incomeTaxBrackets[idx].upTo - base)} 남았습니다.` : ''} 공제 100만원을 늘리면 세금이 약 ${W(1e6 * R.incomeTaxBrackets[idx].rate * 1.1)} 줄어듭니다.</p>`;
  }
  function flowChart(yd, r) {
    const max = Math.max(1, yd.totalRev, r.totalIncome);
    const rows = [
      ['수입(매출)', yd.totalRev, ''], ['− 경비', yd.totalRev - r.businessIncome, 'minus'], ['사업소득금액', r.businessIncome, 'key'],
      ['− 소득공제', r.totalDeduction, 'minus'], ['과세표준', r.taxBase, 'key'], ['산출세액', r.calculatedTax, ''],
      ['− 감면·공제', r.smeReduction + r.totalCredits, 'minus'], ['결정세액 + 지방세', r.totalBurden, 'key'],
    ];
    return `<div class="flow">${rows.map(([l, v, c]) => `<div class="flow-row ${c}"><span>${l}</span><div><div class="bar" style="width:${Math.max(0.4, (Math.max(0, v) / max) * 100)}%"></div></div><span class="v">${W(v)}</span></div>`).join('')}</div>`;
  }
  VIEWS.income = () => {
    const p = S.profile; const y = p.year;
    const yd = yearData(y); const b = yd.book;
    const yearSeg = `<div class="seg">${[y - 1, y, y + 1].map((x) => `<button data-set="profile.year" data-val="${x}" data-num="1" aria-pressed="${x === y}">${x}년 귀속</button>`).join('')}</div>`;
    const cmp = yd.est ? { book: b.totalBurden, est: yd.est.totalBurden + yd.estPenalty } : null;
    const row = (label, val, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num">${val}</td></tr>`;
    return `${head(`${y}년 귀속 종합소득세`, `${y + 1}년 5월 신고 · <span class="chip ${yd.cls.isSimpleBook ? 'good' : 'warn'}">${yd.cls.obligation}</span>${yd.cls.sincerityCheck ? ' <span class="chip bad">성실신고확인대상</span>' : ''}`, yearSeg)}
      <div class="stack">
        <div class="kpis">
          <div class="kpi"><div class="ico t-accent">${ic('won')}</div><div class="label">예상 세금 (소득세 + 지방세)</div><div class="value">${W(b.totalBurden)}</div><div class="hint">실효세율 ${pct(b.effectiveRate)}</div></div>
          <div class="kpi"><div class="ico">${ic('wallet')}</div><div class="label">이미 낸 세금</div><div class="value">${W(b.prepaidTotal)}</div><div class="hint">중간예납·3.3% 원천징수</div></div>
          <div class="kpi"><div class="ico ${b.payable < 0 ? 't-good' : 't-warn'}">${ic(b.payable < 0 ? 'down' : 'up')}</div><div class="label">5월에 낼 소득세</div><div class="value">${b.payable < 0 ? `환급 ${W(-b.payable)}` : W(b.payable)}</div><div class="hint">지방세 별도 ${W(b.localPayable)}</div></div>
          <div class="kpi"><div class="ico">${ic('clock')}</div><div class="label">분납 가능액</div><div class="value">${b.installmentMax ? W(b.installmentMax) : '해당 없음'}</div><div class="hint">1천만원 초과 시 2개월 뒤 납부</div></div>
        </div>
        <div class="cols-2">
          <div class="card"><h3>${ic('trend')}세금이 계산되는 흐름 (장부 신고)</h3>${flowChart(yd, b)}</div>
          <div class="card"><h3>${ic('won')}내 세율 구간</h3>${bracketMeter(b.taxBase)}</div>
        </div>
        <div class="card"><h3>${ic('shield')}장부 신고 vs 추계(경비율) 신고</h3>
          ${cmp ? (() => {
            const mx = Math.max(cmp.book, cmp.est, 1);
            const win = cmp.book <= cmp.est ? 'book' : 'est';
            return `<div class="vs">
              <div class="vs-row ${win === 'book' ? 'win' : ''}"><span>장부 신고<div class="tiny muted">실제 경비</div></span><div class="vs-track"><div class="vs-bar" style="width:${(cmp.book / mx) * 80}%"></div><span>${W(cmp.book)}</span></div></div>
              <div class="vs-row ${win === 'est' ? 'win' : ''}"><span>추계 신고<div class="tiny muted">${yd.cls.simpleRateAllowed ? '단순경비율' : '기준경비율'}${yd.estPenalty ? ' + 가산세' : ''}</div></span><div class="vs-track"><div class="vs-bar" style="width:${(cmp.est / mx) * 80}%"></div><span>${W(cmp.est)}</span></div></div></div>
              <div style="margin-top:12px">${win === 'book' ? note('good', `장부 신고가 <b>${W(cmp.est - cmp.book)}</b> 유리합니다.`) : note('warn', `추계 신고가 ${W(cmp.book - cmp.est)} 적게 나옵니다. 다만 적자 이월공제를 못 받고 세무 리스크가 있습니다.`)}</div>
              ${!yd.cls.isSimpleBook ? `<div style="margin-top:8px">${note('bad', '복식부기의무자가 추계로 신고하면 무신고로 봅니다. 사실상 장부 신고만 가능합니다.')}</div>` : ''}
              <details style="margin-top:8px"><summary>추계 소득 계산 내역</summary><div class="small">${yd.estDetail.map((d) => `<div>${bizDot(d.b.id)} ${esc(shortBiz(d.b.id))}: ${d.r.method} → ${W(d.r.income)}${d.r.cap != null ? ` (기준 ${W(d.r.standardIncome)}, 상한 ${W(d.r.cap)})` : ''}</div>`).join('')}</div></details>`;
          })() : note('', `비교하려면 <a href="#" data-goto="settings">설정</a>에서 업종별 단순·기준경비율을 입력하세요. 아직 없는 업종: ${yd.missingRates.map((x) => esc(shortBiz(x.id))).join(', ')}`)}
        </div>
        <div class="card"><h3>${ic('book')}업종별 수입·경비</h3>
          <div class="table-wrap"><table>
            <thead><tr><th>업종</th><th class="num">수입(장부)</th><th class="num">경비(장부)</th><th>장부 대신 직접 입력</th><th class="num">경비율 단순/기준</th></tr></thead>
            <tbody>${yd.biz.map((x, i) => `<tr><td><span class="row" style="flex-wrap:nowrap">${bizDot(x.id)}<span>${esc(shortBiz(x.id))}<div class="tiny muted">${R.industryGroups[x.group].label}</div></span></span></td>
              <td class="num">${W(x.ledgerRev)}</td><td class="num">${W(x.ledgerExp)}</td>
              <td><div class="row" style="flex-wrap:nowrap"><input aria-label="수입 직접 입력" id="mr-${i}" style="width:120px" type="number" placeholder="수입" data-bind="profile.businesses.${i}.manualRevenue" data-num="1" data-allow-empty="1" value="${esc(x.manualRevenue)}"/>
              <input aria-label="경비 직접 입력" id="me-${i}" style="width:120px" type="number" placeholder="경비" data-bind="profile.businesses.${i}.manualExpense" data-num="1" data-allow-empty="1" value="${esc(x.manualExpense)}"/></div></td>
              <td class="num">${x.simpleRate ?? '-'}% / ${x.standardRate ?? '-'}%</td></tr>`).join('')}
            <tr class="total"><td>합계</td><td class="num">${W(yd.totalRev)}</td><td class="num">${W(yd.totalExp)}</td><td></td><td></td></tr></tbody></table></div>
          ${yd.entExcess ? note('warn', `접대비 한도 초과 ${W(yd.entExcess)}는 경비에서 뺐습니다.`) : ''}
          <p class="tiny muted">${yd.cls.reasons.map(esc).join(' · ')}</p>
        </div>
        <div class="cols-2">
          <div class="card"><h3>${ic('users')}소득공제</h3>
            <div class="form-grid">
              ${field('기본공제 인원', 'profile.ded.basic', { hint: '본인 포함' })}${field('70세 이상 인원', 'profile.ded.elderly')}${field('장애인 인원', 'profile.ded.disabled')}
              ${field('국민연금 (연)', 'profile.ded.nationalPension')}${field('노란우산 (연)', 'profile.ded.yellowUmbrella')}${field('기타 소득공제', 'profile.ded.otherDeductions')}
              ${field('다른 종합소득금액', 'profile.ded.otherIncome', { hint: '근로 등' })}
            </div>
            ${field('부녀자 공제 해당', 'profile.ded.womanHead', { type: 'checkbox' })}${field('한부모 공제 해당', 'profile.ded.singleParent', { type: 'checkbox' })}
          </div>
          <div class="card"><h3>${ic('wallet')}세액공제·이미 낸 세금</h3>
            <div class="form-grid">
              ${field('연금저축', 'profile.ded.pensionSavings')}${field('IRP', 'profile.ded.irp')}${field('중소기업 감면율(%)', 'profile.ded.smeReductionRate', { hint: '해당 시' })}
              ${field('기타 세액공제', 'profile.ded.otherCredits')}${field('중간예납 (11월)', 'profile.prepaid.interim')}
              ${field('원천징수 소득세', 'profile.prepaid.withheld', { hint: '3.3% 중 3%' })}${field('원천징수 지방세', 'profile.prepaid.withheldLocal', { hint: '0.3%' })}
            </div>
            ${yd.cls.isSimpleBook ? field('복식부기로 장부를 써서 신고 (기장세액공제 20%, 최대 100만원)', 'profile.ded.doubleEntryBookkeepingCredit', { type: 'checkbox' }) : ''}
          </div>
        </div>
        <div class="card"><h3>${ic('list')}계산 상세 (장부 신고)</h3><div class="table-wrap"><table>
          ${row('사업소득금액', W(b.businessIncome))}${row('+ 다른 종합소득금액', W(b.totalIncome - b.businessIncome))}
          ${row('− 인적공제', W(b.deductions.personal))}${row('− 국민연금', W(b.deductions.nationalPension))}${row('− 노란우산', W(b.deductions.yellowUmbrella))}${row('− 기타 소득공제', W(b.deductions.other))}
          ${row('과세표준', W(b.taxBase), 'total')}${row(`산출세액 (${pct(b.marginalRate)} 구간)`, W(b.calculatedTax))}
          ${row('− 세액감면', W(b.smeReduction))}${row(`− 세액공제 (표준 ${short(b.credits.standard)}·전자신고 ${short(b.credits.eFiling)}·연금 ${short(b.credits.pensionAccount)}·기장 ${short(b.credits.bookkeeping)})`, W(b.totalCredits))}
          ${row('결정세액', W(b.determinedTax), 'total')}${row('+ 지방소득세 (10%)', W(b.localTax))}${row('− 이미 낸 세금', W(b.prepaidTotal))}
          ${row('소득세 납부(환급)', b.payable < 0 ? `환급 ${W(-b.payable)}` : W(b.payable), 'total')}${row('지방소득세 납부(환급)', b.localPayable < 0 ? `환급 ${W(-b.localPayable)}` : W(b.localPayable))}
        </table></div></div>
      </div>`;
  };

  // ── 절세 체크 ───────────────────────────────────────────
  VIEWS.tips = () => {
    const yd = yearData(S.profile.year);
    const tips = tipsFor(yd);
    const total = tips.reduce((s, t) => s + (t.saving || 0), 0);
    const label = { high: '절세 효과 큼', mid: '절세', warn: '주의', info: '알아두기' };
    const habits = [
      ['wallet', '사업용 계좌·카드를 개인용과 분리', '복식부기의무자는 사업용계좌 신고 의무가 있습니다.'],
      ['receipt', '3만원 넘는 지출은 적격증빙으로', '세금계산서, 사업용카드, 지출증빙 현금영수증. 간이영수증은 피하세요.'],
      ['file', '세금계산서는 다음달 10일까지 발행', '지연 발행 1%, 미발행 2% 가산세.'],
      ['shield', '매월 홈택스와 장부 대조', '카드, 현금영수증, 세금계산서 내역.'],
      ['users', '프리랜서 지급 시 3.3% 원천징수', '다음달 10일 원천세 신고, 다음달 말일 간이지급명세서.'],
      ['piggy', '12월에 공제 한도 채우기', '노란우산, 연금저축, IRP 추가 납입. 필요한 비품 구입 시기도 검토.'],
    ];
    return `${head(`절세 체크 · ${S.profile.year}년`, '입력한 장부와 공제 정보로 아직 챙기지 않은 항목을 찾습니다.')}
      <div class="stack">
        ${total ? `<div class="card next"><div class="dday" style="background:var(--good);color:#fff"><div><small>추가 절세</small><div class="dday-num" style="font-size:22px">${short(total)}원</div><small>추정</small></div></div>
          <div><h2>실행하면 약 ${W(total)}을 더 줄일 수 있어요</h2><p class="small muted">한계세율(지방세 포함) 기준 추정치입니다. 실제 효과는 신고 시 확정됩니다.</p></div></div>` : ''}
        <div class="tips">${tips.map((t) => `<div class="tipc ${t.level}"><div class="head"><div class="ico">${ic(TIP_ICON[t.level])}</div>
          <div><span class="chip ${t.level === 'warn' ? 'warn' : t.level === 'info' ? '' : 'good'}">${label[t.level]}</span><div class="t" style="margin-top:4px">${esc(t.title)}</div></div></div>
          <div class="d">${esc(t.detail)}</div>${t.saving ? `<div class="save">${ic('piggy')} 예상 절세 ${W(t.saving)}</div>` : ''}</div>`).join('')}</div>
        <div class="card"><h3>${ic('check')}연중 습관</h3><div class="tips">${habits.map(([i, t, d]) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:12px"><div class="kpi" style="padding:0;border:0;box-shadow:none;background:none"><div class="ico">${ic(i)}</div></div><div><b class="small">${t}</b><div class="small muted">${d}</div></div></div>`).join('')}</div></div>
      </div>`;
  };

  // ── 가산세 ──────────────────────────────────────────────
  VIEWS.penalty = () => {
    const P = S.penalty;
    const r = E.calcPenalty({ ...P, taxAmount: n(P.taxAmount), revenue: n(P.revenue) });
    const tax = n(P.taxAmount);
    const total = tax + r.total || 1;
    const types = [['noFiling', '신고를 안 했어요'], ['underFiling', '적게 신고했어요'], ['latePayOnly', '납부만 늦었어요']];
    const table = P.type === 'noFiling' ? R.penalty.lateFilingReduction : P.type === 'underFiling' ? R.penalty.amendedReduction : [];
    const monthsLate = P.filedDate ? E.daysBetween(P.dueDate, P.filedDate) / 30.4 : 0;
    return `${head('가산세 계산', '기한을 놓쳤을 때 얼마가 붙는지, 언제까지 신고하면 얼마나 줄어드는지 계산합니다.')}
      <div class="stack">
        <div class="card"><div class="seg">${types.map(([v, l]) => `<button data-set="penalty.type" data-val="${v}" aria-pressed="${P.type === v}">${l}</button>`).join('')}</div>
          <div class="form-grid" style="margin-top:14px">
            ${field(P.type === 'latePayOnly' ? '미납세액' : P.type === 'noFiling' ? '냈어야 할 세액' : '덜 신고한 세액', 'penalty.taxAmount')}
            ${field('법정 기한', 'penalty.dueDate', { type: 'date' })}
            ${P.type !== 'latePayOnly' ? field('신고한 날 (예정)', 'penalty.filedDate', { type: 'date' }) : ''}
            ${field('납부한 날 (예정)', 'penalty.paidDate', { type: 'date' })}
            ${P.type === 'noFiling' && P.doubleEntry ? field('수입금액(매출)', 'penalty.revenue') : ''}
          </div>
          <div class="row">${P.type !== 'latePayOnly' ? field('부정행위 (이중장부·허위증빙 등)', 'penalty.fraud', { type: 'checkbox' }) : ''}
            ${P.type === 'noFiling' ? field('종합소득세 복식부기의무자', 'penalty.doubleEntry', { type: 'checkbox' }) : ''}</div>
        </div>
        <div class="cols-2">
          <div class="card"><h3>${ic('alert')}결과</h3>
            <div class="big">${W(r.total)}</div><div class="small muted">가산세 합계 · 본세 포함 ${W(tax + r.total)}</div>
            <div class="share" style="height:22px;margin-top:14px">
              <div style="flex:${tax};background:var(--bar-neutral)" data-tip="본세 ${W(tax)}"></div>
              ${r.filingAfterReduction ? `<div style="flex:${r.filingAfterReduction};background:var(--warn)" data-tip="신고불성실가산세 ${W(r.filingAfterReduction)}"></div>` : ''}
              ${r.latePayment ? `<div style="flex:${r.latePayment};background:var(--bad)" data-tip="납부지연가산세 ${W(r.latePayment)}"></div>` : ''}
            </div>
            <div class="shares">
              <div class="r"><i class="dot" style="background:var(--bar-neutral)"></i><span>본세</span><b class="num">${W(tax)}</b><span class="tiny muted">${pct(tax / total)}</span></div>
              ${P.type !== 'latePayOnly' ? `<div class="r"><i class="dot" style="background:var(--warn)"></i><span>신고불성실 (${esc(r.filingBasis)}, 감면 ${pct(r.reductionRate)})</span><b class="num">${W(r.filingAfterReduction)}</b><span class="tiny muted">${pct(r.filingAfterReduction / total)}</span></div>` : ''}
              <div class="r"><i class="dot" style="background:var(--bad)"></i><span>납부지연 (${r.lateDays}일 × 0.022%)</span><b class="num">${W(r.latePayment)}</b><span class="tiny muted">${pct(r.latePayment / total)}</span></div>
            </div>
            <div style="margin-top:12px">${note('warn', esc(r.note))}</div>
          </div>
          <div class="card"><h3>${ic('clock')}빨리 신고할수록 줄어드는 가산세</h3>
            ${table.length ? `<div class="hbars">${table.map((t, i) => {
              const prev = i === 0 ? 0 : table[i - 1].withinMonths;
              const on = !P.fraud && P.filedDate && monthsLate > prev && monthsLate <= t.withinMonths + 0.05;
              return `<div class="hbar"><span class="nm">${t.withinMonths < 12 ? `${t.withinMonths}개월` : `${t.withinMonths / 12}년`} 이내</span><div class="tr"><div style="width:${t.rate * 100}%;background:${on ? 'var(--good)' : 'var(--bar-neutral)'}"></div></div><span class="v" style="${on ? 'color:var(--good);font-weight:700' : ''}">${pct(t.rate)} 감면${on ? ' ← 지금' : ''}</span></div>`;
            }).join('')}</div><p class="small muted" style="margin-top:10px">부정행위가 있으면 감면되지 않습니다. 납부지연가산세는 어느 경우에도 감면이 없으니 납부부터 서두르세요.</p>`
            : note('', '신고는 기한 안에 했으므로 신고 관련 가산세는 없습니다. 납부지연가산세만 하루 0.022%씩 붙습니다.')}
          </div>
        </div>
        <div class="card small"><h3>${ic('list')}가산세 한눈에</h3><div class="table-wrap"><table>
          <thead><tr><th>종류</th><th>요율</th><th>감면</th></tr></thead><tbody>
          <tr><td>무신고</td><td>납부세액 20% (부정 40%), 복식부기의무자는 수입금액 0.07%와 비교해 큰 금액</td><td>1개월 50% · 3개월 30% · 6개월 20%</td></tr>
          <tr><td>과소신고</td><td>10% (부정 40%)</td><td>1개월 90% · 3개월 75% · 6개월 50% · 1년 30% · 1.5년 20% · 2년 10%</td></tr>
          <tr><td>납부지연</td><td>1일 0.022% (연 약 8%) + 고지 후 미납 3%</td><td>없음</td></tr>
          <tr><td>무기장</td><td>산출세액 20% (직전 수입 4,800만원 미만·신규 제외)</td><td>무신고가산세와 중 큰 것</td></tr>
          <tr><td>세금계산서</td><td>미발급 2% · 지연발급 1% · 미전송 0.5% · 지연전송 0.3%</td><td></td></tr>
          <tr><td>증빙불비</td><td>3만원 초과 적격증빙 미수취 금액의 2%</td><td>소규모사업자·추계 신고자 제외</td></tr>
          <tr><td>원천징수 납부지연</td><td>3% + 1일 0.022% (최대 10%)</td><td></td></tr></tbody></table></div></div>
      </div>`;
  };

  // ── 비용 가이드 ─────────────────────────────────────────
  VIEWS.guide = () => {
    const mark = { yes: ['good', 'check', '인정'], partial: ['warn', 'alert', '조건부'], no: ['bad', 'x', '불가'], depends: ['warn', 'alert', '경우에 따라'] };
    const chip = (k, what) => { const [c, i, l] = mark[k]; return `<span class="chip ${c}">${ic(i)}${what} ${l}</span>`; };
    const f = S.guideFilter;
    const list = R.expenseCategories.filter((c) => f === 'all' || (f === 'vat' && c.vat === 'yes') || (f === 'novat' && c.vat !== 'yes' && c.expense !== 'no') || (f === 'no' && c.expense === 'no'));
    const seg = [['all', '전체'], ['vat', '부가세 공제 O'], ['novat', '경비만 인정'], ['no', '경비 불가']];
    return `${head('비용 가이드', '이 지출이 소득세 경비가 되는지, 부가세를 돌려받을 수 있는지 확인하세요.', `<div class="seg">${seg.map(([v, l]) => `<button data-set="guideFilter" data-val="${v}" aria-pressed="${f === v}">${l}</button>`).join('')}</div>`)}
      <div class="stack">
        <div class="gcards">${list.map((c) => `<div class="gcard"><div class="t">${esc(c.name)}</div><div class="marks">${chip(c.expense, '경비')}${chip(c.vat, '부가세')}</div>${c.note ? `<div class="d">${esc(c.note)}</div>` : ''}</div>`).join('')}</div>
        <div class="card small"><h3>${ic('shield')}증빙 원칙</h3><div class="tips">
          ${[['receipt', '적격증빙 4가지', '세금계산서, 계산서, 신용·체크카드 전표, 지출증빙 현금영수증. 이것만 부가세 공제가 됩니다.'],
            ['alert', '3만원 초과 거래', '적격증빙이 없으면 경비는 인정돼도 금액의 2%가 가산세로 붙습니다.'],
            ['file', '경조사비', '1건 20만원까지 청첩장 등으로 인정됩니다.'],
            ['clock', '보관 기간', '장부와 증빙은 신고기한부터 5년간 보관합니다.']].map(([i, t, d]) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:10px"><span class="chip">${ic(i)}</span><div><b>${t}</b><div class="muted">${d}</div></div></div>`).join('')}
        </div></div>
      </div>`;
  };

  // ── 설정 ────────────────────────────────────────────────
  VIEWS.settings = () => {
    const p = S.profile;
    return `${head('사업자 설정', '업종 정보와 직전연도 실적을 입력하면 장부 의무와 고지 예상이 정확해집니다.')}
      <div class="stack">
        <div class="card"><h3>${ic('building')}업종별 정보</h3>
          ${note('', '경비율은 매년 3월쯤 국세청 고시로 바뀝니다. 홈택스 › 조회/발급 › 기타조회 › 기준·단순경비율에서 업종코드로 찾아 입력하세요.')}
          <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>업종</th><th>업종코드</th><th>업종군</th><th>직전연도 수입</th><th>단순경비율(%)</th><th>기준경비율(%)</th><th>카드공제 대상</th></tr></thead>
          <tbody>${p.businesses.map((b, i) => `<tr><td><span class="row" style="flex-wrap:nowrap">${bizDot(b.id)}<span>${esc(shortBiz(b.id))}<div class="tiny muted">${esc(b.name)}</div></span></span></td>
            <td><input aria-label="업종코드" id="ic-${i}" style="width:90px" type="text" data-bind="profile.businesses.${i}.industryCode" value="${esc(b.industryCode)}"/></td>
            <td><select aria-label="업종군" id="gr-${i}" data-bind="profile.businesses.${i}.group">${Object.keys(R.industryGroups).map((g) => `<option value="${g}" ${b.group === g ? 'selected' : ''}>${esc(R.industryGroups[g].label)}</option>`).join('')}</select></td>
            <td><input aria-label="직전연도 수입" id="pr-${i}" style="width:130px" type="number" data-num="1" data-bind="profile.businesses.${i}.prevRevenue" value="${esc(b.prevRevenue)}"/></td>
            <td><input aria-label="단순경비율" id="sr-${i}" style="width:80px" type="number" step="0.1" data-num="1" data-allow-empty="1" data-bind="profile.businesses.${i}.simpleRate" value="${esc(b.simpleRate ?? '')}"/></td>
            <td><input aria-label="기준경비율" id="st-${i}" style="width:80px" type="number" step="0.1" data-num="1" data-allow-empty="1" data-bind="profile.businesses.${i}.standardRate" value="${esc(b.standardRate ?? '')}"/></td>
            <td><input aria-label="카드공제 대상" id="ri-${i}" type="checkbox" data-bind="profile.businesses.${i}.receiptIssuer" ${b.receiptIssuer ? 'checked' : ''}/></td></tr>`).join('')}</tbody></table></div>
          <p class="tiny muted">업종코드 기본값(SNS마켓 525104, 경영컨설팅 741400)은 예시입니다. 실제 등록 코드와 대조하세요. 포털 업종코드는 직접 입력하세요.</p>
        </div>
        <div class="cols-2">
          <div class="card"><h3>${ic('users')}사업자 상태</h3>
            ${field('올해 새로 개업했어요', 'profile.isNewBusiness', { type: 'checkbox' })}
            ${field('경영지도사 등 전문자격으로 컨설팅해요 (복식부기 의무)', 'profile.isProfessional', { type: 'checkbox' })}
            ${field('직원이 있어요 (원천세·4대보험)', 'profile.hasEmployees', { type: 'checkbox' })}
            ${field('프리랜서에게 3.3% 떼고 지급해요', 'profile.paysFreelancers', { type: 'checkbox' })}
            ${field('주민세 사업소분 대상이에요 (직전 공급가액 8천만원 이상)', 'profile.localResidentTax', { type: 'checkbox' })}
          </div>
          <div class="card"><h3>${ic('clock')}직전 신고 정보 (고지 예상용)</h3>
            <div class="form-grid">
              ${field('직전연도 부가세 공급가액', 'profile.prevYearSupply')}
              ${field('직전 기간 부가세 납부세액', 'profile.prevVatHalf', { hint: '예정고지는 1/2' })}
              ${field('직전연도 종소세 결정세액', 'profile.prevIncomeTax', { hint: '중간예납은 1/2' })}
            </div>
          </div>
        </div>
        <div class="card"><h3>${ic('file')}데이터 관리</h3>
          <div class="row">
            <button class="btn plain" data-act="backup">${ic('download')}백업 파일 받기</button>
            <label class="btn plain" for="restore" style="margin:0">${ic('upload')}백업 불러오기<input type="file" accept="application/json,.json" id="restore" hidden/></label>
            <button class="btn plain" data-act="sample">${ic('book')}예시 데이터 불러오기</button>
            ${S.confirmReset ? `<button class="btn danger" data-act="reset">${ic('alert')}정말 모두 지울까요? 한 번 더 누르면 삭제</button><button class="btn plain" data-act="cancelReset">취소</button>`
              : `<button class="btn danger" data-act="askReset">${ic('trash')}전체 초기화</button>`}
          </div>
          <div id="backupBox"></div>
        </div>
      </div>`;
  };

  // ── 이벤트 ──────────────────────────────────────────────
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-goto],[data-del],[data-act],[data-set],[data-kind],[data-ev]');
    if (!t) return;
    if (t.dataset.tab || t.dataset.goto) {
      e.preventDefault(); S.tab = t.dataset.tab || t.dataset.goto; save(); render(); window.scrollTo(0, 0);
    } else if (t.dataset.del) {
      S.txs = S.txs.filter((x) => x.id !== t.dataset.del); save(); render(); toast('삭제했습니다');
    } else if (t.dataset.set) {
      setPath(S, t.dataset.set, t.dataset.num || /^\d+$/.test(t.dataset.val) && t.dataset.set !== 'ledgerFilter.year' ? Number(t.dataset.val) : t.dataset.val);
      save(); render();
    } else if (t.dataset.kind) {
      $('#txKind').value = t.dataset.kind;
      t.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      updateTxForm();
    } else if (t.dataset.ev) {
      $('#evDetail').innerHTML = evDetail(JSON.parse(t.dataset.ev));
      $('#evDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (t.dataset.act) ACTIONS[t.dataset.act]?.();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.ev) e.target.click();
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'csvImport') return importCsv(el.files[0]);
    if (el.id === 'restore') return restore(el.files[0]);
    if (el.name === 'category') return updateTxForm();
    if (!el.dataset.bind) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.dataset.num) v = el.value === '' ? (el.dataset.allowEmpty ? '' : 0) : Number(el.value);
    else v = el.value;
    setPath(S, el.dataset.bind, v);
    save();
    const focusId = document.activeElement && document.activeElement.id;
    render();
    if (focusId && $(`#${CSS.escape(focusId)}`)) $(`#${CSS.escape(focusId)}`).focus();
  });

  // 차트 툴팁
  const tipEl = $('#tip');
  function showTip(target, x, y) {
    tipEl.innerHTML = target.dataset.tip; tipEl.hidden = false;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    tipEl.style.left = `${Math.min(window.innerWidth - w - 8, Math.max(8, x + 14))}px`;
    tipEl.style.top = `${Math.max(8, y - h - 12)}px`;
  }
  document.addEventListener('mousemove', (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (t) showTip(t, e.clientX, e.clientY); else tipEl.hidden = true;
  });
  document.addEventListener('focusin', (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (t) { const r = t.getBoundingClientRect(); showTip(t, r.left + r.width / 2, r.top); }
  });
  document.addEventListener('focusout', () => (tipEl.hidden = true));

  function updateTxForm() {
    const f = $('#txForm'); if (!f) return;
    const isSale = f.kind.value === 'sale';
    f.querySelectorAll('.sale-only').forEach((x) => (x.hidden = !isSale));
    f.querySelectorAll('.exp-only').forEach((x) => (x.hidden = isSale));
    const c = R.expenseCategories.find((x) => x.id === f.category.value);
    if (!isSale && c) {
      const m = { yes: '인정', partial: '조건부', no: '불가', depends: '경우에 따라' };
      $('#catHint').innerHTML = `<div class="row"><span class="chip ${c.expense === 'yes' ? 'good' : c.expense === 'no' ? 'bad' : 'warn'}">경비 ${m[c.expense]}</span><span class="chip ${c.vat === 'yes' ? 'good' : c.vat === 'no' ? 'bad' : 'warn'}">부가세 공제 ${m[c.vat]}</span></div>${c.note ? `<div class="small muted" style="margin-top:6px">${esc(c.note)}</div>` : ''}`;
      if (c.vat === 'no' && f.amountMode.value === 'supply') f.amountMode.value = 'gross';
    } else $('#catHint').innerHTML = '';
  }
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'txForm') return;
    e.preventDefault();
    const f = e.target;
    const amt = Number(f.amount.value);
    let supply, vat;
    if (f.amountMode.value === 'gross') { supply = Math.round(amt / 1.1); vat = amt - supply; }
    else if (f.amountMode.value === 'supply') { supply = amt; vat = Math.round(amt * 0.1); }
    else { supply = amt; vat = 0; }
    const kind = f.kind.value;
    S.txs.push({
      id: Math.random().toString(36).slice(2, 10), date: f.date.value, kind, bizId: f.bizId.value,
      channel: kind === 'sale' ? f.channel.value : undefined, category: kind === 'expense' ? f.category.value : undefined,
      evidence: kind === 'expense' ? f.evidence.value : undefined, supply, vat, memo: f.memo.value.trim(),
    });
    S.ledgerFilter.year = f.date.value.slice(0, 4);
    const keep = { kind, bizId: f.bizId.value, category: f.category.value, evidence: f.evidence.value };
    save(); render(); toast(`${kind === 'sale' ? '매출' : '비용'} ${W(supply + vat)} 기록했습니다`);
    const nf = $('#txForm');
    nf.bizId.value = keep.bizId; nf.category.value = keep.category; nf.evidence.value = keep.evidence;
    const btn = nf.querySelector(`[data-kind="${keep.kind}"]`); if (btn) btn.click();
  });

  // ── 파일 입출력 ─────────────────────────────────────────
  function download(name, text, type) {
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) { /* 다운로드가 막힌 환경 */ }
  }
  const CSV_COLS = ['date', 'kind', 'bizId', 'channel', 'category', 'evidence', 'supply', 'vat', 'memo'];
  const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }
  function importCsv(file) {
    if (!file) return;
    file.text().then((text) => {
      const rows = parseCsv(text.replace(/^﻿/, ''));
      const hd = (rows.shift() || []).map((h) => h.trim());
      let added = 0;
      for (const r of rows) {
        const o = Object.fromEntries(hd.map((h, i) => [h, (r[i] || '').trim()]));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date) || !['sale', 'expense'].includes(o.kind)) continue;
        S.txs.push({ id: Math.random().toString(36).slice(2, 10), date: o.date, kind: o.kind, bizId: o.bizId || 'sns',
          channel: o.kind === 'sale' ? o.channel || 'other' : undefined, category: o.kind === 'expense' ? o.category || 'other' : undefined,
          evidence: o.kind === 'expense' ? o.evidence || 'none' : undefined, supply: n(o.supply), vat: n(o.vat), memo: o.memo || '' });
        added++;
      }
      save(); render(); toast(`${added}건 가져왔습니다`);
    });
  }
  function restore(file) {
    if (!file) return;
    file.text().then((text) => {
      try {
        const data = JSON.parse(text);
        if (!data.profile) throw new Error('세금 비서 백업 형식이 아닙니다');
        S = deepMerge(defaultState(), data); S.sampleMode = false; save(); render(); toast('백업을 복원했습니다');
      } catch (err) { toast(`복원 실패: ${err.message}`); }
    });
  }
  const ACTIONS = {
    csvExport() {
      const lines = [CSV_COLS.join(','), ...S.txs.map((t) => CSV_COLS.map((c) => csvCell(t[c])).join(','))];
      download(`거래장부_${TODAY}.csv`, '﻿' + lines.join('\n'), 'text/csv');
    },
    backup() {
      const json = JSON.stringify(S, null, 2);
      download(`세금비서_백업_${TODAY}.json`, json, 'application/json');
      // 다운로드가 막힌 환경(웹 미리보기 등)을 위해 복사용 텍스트도 제공
      $('#backupBox').innerHTML = `<p class="small muted" style="margin-top:12px">파일이 내려받아지지 않으면 아래 내용을 복사해 .json 파일로 저장하세요.</p>
        <div class="row"><button class="btn plain sm" data-act="copyBackup">${ic('file')}복사</button></div>
        <textarea id="backupText" readonly style="width:100%;height:120px;margin-top:8px;font:12px monospace;background:var(--surface-2);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px">${esc(json)}</textarea>`;
    },
    copyBackup() {
      const ta = $('#backupText');
      navigator.clipboard?.writeText(ta.value).then(() => toast('복사했습니다'), () => { ta.select(); toast('선택된 내용을 복사하세요'); });
    },
    askReset() { S.confirmReset = true; render(); },
    cancelReset() { S.confirmReset = false; render(); },
    reset() { S = defaultState(); save(); render(); toast('모든 데이터를 지웠습니다'); },
    sample() {
      S.txs = S.txs.filter((t) => !t.sample).concat(sampleTxs(S.profile.year));
      S.sampleMode = true; save(); render(); toast('예시 데이터를 불러왔습니다');
    },
    clearSample() {
      S.txs = S.txs.filter((t) => !t.sample); S.sampleMode = false; S.tab = 'settings';
      save(); render(); toast('예시를 지웠습니다. 업종 정보부터 입력해 보세요');
    },
  };

  render();
})();
