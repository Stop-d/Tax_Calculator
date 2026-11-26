/* 화면 로직: 상태 저장(localStorage) + 탭별 렌더링 */
(function () {
  const E = window.TaxEngine;
  const R = E.RULES;
  const KEY = 'taxcalc.v1';
  const TODAY = E.fmtDate(new Date());

  // ── 상태 ────────────────────────────────────────────────
  function defaultState() {
    return {
      tab: 'dashboard',
      profile: {
        year: R.meta.taxYear,
        isNewBusiness: false,
        isProfessional: false,
        hasEmployees: false,
        paysFreelancers: false,
        localResidentTax: false,
        prevYearSupply: 0, // 직전연도 부가세 공급가액 합계
        prevIncomeTax: 0, // 직전연도 종합소득세 결정세액 (중간예납 예상용)
        prevVatHalf: 0, // 직전 과세기간 부가세 납부세액 (예정고지 예상용)
        businesses: R.defaultBusinesses.map((b) => ({ ...b, prevRevenue: 0, manualRevenue: '', manualExpense: '' })),
        ded: {
          basic: 1, elderly: 0, disabled: 0, womanHead: false, singleParent: false,
          nationalPension: 0, yellowUmbrella: 0, pensionSavings: 0, irp: 0, otherDeductions: 0,
          otherIncome: 0, smeReductionRate: 0, otherCredits: 0, doubleEntryBookkeepingCredit: false,
        },
        prepaid: { interim: 0, withheld: 0, withheldLocal: 0, other: 0 },
      },
      vat: {}, // periodKey → {preliminaryPaid}
      txs: [],
      ledgerFilter: { year: String(R.meta.taxYear), kind: 'all' },
      penalty: { type: 'noFiling', taxAmount: 1000000, dueDate: `${R.meta.taxYear + 1}-05-31`, filedDate: '', paidDate: '', fraud: false, doubleEntry: false, revenue: 0 },
      calYear: Number(TODAY.slice(0, 4)),
    };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.profile) return deepMerge(defaultState(), s);
    } catch (e) { /* 저장소 사용 불가 시 기본값 */ }
    return defaultState();
  }
  function deepMerge(base, over) {
    for (const k of Object.keys(over || {})) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') {
        base[k] = deepMerge(base[k], over[k]);
      } else base[k] = over[k];
    }
    return base;
  }
  let S = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
  }

  // ── 유틸 ────────────────────────────────────────────────
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? 0 : Number(v));
  const W = (v) => `${Math.round(n(v)).toLocaleString('ko-KR')}원`;
  const signed = (v) => (v < 0 ? `<span class="neg">환급 ${W(-v)}</span>` : `<span class="pos">${W(v)}</span>`);
  const pct = (r) => `${(Math.round(r * 1000) / 10).toLocaleString()}%`;
  const bizName = (id) => (S.profile.businesses.find((b) => b.id === id) || {}).name || id;
  const shortBiz = (id) => ({ portal: '포털·인터넷', sns: 'SNS마켓', consulting: '경영컨설팅' }[id] || bizName(id));
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  function setPath(obj, path, val) {
    const ks = path.split('.');
    const last = ks.pop();
    const tgt = ks.reduce((o, k) => o[k], obj);
    tgt[last] = val;
  }
  // data-bind 입력 필드
  function field(label, path, opt = {}) {
    const v = getPath(S, path);
    if (opt.type === 'checkbox') {
      return `<label class="check"><input type="checkbox" data-bind="${path}" ${v ? 'checked' : ''}/>${label}</label>`;
    }
    if (opt.options) {
      return `<label>${label}<select data-bind="${path}" ${opt.num ? 'data-num="1"' : ''}>${opt.options
        .map(([val, txt]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(txt)}</option>`)
        .join('')}</select></label>`;
    }
    const type = opt.type || 'number';
    return `<label>${label}${opt.hint ? ` <span class="small">(${opt.hint})</span>` : ''}<input type="${type}" data-bind="${path}" ${
      type === 'number' ? 'data-num="1" step="any" inputmode="numeric"' : ''} value="${esc(v ?? '')}" ${opt.placeholder ? `placeholder="${esc(opt.placeholder)}"` : ''}/></label>`;
  }

  // ── 공통 계산 ───────────────────────────────────────────
  function periodRange(key) {
    const [y, h] = key.split('-').map(Number);
    return { from: `${y}-${h === 1 ? '01-01' : '07-01'}`, to: `${y}-${h === 1 ? '06-30' : '12-31'}`, y, h };
  }

  function yearData(year) {
    const p = S.profile;
    const sum = E.summarize(S.txs, { year });
    // 업종별 수입·경비 (장부 데이터가 없으면 수동 입력값 사용)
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
    let estIncome = null;
    let estDetail = [];
    if (!missingRates.length) {
      estDetail = biz.filter((b) => b.revenue > 0).map((b) => ({ b, r: E.estimateIncome(b, { useSimpleRate: cls.simpleRateAllowed, isSimpleBook: cls.isSimpleBook }) }));
      estIncome = estDetail.reduce((s, x) => s + x.r.income, 0);
    }

    const d = p.ded;
    const base = {
      otherIncome: d.otherIncome, dependents: { basic: d.basic, elderly: d.elderly, disabled: d.disabled, womanHead: d.womanHead, singleParent: d.singleParent },
      nationalPension: d.nationalPension, yellowUmbrella: d.yellowUmbrella, otherDeductions: d.otherDeductions,
      pensionSavings: d.pensionSavings, irp: d.irp, smeReductionRate: n(d.smeReductionRate) / 100, otherCredits: d.otherCredits,
      prepaid: p.prepaid,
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
    let used = 0;
    if (h === 2) {
      const first = vatData(`${y}-1`);
      used = first.res.cardCredit;
    }
    const res = E.calcVat({
      sales: { taxable: sum.sales.taxable, zeroRated: sum.sales.zeroRated, cardAndCashReceipt: issuerCard, receiptIssuerShare: 1 },
      purchases: sum.purchases,
      prevYearSupply: S.profile.prevYearSupply,
      cardCreditUsedThisYear: used,
      preliminaryPaid: n((S.vat[key] || {}).preliminaryPaid),
      periodEnd: to,
    });
    return { from, to, y, h, sum, res, issuerCard };
  }

  function calendarOpts() {
    const p = S.profile;
    const yd = yearData(p.year);
    return {
      sincerityCheck: yd.cls.sincerityCheck,
      hasEmployees: p.hasEmployees,
      paysFreelancers: p.paysFreelancers,
      localResidentTax: p.localResidentTax || n(p.prevYearSupply) >= 80_000_000,
      vatPreliminaryExpected: n(p.prevVatHalf) / 2 >= R.vat.preliminaryNoticeMin || n(p.prevVatHalf) === 0,
      interimExpected: n(p.prevIncomeTax) / 2 >= 500_000 || n(p.prevIncomeTax) === 0,
    };
  }

  // ── 탭 정의 ─────────────────────────────────────────────
  const TABS = [
    ['dashboard', '대시보드'], ['ledger', '거래 장부'], ['vat', '부가가치세'], ['income', '종합소득세'],
    ['tips', '절세 체크'], ['calendar', '세무 캘린더'], ['penalty', '가산세 계산'], ['guide', '비용 가이드'], ['settings', '사업자 설정'],
  ];
  function renderTabs() {
    $('#tabs').innerHTML = TABS.map(([id, label]) =>
      `<button role="tab" data-tab="${id}" aria-selected="${S.tab === id}">${label}</button>`).join('');
  }

  function render() {
    renderTabs();
    $('#disclaimer').textContent = R.meta.disclaimer + ` (세법 기준: ${R.meta.taxYear}년 귀속, 점검일 ${R.meta.lastReviewed})`;
    const fn = VIEWS[S.tab] || VIEWS.dashboard;
    $('#view').innerHTML = fn();
  }

  // ── 대시보드 ────────────────────────────────────────────
  function upcomingEvents(limit = 6) {
    const opts = calendarOpts();
    const y = Number(TODAY.slice(0, 4));
    const all = [...E.buildCalendar(y, opts), ...E.buildCalendar(y + 1, opts)]
      .filter((e) => e.date >= TODAY && (e.required || e.conditional) && !e.monthly);
    return all.slice(0, limit);
  }
  function eventHtml(e) {
    const dd = E.daysBetween(TODAY, e.date);
    return `<div class="event ${e.date < TODAY ? 'past' : ''}">
      <div><div class="d">${e.date.slice(5).replace('-', '.')}</div><div class="dday">${e.date.slice(0, 4)} · ${dd === 0 ? 'D-DAY' : dd > 0 ? `D-${dd}` : '지남'}</div></div>
      <div><span class="tag">${esc(e.tax)}</span> ${e.conditional ? '<span class="tag warn">해당 시</span>' : ''} <strong>${esc(e.title)}</strong>
        <div class="small muted">${esc(e.period)}${e.shifted ? ` · 원래 ${e.originalDate} (휴일이라 연장)` : ''}</div>
        <div class="small">${esc(e.desc)}</div>
        <div class="small" style="color:var(--bad)">기한 넘기면: ${esc(e.penalty)}</div></div></div>`;
  }

  const VIEWS = {};
  VIEWS.dashboard = () => {
    const y = S.profile.year;
    const yd = yearData(y);
    const curKey = `${TODAY.slice(0, 4)}-${Number(TODAY.slice(5, 7)) <= 6 ? 1 : 2}`;
    const vd = vatData(curKey);
    const tips = E.savingTips({ income: yd.book, profile: S.profile.ded, classification: yd.cls, summary: yd.sum,
      compare: yd.est ? { book: yd.book.totalBurden, estimate: yd.est.totalBurden + yd.estPenalty } : null }).filter((t) => t.level !== 'info').slice(0, 4);
    return `
      <h2>${y}년 한눈에 보기</h2>
      <div class="kpis">
        <div class="kpi"><div class="label">매출(공급가액)</div><div class="value">${W(yd.totalRev)}</div></div>
        <div class="kpi"><div class="label">경비(인정 기준)</div><div class="value">${W(yd.totalExp - yd.entExcess)}</div></div>
        <div class="kpi"><div class="label">사업소득금액(장부)</div><div class="value">${W(yd.bookIncome)}</div></div>
        <div class="kpi"><div class="label">예상 종소세+지방세</div><div class="value">${W(yd.book.totalBurden)}</div><div class="small muted">기납부 차감 전</div></div>
        <div class="kpi"><div class="label">${curKey.replace('-', '년 ')}기 부가세 예상</div><div class="value">${signed(vd.res.payable)}</div></div>
        <div class="kpi"><div class="label">장부 의무</div><div class="value" style="font-size:16px">${yd.cls.obligation}</div>
          <div class="small muted">${yd.cls.simpleRateAllowed ? '추계 시 단순경비율' : '추계 시 기준경비율'}</div></div>
      </div>
      <div class="grid" style="margin-top:14px">
        <div class="card"><h3>다가오는 신고·납부</h3>${upcomingEvents().map(eventHtml).join('') || '<p class="muted">일정 없음</p>'}
          <p class="small"><a href="#" data-goto="calendar">전체 캘린더 보기 →</a></p></div>
        <div class="card"><h3>먼저 챙길 것</h3>
          ${tips.map((t) => `<div class="tip"><div class="t">${tagFor(t.level)} ${esc(t.title)}</div><div class="small">${esc(t.detail)}</div></div>`).join('') || '<p class="muted">특이사항 없음</p>'}
          ${yd.sum.warnings.length ? `<div class="note warn">장부 경고 ${yd.sum.warnings.length}건 — <a href="#" data-goto="ledger">거래 장부</a>에서 확인</div>` : ''}
          <p class="small"><a href="#" data-goto="tips">절세 체크 전체 보기 →</a></p></div>
      </div>
      ${S.txs.length === 0 ? `<div class="note">아직 거래가 없습니다. <a href="#" data-goto="settings">사업자 설정</a>에서 직전연도 수입과 경비율을 입력하고, <a href="#" data-goto="ledger">거래 장부</a>에 매출·비용을 기록하세요. 설정 탭에서 예시 데이터를 불러와 둘러볼 수도 있습니다.</div>` : ''}`;
  };
  const tagFor = (lv) => ({ high: '<span class="tag good">절세</span>', warn: '<span class="tag warn">주의</span>', mid: '<span class="tag">절세</span>', info: '<span class="tag">참고</span>' }[lv]);

  // ── 거래 장부 ───────────────────────────────────────────
  VIEWS.ledger = () => {
    const f = S.ledgerFilter;
    const years = [...new Set([String(S.profile.year), ...S.txs.map((t) => t.date.slice(0, 4))])].sort();
    const list = S.txs.filter((t) => (f.year === 'all' || t.date.startsWith(f.year)) && (f.kind === 'all' || t.kind === f.kind))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const bizOpts = S.profile.businesses.map((b) => `<option value="${b.id}">${esc(shortBiz(b.id))}</option>`).join('');
    const catOpts = R.expenseCategories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    const chOpts = R.salesChannels.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    const evOpts = R.evidenceTypes.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    const tot = list.reduce((a, t) => {
      if (t.kind === 'sale') a.sale += n(t.supply); else a.exp += n(t.supply);
      return a;
    }, { sale: 0, exp: 0 });
    return `
      <h2>거래 장부</h2>
      <div class="card">
        <h3>거래 추가</h3>
        <form id="txForm">
          <div class="form-grid">
            <label>구분<select name="kind" id="txKind"><option value="sale">매출</option><option value="expense">비용(매입)</option></select></label>
            <label>날짜<input type="date" name="date" value="${TODAY}" required /></label>
            <label>업종<select name="bizId">${bizOpts}</select></label>
            <label class="sale-only">매출 증빙<select name="channel">${chOpts}</select></label>
            <label class="exp-only" hidden>비용 항목<select name="category">${catOpts}</select></label>
            <label class="exp-only" hidden>증빙<select name="evidence">${evOpts}</select></label>
            <label>금액<input type="number" name="amount" min="0" step="1" required inputmode="numeric" /></label>
            <label>금액 입력 방식<select name="amountMode"><option value="gross">합계(부가세 포함)</option><option value="supply">공급가액(부가세 별도)</option><option value="novat">부가세 없음(면세·해외·급여 등)</option></select></label>
            <label>메모<input type="text" name="memo" placeholder="거래처·내용" /></label>
          </div>
          <div id="catHint" class="small muted"></div>
          <div class="row" style="margin-top:6px"><button class="btn" type="submit">추가</button></div>
        </form>
      </div>
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <div class="row">
            <select data-bind="ledgerFilter.year"><option value="all">전체 연도</option>${years.map((y) => `<option ${f.year === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
            <select data-bind="ledgerFilter.kind">${[['all', '전체'], ['sale', '매출'], ['expense', '비용']].map(([v, t]) => `<option value="${v}" ${f.kind === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <span class="small muted">${list.length}건 · 매출 ${W(tot.sale)} · 비용 ${W(tot.exp)} (공급가액)</span>
          </div>
          <div class="row">
            <button class="btn ghost sm" data-act="csvExport">CSV 내보내기</button>
            <label class="btn ghost sm" style="margin:0;color:var(--accent)">CSV 가져오기<input type="file" accept=".csv,text/csv" id="csvImport" hidden /></label>
          </div>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>날짜</th><th>구분</th><th>업종</th><th>항목/증빙</th><th class="num">공급가액</th><th class="num">부가세</th><th>점검</th><th></th></tr></thead>
          <tbody>${list.map((t) => {
            const c = t.kind === 'expense' ? E.classifyExpense(t) : null;
            const what = t.kind === 'sale'
              ? esc((R.salesChannels.find((x) => x.id === t.channel) || {}).name)
              : `${esc(c.cat.name)}<div class="small muted">${esc(c.ev.name)}</div>`;
            const check = c ? (c.warnings.length ? c.warnings.map((w) => `<div class="small" style="color:var(--warn)">${esc(w)}</div>`).join('')
              : `<span class="tag good">${c.vatDeductible ? '매입세액 공제' : '경비 인정'}</span>`) : '';
            return `<tr><td>${t.date}</td><td>${t.kind === 'sale' ? '<span class="tag">매출</span>' : '<span class="tag warn">비용</span>'}</td>
              <td>${esc(shortBiz(t.bizId))}</td><td>${what}${t.memo ? `<div class="small muted">${esc(t.memo)}</div>` : ''}</td>
              <td class="num">${n(t.supply).toLocaleString()}</td><td class="num">${n(t.vat).toLocaleString()}</td><td>${check}</td>
              <td><button class="btn danger sm" data-del="${t.id}">삭제</button></td></tr>`;
          }).join('') || '<tr><td colspan="8" class="muted">거래가 없습니다.</td></tr>'}</tbody></table></div>
        <details class="small" style="margin-top:8px"><summary>CSV 형식</summary>
          <p>첫 줄 헤더: <code>date,kind,bizId,channel,category,evidence,supply,vat,memo</code><br/>
          kind = sale|expense, bizId = ${S.profile.businesses.map((b) => b.id).join('|')}<br/>
          channel = ${R.salesChannels.map((c) => c.id).join('|')}<br/>
          category = ${R.expenseCategories.map((c) => c.id).join('|')}<br/>
          evidence = ${R.evidenceTypes.map((c) => c.id).join('|')}</p></details>
      </div>`;
  };

  // ── 부가가치세 ──────────────────────────────────────────
  VIEWS.vat = () => {
    const keys = [];
    for (let y = R.meta.taxYear - 1; y <= R.meta.taxYear + 1; y++) keys.push(`${y}-1`, `${y}-2`);
    if (!S.vatKey) S.vatKey = `${TODAY.slice(0, 4)}-${Number(TODAY.slice(5, 7)) <= 6 ? 1 : 2}`;
    const key = S.vatKey;
    const v = vatData(key);
    const r = v.res;
    if (!S.vat[key]) S.vat[key] = { preliminaryPaid: 0 };
    const dueDate = E.fmtDate(E.nextBusinessDay(v.h === 1 ? `${v.y}-07-25` : `${v.y + 1}-01-25`));
    return `
      <h2>부가가치세 (일반과세자)</h2>
      <div class="card">
        <div class="row">
          <label style="margin:0">과세기간<select data-bind="vatKey">${keys.map((k) => `<option value="${k}" ${k === key ? 'selected' : ''}>${k.replace('-', '년 ')}기 (${k.endsWith('1') ? '1~6월' : '7~12월'})</option>`).join('')}</select></label>
          <div class="small muted">확정신고 기한 <strong>${dueDate}</strong> · 거래 장부 ${v.sum.count}건 자동 집계</div>
        </div>
      </div>
      <div class="grid">
        <div class="card"><h3>계산 결과</h3>
          <table>
            <tr><td>과세 매출 공급가액</td><td class="num">${W(v.sum.sales.taxable)}</td></tr>
            <tr><td>영세율 매출</td><td class="num">${W(v.sum.sales.zeroRated)}</td></tr>
            <tr><td>① 매출세액 (10%)</td><td class="num">${W(r.outputVat)}</td></tr>
            <tr><td>② 공제 매입세액</td><td class="num">− ${W(r.inputVat)}</td></tr>
            <tr><td>③ 신용카드매출전표 등 발행세액공제 (${pct(r.cardCreditRate)})${r.cardCreditNeedsCheck ? ' <span class="tag warn">연장 여부 확인</span>' : ''}${!r.cardCreditEligible ? ' <span class="tag bad">직전 공급가액 10억 초과</span>' : ''}</td><td class="num">− ${W(r.cardCredit)}</td></tr>
            <tr><td>④ 전자신고세액공제</td><td class="num">− ${W(r.eFiling)}</td></tr>
            <tr><td>⑤ 예정고지(신고) 기납부</td><td class="num">− ${W(r.preliminaryPaid)}</td></tr>
            <tr class="total"><td>납부(환급)할 세액</td><td class="num">${signed(r.payable)}</td></tr>
          </table>
          <p class="small muted">불공제 매입세액 ${W(v.sum.purchases.nonDeductibleVat)}은 소득세 계산 시 비용에 포함됩니다.</p>
          ${r.nextPreliminary ? `<div class="note">다음 예정고지 예상: 약 <strong>${W(r.nextPreliminary)}</strong> (${v.h === 1 ? '10월' : '4월'} 25일 납부)</div>` : '<div class="note">다음 예정고지 예상: 50만원 미만이라 고지 없음 → 다음 확정신고 때 한 번에 납부</div>'}
        </div>
        <div class="card"><h3>입력·보정</h3>
          ${field(`${v.h === 1 ? '4월' : '10월'} 예정고지로 이미 낸 세액`, `vat.${key}.preliminaryPaid`)}
          ${field('직전연도 공급가액 합계 (카드발행세액공제 10억 판정)', 'profile.prevYearSupply')}
          <p class="small">발행세액공제 대상 카드·현금영수증 매출(영수증 발급 업종): <strong>${W(v.issuerCard)}</strong><br/>
          <span class="muted">대상 업종은 설정 탭의 '영수증 발급대상 업종' 체크로 지정합니다. 기본값은 SNS마켓(소매)만 대상.</span></p>
          <div class="note warn">신고 전 홈택스에서 꼭 대조하세요: 전자세금계산서 매출·매입 합계, 신용카드 매출자료(카드사·PG), 사업용 신용카드 매입내역, 현금영수증 매출·매입. 장부와 다르면 홈택스 자료가 기준입니다.</div>
          <details class="small"><summary>매입세액 공제가 안 되는 대표 사례</summary>
            <ul><li>일반 승용차(개별소비세 과세 차량) 구입·렌트·유류비·수리비</li><li>접대비(기업업무추진비) 관련 지출</li>
            <li>사업과 무관한 지출, 면세사업 관련 매입</li><li>세금계산서·카드·현금영수증 없이 간이영수증만 받은 경우</li>
            <li>해외 결제(메타·구글 광고, 해외 SaaS) — 국내 세금계산서가 없음</li><li>항공권·택시 등 여객운송, 도서·상품권 등 면세 품목</li></ul></details>
        </div>
      </div>`;
  };

  // ── 종합소득세 ──────────────────────────────────────────
  VIEWS.income = () => {
    const p = S.profile;
    const y = p.year;
    const yd = yearData(y);
    const b = yd.book;
    const row = (label, val, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num">${val}</td></tr>`;
    const resultTable = (r, title, extra = '') => `
      <table>
        ${row('사업소득금액', W(r.businessIncome))}
        ${row('+ 기타 종합소득금액', W(r.totalIncome - r.businessIncome))}
        ${row('− 인적공제', W(r.deductions.personal))}
        ${row('− 국민연금보험료', W(r.deductions.nationalPension))}
        ${row('− 노란우산공제', W(r.deductions.yellowUmbrella))}
        ${row('− 기타 소득공제', W(r.deductions.other))}
        ${row('과세표준', W(r.taxBase), 'total')}
        ${row(`산출세액 (한계세율 ${pct(r.marginalRate)})`, W(r.calculatedTax))}
        ${row('− 세액감면(중소기업 특별세액감면 등)', W(r.smeReduction))}
        ${row('− 세액공제 (표준·전자신고·연금·기장 등)', W(r.totalCredits))}
        ${row('결정세액(소득세)', W(r.determinedTax), 'total')}
        ${row('+ 지방소득세(10%)', W(r.localTax))}
        ${extra}
        ${row('− 기납부세액(중간예납·원천징수 등)', W(r.prepaidTotal))}
        ${row('소득세 납부(환급)할 세액', signed(r.payable), 'total')}
        ${row('지방소득세 납부(환급)할 세액', signed(r.localPayable))}
      </table>
      <p class="small muted">실효세율(소득 대비) ${pct(r.effectiveRate)}${r.installmentMax ? ` · 분납 가능 최대 ${W(r.installmentMax)} (2개월 내)` : ''}</p>`;
    const cmp = yd.est ? { book: b.totalBurden, est: yd.est.totalBurden + yd.estPenalty } : null;
    return `
      <h2>${y}년 귀속 종합소득세 <span class="small muted">(${y + 1}년 5월 신고)</span></h2>
      <div class="card">
        <div class="row">
          <label style="margin:0">귀속연도${'<select data-bind="profile.year" data-num="1">' + [y - 1, y, y + 1].map((x) => `<option ${x === y ? 'selected' : ''}>${x}</option>`).join('') + '</select>'}</label>
          <span class="tag ${yd.cls.isSimpleBook ? 'good' : 'warn'}">${yd.cls.obligation}</span>
          ${yd.cls.sincerityCheck ? '<span class="tag bad">성실신고확인대상</span>' : ''}
          <span class="small muted">${yd.cls.reasons.map(esc).join(' / ')}</span>
        </div>
      </div>
      <div class="card"><h3>업종별 수입·경비</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>업종</th><th class="num">수입(장부)</th><th class="num">경비(장부)</th><th>수동 입력(장부 대신)</th><th class="num">단순/기준경비율</th></tr></thead>
          <tbody>${yd.biz.map((x, i) => `<tr><td>${esc(x.name)}<div class="small muted">${R.industryGroups[x.group].label}</div></td>
            <td class="num">${W(x.ledgerRev)}</td><td class="num">${W(x.ledgerExp)}</td>
            <td><div class="row"><input style="width:130px" type="number" placeholder="수입" data-bind="profile.businesses.${i}.manualRevenue" data-num="1" data-allow-empty="1" value="${esc(x.manualRevenue)}"/>
            <input style="width:130px" type="number" placeholder="경비" data-bind="profile.businesses.${i}.manualExpense" data-num="1" data-allow-empty="1" value="${esc(x.manualExpense)}"/></div></td>
            <td class="num">${x.simpleRate ?? '-'}% / ${x.standardRate ?? '-'}%</td></tr>`).join('')}
          <tr class="total"><td>합계</td><td class="num">${W(yd.totalRev)}</td><td class="num">${W(yd.totalExp)}</td><td></td><td></td></tr></tbody></table></div>
        ${yd.entExcess ? `<div class="note warn">기업업무추진비 한도 초과 ${W(yd.entExcess)}는 경비에서 제외했습니다.</div>` : ''}
      </div>
      <div class="grid">
        <div class="card"><h3>공제·기납부 입력</h3>
          <div class="form-grid">
            ${field('기본공제 인원(본인 포함)', 'profile.ded.basic')}
            ${field('경로우대(70세↑) 인원', 'profile.ded.elderly')}
            ${field('장애인 인원', 'profile.ded.disabled')}
            ${field('국민연금 납부액(연)', 'profile.ded.nationalPension')}
            ${field('노란우산공제 납입액(연)', 'profile.ded.yellowUmbrella')}
            ${field('연금저축 납입액', 'profile.ded.pensionSavings')}
            ${field('IRP 납입액', 'profile.ded.irp')}
            ${field('기타 소득공제', 'profile.ded.otherDeductions')}
            ${field('기타 종합소득금액(근로 등)', 'profile.ded.otherIncome')}
            ${field('중소기업특별세액감면율(%)', 'profile.ded.smeReductionRate', { hint: '해당 시' })}
            ${field('기타 세액공제', 'profile.ded.otherCredits')}
            ${field('중간예납 납부액(11월)', 'profile.prepaid.interim')}
            ${field('원천징수된 소득세(3%분)', 'profile.prepaid.withheld', { hint: '3.3% 중 3%' })}
            ${field('원천징수된 지방세(0.3%분)', 'profile.prepaid.withheldLocal')}
          </div>
          ${field('부녀자 공제 해당', 'profile.ded.womanHead', { type: 'checkbox' })}
          ${field('한부모 공제 해당', 'profile.ded.singleParent', { type: 'checkbox' })}
          ${yd.cls.isSimpleBook ? field('복식부기로 장부 작성해 신고 (기장세액공제 20%, 최대 100만원)', 'profile.ded.doubleEntryBookkeepingCredit', { type: 'checkbox' }) : ''}
        </div>
        <div class="card"><h3>방법 비교</h3>
          ${cmp ? `<table>
              <tr><td>장부 신고 (실제 경비)</td><td class="num"><strong>${W(cmp.book)}</strong></td></tr>
              <tr><td>추계 신고 (${yd.cls.simpleRateAllowed ? '단순경비율' : '기준경비율'})${yd.estPenalty ? ` + ${yd.cls.isSimpleBook ? '무기장가산세' : '무신고 가산세 추정'} ${W(yd.estPenalty)}` : ''}</td><td class="num"><strong>${W(cmp.est)}</strong></td></tr>
            </table>
            <div class="note ${cmp.book <= cmp.est ? '' : 'warn'}">${cmp.book <= cmp.est ? `장부 신고가 ${W(cmp.est - cmp.book)} 유리합니다.` : `추계 신고가 ${W(cmp.book - cmp.est)} 적게 나옵니다. 단, 적자(결손금) 이월공제 불가·세무 리스크를 고려하세요.`}</div>
            ${!yd.cls.isSimpleBook ? '<div class="note bad">복식부기의무자는 추계 신고 시 무신고로 간주되어 무신고가산세(20% 또는 수입금액×0.07% 중 큰 금액)가 붙습니다. 사실상 장부 신고만 가능합니다.</div>' : ''}
            <details class="small"><summary>추계 소득 계산 내역</summary>${yd.estDetail.map((d) => `<div>${esc(shortBiz(d.b.id))}: ${d.r.method} → ${W(d.r.income)}${d.r.cap != null ? ` (기준 ${W(d.r.standardIncome)}, 상한 ${W(d.r.cap)})` : ''}</div>`).join('')}</details>`
            : `<div class="note">추계(경비율) 신고와 비교하려면 <a href="#" data-goto="settings">사업자 설정</a>에서 업종별 단순·기준경비율을 입력하세요. (${yd.missingRates.map((x) => esc(shortBiz(x.id))).join(', ')})</div>`}
        </div>
      </div>
      <div class="grid">
        <div class="card"><h3>장부 신고 기준 계산</h3>${resultTable(b)}</div>
        ${yd.est ? `<div class="card"><h3>추계 신고 기준 계산</h3>${resultTable(yd.est, '', yd.estPenalty ? row('+ 가산세(추정)', W(yd.estPenalty)) : '')}</div>` : ''}
      </div>`;
  };

  // ── 절세 체크 ───────────────────────────────────────────
  VIEWS.tips = () => {
    const yd = yearData(S.profile.year);
    const tips = E.savingTips({ income: yd.book, profile: S.profile.ded, classification: yd.cls, summary: yd.sum,
      compare: yd.est ? { book: yd.book.totalBurden, estimate: yd.est.totalBurden + yd.estPenalty } : null });
    const total = tips.reduce((s, t) => s + (t.saving || 0), 0);
    return `<h2>절세 체크 (${S.profile.year}년)</h2>
      ${total ? `<div class="card"><div class="muted">실행 시 추가로 줄일 수 있는 세금(추정)</div><div class="big">${W(total)}</div></div>` : ''}
      <div class="card">${tips.map((t) => `<div class="tip"><div class="t">${tagFor(t.level)} ${esc(t.title)}${t.saving ? ` <span class="small muted">· 약 ${W(t.saving)}</span>` : ''}</div><div class="small">${esc(t.detail)}</div></div>`).join('')}</div>
      <div class="card"><h3>연중 습관 체크리스트</h3><ul class="small">
        <li>사업용 계좌·카드를 개인용과 분리 (복식부기의무자는 사업용계좌 신고 의무)</li>
        <li>3만원 초과 지출은 세금계산서·사업용카드·지출증빙 현금영수증으로 (간이영수증 X)</li>
        <li>매출 세금계산서는 공급일 다음달 10일까지 발행·전송 (지연 1%, 미발급 2% 가산세)</li>
        <li>매월 홈택스에서 카드·현금영수증·세금계산서 내역을 장부와 대조</li>
        <li>프리랜서에게 지급하면 3.3% 떼고 다음달 10일 원천세 신고 + 다음달 말일 간이지급명세서</li>
        <li>12월: 노란우산·연금저축·IRP 추가 납입, 필요한 비품 구입 시기 검토, 재고 파악</li>
        <li>5월 신고 후 11월: 건강보험료가 종소세 소득 기준으로 재산정됩니다</li></ul></div>`;
  };

  // ── 세무 캘린더 ─────────────────────────────────────────
  VIEWS.calendar = () => {
    const opts = calendarOpts();
    const ev = E.buildCalendar(S.calYear, opts);
    const y0 = Number(TODAY.slice(0, 4));
    return `<h2>세무 캘린더</h2>
      <div class="card"><div class="row">
        <select data-bind="calYear" data-num="1">${[y0 - 1, y0, y0 + 1, y0 + 2].map((y) => `<option ${y === S.calYear ? 'selected' : ''}>${y}</option>`).join('')}</select>
        <span class="small muted">조건부 일정(<span class="tag warn">해당 시</span>)은 고지서를 받았거나 해당 사항이 있을 때만. 직원·프리랜서 지급 여부는 설정 탭에서.</span></div></div>
      <div class="card">${ev.map(eventHtml).join('')}</div>
      <div class="card small"><h3>나에게 해당 없는 신고</h3>
        <ul><li>사업장현황신고(2월 10일): 부가세 면세사업자만 해당. 일반과세자는 부가세 신고로 대체.</li>
        <li>부가세 예정신고(4·10월): 개인 일반과세자는 원칙적으로 '고지 납부'. 예정신고는 선택(실적 급감·조기환급 시).</li>
        <li>간이과세자 신고(연 1회 1월): 일반과세자는 해당 없음.</li></ul></div>`;
  };

  // ── 가산세 계산 ─────────────────────────────────────────
  VIEWS.penalty = () => {
    const P = S.penalty;
    const r = E.calcPenalty({ ...P, taxAmount: n(P.taxAmount), revenue: n(P.revenue) });
    return `<h2>가산세 계산기</h2>
      <div class="grid">
        <div class="card">
          ${field('상황', 'penalty.type', { options: [['noFiling', '기한 내 신고 안 함 → 기한후신고'], ['underFiling', '적게 신고함 → 수정신고'], ['latePayOnly', '신고는 했고 납부만 늦음']] })}
          ${field(P.type === 'latePayOnly' ? '미납세액' : P.type === 'noFiling' ? '납부했어야 할 세액' : '덜 신고한 세액', 'penalty.taxAmount')}
          ${field('법정 신고·납부기한', 'penalty.dueDate', { type: 'date' })}
          ${P.type !== 'latePayOnly' ? field('실제(예정) 신고일', 'penalty.filedDate', { type: 'date' }) : ''}
          ${field('실제(예정) 납부일', 'penalty.paidDate', { type: 'date' })}
          ${P.type !== 'latePayOnly' ? field('부정행위(이중장부·허위증빙 등)', 'penalty.fraud', { type: 'checkbox' }) : ''}
          ${P.type === 'noFiling' ? field('종합소득세 복식부기의무자', 'penalty.doubleEntry', { type: 'checkbox' }) : ''}
          ${P.type === 'noFiling' && P.doubleEntry ? field('수입금액(매출)', 'penalty.revenue') : ''}
        </div>
        <div class="card"><h3>결과</h3>
          <table>
            ${P.type !== 'latePayOnly' ? `<tr><td>신고불성실가산세<div class="small muted">${esc(r.filingBasis)}</div></td><td class="num">${W(r.filingPenalty)}</td></tr>
            <tr><td>자진신고 감면 (${pct(r.reductionRate)})</td><td class="num">− ${W(r.filingPenalty - r.filingAfterReduction)}</td></tr>` : ''}
            <tr><td>납부지연가산세<div class="small muted">${W(P.taxAmount)} × 0.022% × ${r.lateDays}일</div></td><td class="num">${W(r.latePayment)}</td></tr>
            <tr class="total"><td>가산세 합계</td><td class="num">${W(r.total)}</td></tr>
            <tr><td>본세 포함 총 납부</td><td class="num">${W(n(P.taxAmount) + r.total)}</td></tr>
          </table>
          <div class="note warn small">${esc(r.note)}</div>
        </div>
      </div>
      <div class="card small"><h3>가산세 한눈에</h3><div class="table-wrap"><table>
        <thead><tr><th>종류</th><th>요율</th><th>감면</th></tr></thead><tbody>
        <tr><td>무신고</td><td>납부세액 20% (부정 40%) / 복식부기의무자는 수입금액 0.07%와 비교해 큰 금액</td><td>기한후신고 1개월 내 50%, 3개월 30%, 6개월 20%</td></tr>
        <tr><td>과소신고</td><td>10% (부정 40%)</td><td>수정신고 1개월 90%, 3개월 75%, 6개월 50%, 1년 30%, 1년6개월 20%, 2년 10%</td></tr>
        <tr><td>납부지연</td><td>1일 0.022% (연 약 8%) + 고지 후 미납 3%</td><td>감면 없음 → 최대한 빨리 납부</td></tr>
        <tr><td>무기장(소득세)</td><td>산출세액 20% (직전 수입 4,800만 미만·신규는 제외)</td><td>무신고가산세와 중 큰 것</td></tr>
        <tr><td>세금계산서</td><td>미발급 2%, 지연발급 1%, 전자 미전송 0.5%, 지연전송 0.3%</td><td></td></tr>
        <tr><td>증빙불비</td><td>3만원 초과 적격증빙 미수취 금액의 2%</td><td>소규모사업자·추계자 제외</td></tr>
        <tr><td>원천징수 납부지연</td><td>3% + 1일 0.022% (최대 10%)</td><td></td></tr>
        </tbody></table></div></div>`;
  };

  // ── 비용 가이드 ─────────────────────────────────────────
  VIEWS.guide = () => {
    const mark = { yes: '<span class="tag good">O</span>', partial: '<span class="tag warn">조건부</span>', no: '<span class="tag bad">X</span>', depends: '<span class="tag warn">경우에 따라</span>' };
    return `<h2>비용 가이드: 무엇을 경비로 넣을 수 있나</h2>
      <div class="card"><div class="table-wrap"><table>
        <thead><tr><th>항목</th><th>소득세 경비</th><th>부가세 매입세액 공제</th><th>주의</th></tr></thead>
        <tbody>${R.expenseCategories.map((c) => `<tr><td>${esc(c.name)}</td><td>${mark[c.expense]}</td><td>${mark[c.vat]}</td><td class="small">${esc(c.note)}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card small"><h3>증빙 원칙</h3><ul>
        <li>적격증빙: 세금계산서, 계산서, 신용·체크카드 매출전표, 현금영수증(지출증빙). 이것만 부가세 매입세액 공제 가능.</li>
        <li>거래 1건 3만원(부가세 포함) 초과 시 적격증빙이 없으면 경비는 인정돼도 2% 가산세.</li>
        <li>경조사비는 1건 20만원까지 청첩장 등으로 인정.</li>
        <li>장부·증빙은 신고기한부터 5년간 보관.</li></ul></div>`;
  };

  // ── 사업자 설정 ─────────────────────────────────────────
  VIEWS.settings = () => {
    const p = S.profile;
    return `<h2>사업자 설정</h2>
      <div class="card"><h3>업종별 정보</h3>
        <p class="small muted">경비율은 매년 3월경 국세청 고시로 바뀝니다. 홈택스 › 조회/발급 › 기타조회 › 기준·단순경비율(업종코드) 조회에서 업종코드로 찾아 입력하세요. (업종코드는 사업자등록증명 또는 홈택스 사업자등록 정보에서 확인)</p>
        <div class="table-wrap"><table><thead><tr><th>업종</th><th>업종코드</th><th>업종군</th><th>직전연도 수입</th><th>단순경비율(%)</th><th>기준경비율(%)</th><th>영수증 발급업종</th></tr></thead>
        <tbody>${p.businesses.map((b, i) => `<tr><td>${esc(b.name)}</td>
          <td><input style="width:90px" type="text" data-bind="profile.businesses.${i}.industryCode" value="${esc(b.industryCode)}"/></td>
          <td><select data-bind="profile.businesses.${i}.group">${Object.keys(R.industryGroups).map((g) => `<option value="${g}" ${b.group === g ? 'selected' : ''}>${esc(R.industryGroups[g].label)}</option>`).join('')}</select></td>
          <td><input style="width:130px" type="number" data-num="1" data-bind="profile.businesses.${i}.prevRevenue" value="${esc(b.prevRevenue)}"/></td>
          <td><input style="width:80px" type="number" step="0.1" data-num="1" data-allow-empty="1" data-bind="profile.businesses.${i}.simpleRate" value="${esc(b.simpleRate ?? '')}"/></td>
          <td><input style="width:80px" type="number" step="0.1" data-num="1" data-allow-empty="1" data-bind="profile.businesses.${i}.standardRate" value="${esc(b.standardRate ?? '')}"/></td>
          <td><input type="checkbox" data-bind="profile.businesses.${i}.receiptIssuer" ${b.receiptIssuer ? 'checked' : ''}/></td></tr>`).join('')}</tbody></table></div>
        <p class="small muted">업종코드 기본값(525104 SNS마켓, 741400 경영컨설팅)은 예시이므로 실제 등록 코드와 대조하세요. 포털 업종코드는 직접 입력하세요.</p>
      </div>
      <div class="grid">
        <div class="card"><h3>사업자 상태</h3>
          ${field('올해 신규 개업', 'profile.isNewBusiness', { type: 'checkbox' })}
          ${field('경영지도사 등 전문자격사로 컨설팅 (복식부기의무)', 'profile.isProfessional', { type: 'checkbox' })}
          ${field('직원 있음 (원천세·4대보험)', 'profile.hasEmployees', { type: 'checkbox' })}
          ${field('프리랜서에게 3.3% 떼고 지급', 'profile.paysFreelancers', { type: 'checkbox' })}
          ${field('주민세 사업소분 대상 (직전 공급가액 8천만↑)', 'profile.localResidentTax', { type: 'checkbox' })}
        </div>
        <div class="card"><h3>직전 신고 정보 (고지 예상용)</h3>
          ${field('직전연도 부가세 공급가액 합계', 'profile.prevYearSupply')}
          ${field('직전 과세기간 부가세 납부세액', 'profile.prevVatHalf', { hint: '예정고지 = 1/2' })}
          ${field('직전연도 종합소득세 결정세액', 'profile.prevIncomeTax', { hint: '중간예납 = 1/2' })}
        </div>
      </div>
      <div class="card"><h3>데이터</h3><div class="row">
        <button class="btn ghost" data-act="backup">백업 파일 내려받기(JSON)</button>
        <label class="btn ghost" style="margin:0;color:var(--accent)">백업 불러오기<input type="file" accept="application/json,.json" id="restore" hidden/></label>
        <button class="btn ghost" data-act="sample">예시 데이터 불러오기</button>
        <button class="btn danger" data-act="reset">전체 초기화</button></div></div>`;
  };

  // ── 이벤트 ──────────────────────────────────────────────
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-goto],[data-del],[data-act]');
    if (!t) return;
    if (t.dataset.tab || t.dataset.goto) {
      e.preventDefault();
      S.tab = t.dataset.tab || t.dataset.goto;
      save(); render(); window.scrollTo(0, 0);
    } else if (t.dataset.del) {
      S.txs = S.txs.filter((x) => x.id !== t.dataset.del);
      save(); render();
    } else if (t.dataset.act) ACTIONS[t.dataset.act]?.();
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'csvImport') return importCsv(el.files[0]);
    if (el.id === 'restore') return restore(el.files[0]);
    if (el.id === 'txKind' || el.name === 'category') return updateTxForm();
    if (!el.dataset.bind) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.dataset.num) v = el.value === '' ? (el.dataset.allowEmpty ? '' : 0) : Number(el.value);
    else v = el.value;
    const path = el.dataset.bind;
    if (path.startsWith('vat.')) {
      const key = path.split('.')[1];
      S.vat[key] = S.vat[key] || {};
    }
    setPath(S, path, v);
    save(); render();
  });

  function updateTxForm() {
    const f = $('#txForm');
    if (!f) return;
    const isSale = f.kind.value === 'sale';
    f.querySelectorAll('.sale-only').forEach((x) => (x.hidden = !isSale));
    f.querySelectorAll('.exp-only').forEach((x) => (x.hidden = isSale));
    const c = R.expenseCategories.find((x) => x.id === f.category.value);
    $('#catHint').textContent = !isSale && c ? `${c.note || ''}` : '';
    if (!isSale && c && c.vat === 'no') f.amountMode.value = f.amountMode.value === 'supply' ? 'gross' : f.amountMode.value;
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
      channel: kind === 'sale' ? f.channel.value : undefined,
      category: kind === 'expense' ? f.category.value : undefined,
      evidence: kind === 'expense' ? f.evidence.value : undefined,
      supply, vat, memo: f.memo.value.trim(),
    });
    S.ledgerFilter.year = f.date.value.slice(0, 4);
    save(); render();
    const nf = $('#txForm');
    nf.kind.value = kind; nf.bizId.value = f.bizId.value; updateTxForm();
  });

  // ── 파일 입출력 ─────────────────────────────────────────
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const CSV_COLS = ['date', 'kind', 'bizId', 'channel', 'category', 'evidence', 'supply', 'vat', 'memo'];
  function csvCell(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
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
      const head = rows.shift().map((h) => h.trim());
      let added = 0;
      for (const r of rows) {
        const o = Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()]));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date) || !['sale', 'expense'].includes(o.kind)) continue;
        S.txs.push({ id: Math.random().toString(36).slice(2, 10), date: o.date, kind: o.kind, bizId: o.bizId || 'sns',
          channel: o.kind === 'sale' ? o.channel || 'other' : undefined, category: o.kind === 'expense' ? o.category || 'other' : undefined,
          evidence: o.kind === 'expense' ? o.evidence || 'none' : undefined, supply: n(o.supply), vat: n(o.vat), memo: o.memo || '' });
        added++;
      }
      save(); render(); alert(`${added}건 가져왔습니다.`);
    });
  }
  function restore(file) {
    if (!file) return;
    file.text().then((text) => {
      try {
        const data = JSON.parse(text);
        if (!data.profile) throw new Error('형식 오류');
        S = deepMerge(defaultState(), data); save(); render(); alert('복원했습니다.');
      } catch (err) { alert('백업 파일을 읽을 수 없습니다: ' + err.message); }
    });
  }

  const ACTIONS = {
    csvExport() {
      const lines = [CSV_COLS.join(','), ...S.txs.map((t) => CSV_COLS.map((c) => csvCell(t[c])).join(','))];
      download(`거래장부_${TODAY}.csv`, '﻿' + lines.join('\n'), 'text/csv');
    },
    backup() { download(`세금비서_백업_${TODAY}.json`, JSON.stringify(S, null, 2), 'application/json'); },
    reset() {
      if (confirm('모든 거래와 설정을 지웁니다. 먼저 백업하셨나요?')) { S = defaultState(); save(); render(); }
    },
    sample() {
      if (S.txs.length && !confirm('기존 거래에 예시 데이터를 추가합니다. 계속할까요?')) return;
      const y = S.profile.year;
      const id = () => Math.random().toString(36).slice(2, 10);
      const T = (date, kind, bizId, x, supply, vat, memo) => ({ id: id(), date: `${y}-${date}`, kind, bizId, ...x, supply, vat, memo });
      S.txs.push(
        T('01-15', 'sale', 'sns', { channel: 'platform' }, 8_000_000, 800_000, '스마트스토어 1월 정산'),
        T('02-10', 'sale', 'sns', { channel: 'card' }, 3_000_000, 300_000, '인스타 공구 카드결제'),
        T('03-20', 'sale', 'consulting', { channel: 'taxInvoice' }, 5_000_000, 500_000, 'A사 경영자문'),
        T('04-05', 'sale', 'portal', { channel: 'taxInvoice' }, 2_000_000, 200_000, '플랫폼 중개수수료'),
        T('08-12', 'sale', 'sns', { channel: 'platform' }, 9_000_000, 900_000, '쿠팡 정산'),
        T('09-30', 'sale', 'consulting', { channel: 'taxInvoice' }, 6_000_000, 600_000, 'B사 컨설팅'),
        T('01-20', 'expense', 'sns', { category: 'goods', evidence: 'taxInvoice' }, 6_000_000, 600_000, '상품 사입'),
        T('02-01', 'expense', 'sns', { category: 'adForeign', evidence: 'foreign' }, 1_200_000, 0, '메타 광고'),
        T('02-15', 'expense', 'sns', { category: 'platformFee', evidence: 'taxInvoice' }, 600_000, 60_000, '스마트스토어 수수료'),
        T('03-03', 'expense', 'consulting', { category: 'saasDomestic', evidence: 'card' }, 100_000, 10_000, '협업툴'),
        T('05-11', 'expense', 'consulting', { category: 'entertainment', evidence: 'card' }, 300_000, 30_000, '거래처 식사'),
        T('06-01', 'expense', 'consulting', { category: 'carPassenger', evidence: 'card' }, 200_000, 20_000, '주유'),
        T('07-07', 'expense', 'sns', { category: 'shipping', evidence: 'card' }, 900_000, 90_000, '택배비'),
        T('08-01', 'expense', 'consulting', { category: 'other', evidence: 'simpleReceipt' }, 80_000, 0, '사무용품(간이영수증)'),
        T('09-01', 'expense', 'sns', { category: 'healthInsurance', evidence: 'transfer' }, 1_500_000, 0, '지역 건강보험료(1~9월)'),
      );
      save(); render();
    },
  };

  render();
})();
