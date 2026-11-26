/*
 * 세금 계산 엔진 (순수 함수만, 화면 코드 없음)
 * 브라우저에서는 window.TaxEngine, Node에서는 require('./engine.js')
 */
(function (root) {
  const R = typeof module !== 'undefined' && module.exports ? require('./rules.js') : root.TaxRules;

  // ── 공통 유틸 ───────────────────────────────────────────
  const floor10 = (n) => Math.floor(n / 10) * 10; // 국세는 10원 미만 절사
  const won = (n) => Math.max(0, Math.round(n || 0));
  const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? 0 : Number(v));

  function parseDate(s) {
    if (s instanceof Date) return new Date(s.getFullYear(), s.getMonth(), s.getDate());
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function fmtDate(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function lastDayOfMonth(y, m /* 1-12 */) {
    return new Date(y, m, 0).getDate();
  }
  function addMonths(date, months) {
    const d = parseDate(date);
    const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
    const day = Math.min(d.getDate(), lastDayOfMonth(target.getFullYear(), target.getMonth() + 1));
    return new Date(target.getFullYear(), target.getMonth(), day);
  }
  function daysBetween(a, b) {
    return Math.round((parseDate(b) - parseDate(a)) / 86_400_000);
  }
  // 기한이 토·일·공휴일이면 다음 영업일 (국세기본법 제5조)
  function nextBusinessDay(date, holidays = R.holidays) {
    let d = parseDate(date);
    const hs = new Set(holidays);
    while (d.getDay() === 0 || d.getDay() === 6 || hs.has(fmtDate(d))) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
    return d;
  }

  // ── 종합소득세 세율 ─────────────────────────────────────
  function progressiveTax(base) {
    base = won(base);
    const b = R.incomeTaxBrackets.find((x) => base <= x.upTo);
    return floor10(Math.max(0, base * b.rate - b.quickDeduction));
  }
  function marginalRate(base) {
    return R.incomeTaxBrackets.find((x) => won(base) <= x.upTo).rate;
  }

  // ── 장부 의무 판정 (여러 업종 겸영 시 주업종 환산) ────────
  // 시행령 제208조 제7항: 주업종 수입 + 주업종 외 수입 × (주업종 기준금액 / 해당업종 기준금액)
  function convertedRevenue(items, key) {
    const list = items.filter((i) => num(i.revenue) > 0);
    if (!list.length) return { main: null, amount: 0, threshold: 0 };
    const main = list.reduce((a, b) => (num(b.revenue) > num(a.revenue) ? b : a));
    const mainTh = R.industryGroups[main.group][key];
    const amount = list.reduce((sum, i) => {
      const th = R.industryGroups[i.group][key];
      return sum + (i === main ? num(i.revenue) : num(i.revenue) * (mainTh / th));
    }, 0);
    return { main, amount: Math.round(amount), threshold: mainTh };
  }

  /**
   * @param {object} p
   *  businesses: [{id, group, prevRevenue, revenue}]  (prevRevenue=직전연도, revenue=해당연도)
   *  isNewBusiness: 해당연도 신규 개업
   *  isProfessional: 경영지도사 등 전문자격사 업종(간편장부대상 제외)
   */
  function classifyBookkeeping(p) {
    const biz = p.businesses || [];
    const prev = convertedRevenue(biz.map((b) => ({ ...b, revenue: b.prevRevenue })), 'simpleBookkeeping');
    const prevSimpleRate = convertedRevenue(biz.map((b) => ({ ...b, revenue: b.prevRevenue })), 'simpleExpenseRate');
    const cur = convertedRevenue(biz, 'sincerityCheck');
    const curBook = convertedRevenue(biz, 'simpleBookkeeping');
    const prevTotal = biz.reduce((s, b) => s + num(b.prevRevenue), 0);

    // 직전연도 수입이 없으면(0원) 기준금액 미만으로 봄
    const prevUnder = (x) => !x.main || x.amount < x.threshold;
    const simpleBook = !p.isProfessional && (p.isNewBusiness || prevUnder(prev));
    let simpleRateAllowed;
    if (p.isProfessional) simpleRateAllowed = false;
    else if (p.isNewBusiness) simpleRateAllowed = curBook.amount < curBook.threshold; // 신규: 해당연도가 복식부기 기준 미만
    else simpleRateAllowed = prevUnder(prevSimpleRate);

    const reasons = [];
    if (prev.main) {
      reasons.push(
        `직전연도 주업종 환산 수입금액 ${prev.amount.toLocaleString()}원 vs 간편장부 기준 ${prev.threshold.toLocaleString()}원 (주업종: ${prev.main.name || prev.main.id})`
      );
    }
    if (p.isNewBusiness) reasons.push('해당연도 신규사업자는 원칙적으로 간편장부대상자');
    if (p.isProfessional) reasons.push('전문자격사 업종은 수입과 관계없이 복식부기의무자');

    return {
      obligation: simpleBook ? '간편장부대상자' : '복식부기의무자',
      isSimpleBook: simpleBook,
      simpleRateAllowed,
      sincerityCheck: cur.main ? cur.amount >= cur.threshold : false,
      sincerityInfo: cur,
      smallBusiness: p.isNewBusiness || prevTotal < R.smallBusinessThreshold, // 무기장가산세 면제
      prevConverted: prev,
      reasons,
      // 내년 의무 미리보기: 올해 수입으로 판정
      nextYearSimpleBook: curBook.main ? curBook.amount < curBook.threshold : true,
      nextYearInfo: curBook,
    };
  }

  // ── 추계 소득금액 (경비율) ─────────────────────────────
  // 단순경비율: 수입 × (1 − 단순경비율)
  // 기준경비율: 수입 − 주요경비(매입·임차료·인건비) − 수입 × 기준경비율 (복식부기의무자는 기준경비율 × 1/2)
  //           단, 단순경비율 소득금액 × 배율(2.8 / 3.4)을 넘지 않음
  function estimateIncome(b, { useSimpleRate, isSimpleBook }) {
    const rev = num(b.revenue);
    const sr = num(b.simpleRate) / 100;
    const st = num(b.standardRate) / 100;
    const simpleIncome = Math.max(0, rev * (1 - sr));
    if (useSimpleRate) return { method: '단순경비율', income: Math.round(simpleIncome) };
    const stRate = isSimpleBook ? st : st / 2;
    const standardIncome = Math.max(0, rev - num(b.majorExpenses) - rev * stRate);
    const cap = simpleIncome * (isSimpleBook ? R.estimateMultiplier.simpleBook : R.estimateMultiplier.doubleEntry);
    return {
      method: '기준경비율',
      income: Math.round(Math.min(standardIncome, cap)),
      standardIncome: Math.round(standardIncome),
      cap: Math.round(cap),
    };
  }

  function yellowUmbrellaDeduction(paid, businessIncome) {
    const tier = R.yellowUmbrellaLimits.find((t) => businessIncome <= t.businessIncomeUpTo);
    return Math.min(num(paid), tier.limit, Math.max(0, businessIncome));
  }

  function entertainmentLimit(revenue, months = 12) {
    const base = (R.entertainment.baseSme * months) / 12;
    const byRevenue = Math.min(num(revenue), 10_000_000_000) * R.entertainment.revenueRateUpTo10b;
    return Math.round(base + byRevenue);
  }

  /**
   * 종합소득세 계산
   * @param {object} p
   *  businessIncome: 사업소득금액 합계(이미 계산된 값)
   *  otherIncome: 기타 종합소득금액(근로·연금·기타 등 소득금액)
   *  dependents: {basic, elderly, disabled, womanHead(bool), singleParent(bool)}  basic에 본인 포함
   *  nationalPension, yellowUmbrella, otherDeductions
   *  pensionSavings, irp
   *  doubleEntryBookkeepingCredit(bool): 간편장부대상자가 복식부기로 신고
   *  smeReductionRate: 중소기업특별세액감면율(0~1), smeReductionShare: 감면대상 사업소득 비율(0~1)
   *  otherCredits, eFiling(bool)
   *  prepaid: {interim(중간예납), withheld(3.3% 원천징수 중 소득세 3%분), other}
   */
  function calcIncomeTax(p) {
    const businessIncome = Math.max(0, num(p.businessIncome));
    const totalIncome = businessIncome + Math.max(0, num(p.otherIncome));
    const dep = p.dependents || {};
    const pd = R.personalDeductions;
    const basicCount = Math.max(1, num(dep.basic || 1));
    const personal =
      basicCount * pd.basicPerPerson +
      num(dep.elderly) * pd.elderly +
      num(dep.disabled) * pd.disabled +
      (dep.singleParent ? pd.singleParent : dep.womanHead && totalIncome <= 30_000_000 ? pd.womanHead : 0);

    const yu = yellowUmbrellaDeduction(p.yellowUmbrella, businessIncome);
    const deductions = {
      personal,
      nationalPension: num(p.nationalPension),
      yellowUmbrella: yu,
      other: num(p.otherDeductions),
    };
    const totalDeduction = Math.min(totalIncome, Object.values(deductions).reduce((a, b) => a + b, 0));
    const taxBase = Math.max(0, totalIncome - totalDeduction);
    const calculatedTax = progressiveTax(taxBase);

    // 세액감면 (중소기업특별세액감면: 감면대상 소득 비율만큼, 한도 1억)
    const bizShare = totalIncome > 0 ? businessIncome / totalIncome : 0;
    const smeReduction = Math.min(
      100_000_000,
      Math.round(calculatedTax * bizShare * num(p.smeReductionShare ?? 1) * num(p.smeReductionRate))
    );

    // 세액공제
    const pa = R.pensionAccount;
    const pensionBase = Math.min(pa.totalLimit, Math.min(num(p.pensionSavings), pa.pensionSavingsLimit) + num(p.irp));
    const pensionRate = totalIncome <= pa.lowIncomeThreshold ? pa.lowIncomeRate : pa.highIncomeRate;
    const tc = R.taxCredits;
    const credits = {
      bookkeeping: p.doubleEntryBookkeepingCredit
        ? Math.min(tc.bookkeepingLimit, Math.round(calculatedTax * bizShare * tc.bookkeepingRate))
        : 0,
      pensionAccount: Math.round(pensionBase * pensionRate),
      standard: tc.standard,
      eFiling: p.eFiling === false ? 0 : tc.eFilingIncomeTax,
      other: num(p.otherCredits),
    };
    const totalCredits = Object.values(credits).reduce((a, b) => a + b, 0);
    const determinedTax = floor10(Math.max(0, calculatedTax - smeReduction - totalCredits));

    const pre = p.prepaid || {};
    const prepaidTotal = num(pre.interim) + num(pre.withheld) + num(pre.other);
    const payable = determinedTax - prepaidTotal; // 음수면 환급
    const localTax = floor10(determinedTax * R.localIncomeTaxRate);
    const localPrepaid = num(pre.withheldLocal) + num(pre.interimLocal);

    // 분납 가능액
    let installmentMax = 0;
    if (payable > R.installment.threshold) {
      installmentMax = payable <= R.installment.halfAbove ? payable - R.installment.threshold : Math.floor(payable / 2);
    }

    return {
      totalIncome,
      businessIncome,
      deductions,
      totalDeduction,
      taxBase,
      marginalRate: marginalRate(taxBase),
      calculatedTax,
      smeReduction,
      credits,
      totalCredits,
      determinedTax,
      prepaidTotal,
      payable,
      localTax,
      localPayable: localTax - localPrepaid,
      totalBurden: determinedTax + localTax,
      installmentMax,
      effectiveRate: totalIncome > 0 ? (determinedTax + localTax) / totalIncome : 0,
    };
  }

  // 한계세율 기준 추가 공제 1원당 절감액 (지방세 포함)
  function savingPerWon(taxBase) {
    return marginalRate(taxBase) * (1 + R.localIncomeTaxRate);
  }

  // ── 부가가치세 ───────────────────────────────────────────
  function cardCreditRule(periodEnd) {
    return R.vat.cardSalesCredit.find((r) => periodEnd <= r.until);
  }

  /**
   * 부가세 확정신고 1건(6개월) 계산
   *  sales: {taxable: 과세 공급가액, zeroRated: 영세율 공급가액, cardAndCashReceipt: 카드·현금영수증 발행액(VAT 포함), receiptIssuerShare: 그 중 공제대상 업종 비율}
   *  purchases: {deductibleVat: 공제 가능한 매입세액, nonDeductibleVat: 불공제 매입세액(참고)}
   *  prevYearSupply: 직전연도 공급가액 합계 (카드발행공제 10억 판정)
   *  cardCreditUsedThisYear: 같은 해 앞 과세기간에 이미 받은 카드발행공제
   *  preliminaryPaid: 예정고지·예정신고로 이미 낸 세액
   *  periodEnd: 'YYYY-MM-DD'
   */
  function calcVat(p) {
    const s = p.sales || {};
    const outputVat = Math.round(num(s.taxable) * R.vat.rate);
    const inputVat = num(p.purchases?.deductibleVat);
    const netBeforeCredits = outputVat - inputVat;

    const rule = cardCreditRule(p.periodEnd || '2026-12-31');
    let cardCredit = 0;
    const eligible = num(p.prevYearSupply) <= R.vat.cardSalesCreditMaxPrevSales;
    if (eligible && netBeforeCredits > 0) {
      const base = num(s.cardAndCashReceipt) * num(s.receiptIssuerShare ?? 1);
      const remainingLimit = Math.max(0, rule.annualLimit - num(p.cardCreditUsedThisYear));
      cardCredit = Math.min(Math.round(base * rule.rate), remainingLimit, netBeforeCredits);
    }
    const eFiling = p.eFiling === false ? 0 : Math.min(R.taxCredits.eFilingVat, Math.max(0, netBeforeCredits - cardCredit));
    const determined = netBeforeCredits - cardCredit - eFiling;
    const payable = floor10(determined - num(p.preliminaryPaid));

    // 다음 과세기간 예정고지 예상 (이번 확정 납부세액의 1/2, 50만원 미만이면 고지 생략)
    const periodTax = Math.max(0, determined);
    const half = floor10(periodTax / 2);
    const nextPreliminary = half >= R.vat.preliminaryNoticeMin ? half : 0;

    return {
      outputVat,
      inputVat,
      netBeforeCredits,
      cardCredit,
      cardCreditRate: rule.rate,
      cardCreditNeedsCheck: !!rule.needsCheck,
      cardCreditEligible: eligible,
      eFiling,
      determined,
      preliminaryPaid: num(p.preliminaryPaid),
      payable, // 음수면 환급
      nextPreliminary,
    };
  }

  // ── 장부(거래내역) 집계 ──────────────────────────────────
  const catById = Object.fromEntries(R.expenseCategories.map((c) => [c.id, c]));
  const evById = Object.fromEntries(R.evidenceTypes.map((e) => [e.id, e]));

  // 비용 1건의 부가세 공제 여부·경비 금액·경고
  function classifyExpense(t) {
    const cat = catById[t.category] || catById.other;
    const ev = evById[t.evidence] || evById.none;
    const supply = num(t.supply);
    const vat = num(t.vat);
    const gross = supply + vat;
    const warnings = [];
    let vatDeductible = false;
    if (vat > 0) {
      if (cat.vat === 'no') warnings.push(`${cat.name}: 매입세액 불공제 항목`);
      else if (!ev.vatDeductible) warnings.push(`${ev.name}: 매입세액 공제 불가 증빙`);
      else vatDeductible = true;
    }
    if (gross > R.penalty.evidenceThreshold && !ev.qualified && cat.expense !== 'no' &&
        !['salary', 'healthInsurance', 'interest', 'insurance', 'taxesDues', 'outsourcing'].includes(cat.id)) {
      warnings.push(`3만원 초과 거래인데 적격증빙 없음 → 증빙불비가산세 2% 위험 (${Math.round(gross * R.penalty.noEvidence).toLocaleString()}원)`);
    }
    // 불공제 부가세는 원가(경비)에 포함
    const expenseAmount = cat.expense === 'no' ? 0 : supply + (vatDeductible ? 0 : vat);
    if (cat.expense === 'no') warnings.push(`${cat.name}: 필요경비 불인정`);
    return { cat, ev, vatDeductible, deductibleVat: vatDeductible ? vat : 0, nonDeductibleVat: vatDeductible ? 0 : vat, expenseAmount, warnings };
  }

  function vatPeriodOf(dateStr) {
    const d = parseDate(dateStr);
    const y = d.getFullYear();
    const half = d.getMonth() < 6 ? 1 : 2;
    return { year: y, half, key: `${y}-${half}`, start: `${y}-${half === 1 ? '01-01' : '07-01'}`, end: `${y}-${half === 1 ? '06-30' : '12-31'}` };
  }

  /**
   * 거래내역 → 기간별 집계
   * @param {Array} txs [{date, kind:'sale'|'expense', bizId, channel, category, evidence, supply, vat}]
   * @param {object} filter {year} 또는 {from,to}
   */
  function summarize(txs, filter = {}) {
    const inRange = (t) => {
      if (filter.year) return parseDate(t.date).getFullYear() === Number(filter.year);
      if (filter.from && t.date < filter.from) return false;
      if (filter.to && t.date > filter.to) return false;
      return true;
    };
    const res = {
      revenueByBiz: {},
      expenseByBiz: {},
      expenseByCategory: {},
      sales: { taxable: 0, zeroRated: 0, cardAndCashReceipt: 0, cardReceiptByBiz: {} },
      purchases: { deductibleVat: 0, nonDeductibleVat: 0 },
      entertainment: 0,
      warnings: [],
      count: 0,
    };
    for (const t of txs.filter(inRange)) {
      res.count++;
      const supply = num(t.supply);
      if (t.kind === 'sale') {
        res.revenueByBiz[t.bizId] = (res.revenueByBiz[t.bizId] || 0) + supply;
        if (t.channel === 'zeroRated') res.sales.zeroRated += supply;
        else res.sales.taxable += supply;
        if (t.channel === 'card' || t.channel === 'cashReceipt') {
          const gross = supply + num(t.vat);
          res.sales.cardAndCashReceipt += gross;
          res.sales.cardReceiptByBiz[t.bizId] = (res.sales.cardReceiptByBiz[t.bizId] || 0) + gross;
        }
      } else {
        const c = classifyExpense(t);
        res.expenseByBiz[t.bizId] = (res.expenseByBiz[t.bizId] || 0) + c.expenseAmount;
        res.expenseByCategory[c.cat.id] = (res.expenseByCategory[c.cat.id] || 0) + c.expenseAmount;
        res.purchases.deductibleVat += c.deductibleVat;
        res.purchases.nonDeductibleVat += c.nonDeductibleVat;
        if (c.cat.id === 'entertainment') res.entertainment += c.expenseAmount;
        for (const w of c.warnings) res.warnings.push({ date: t.date, memo: t.memo || '', text: w });
      }
    }
    res.totalRevenue = Object.values(res.revenueByBiz).reduce((a, b) => a + b, 0);
    res.totalExpense = Object.values(res.expenseByBiz).reduce((a, b) => a + b, 0);
    const limit = entertainmentLimit(res.totalRevenue);
    res.entertainmentLimit = limit;
    res.entertainmentExcess = Math.max(0, res.entertainment - limit);
    res.allowedExpense = res.totalExpense - res.entertainmentExcess;
    res.bookIncome = res.totalRevenue - res.allowedExpense;
    return res;
  }

  // ── 가산세 ───────────────────────────────────────────────
  function reductionRate(table, due, filed) {
    for (const row of table) {
      if (parseDate(filed) <= addMonths(due, row.withinMonths)) return row.rate;
    }
    return 0;
  }

  /**
   * @param {object} p
   *  type: 'noFiling'(무신고→기한후신고) | 'underFiling'(과소신고→수정신고) | 'latePayOnly'(신고는 했고 납부만 늦음)
   *  taxAmount: 무신고/과소신고/미납 세액
   *  fraud: 부정행위 여부
   *  dueDate, filedDate, paidDate
   *  doubleEntry: 복식부기의무자 여부(소득세), revenue: 수입금액(무신고 수입금액 기준 비교용)
   */
  function calcPenalty(p) {
    const P = R.penalty;
    const tax = num(p.taxAmount);
    let filingPenalty = 0;
    let filingBasis = '';
    if (p.type === 'noFiling') {
      const rate = p.fraud ? P.noFilingFraud : P.noFiling;
      filingPenalty = tax * rate;
      filingBasis = `무신고 납부세액 × ${rate * 100}%`;
      if (p.doubleEntry && num(p.revenue) > 0) {
        const byRev = num(p.revenue) * (p.fraud ? P.noFilingFraudRevenueRate : P.noFilingRevenueRate);
        if (byRev > filingPenalty) {
          filingPenalty = byRev;
          filingBasis = `복식부기의무자: 수입금액 × ${(p.fraud ? 14 : 7)}/10,000 (더 큰 금액)`;
        }
      }
    } else if (p.type === 'underFiling') {
      const rate = p.fraud ? P.underFilingFraud : P.underFiling;
      filingPenalty = tax * rate;
      filingBasis = `과소신고 납부세액 × ${rate * 100}%`;
    }

    let reduction = 0;
    if (p.filedDate && !p.fraud) {
      const table = p.type === 'noFiling' ? P.lateFilingReduction : p.type === 'underFiling' ? P.amendedReduction : [];
      reduction = reductionRate(table, p.dueDate, p.filedDate);
    }
    const filingAfter = Math.round(filingPenalty * (1 - reduction));

    // 납부지연: 납부기한 다음날부터 납부일까지
    let lateDays = 0;
    if (p.paidDate && p.dueDate) lateDays = Math.max(0, daysBetween(p.dueDate, p.paidDate));
    const latePayment = Math.round(tax * P.lateDailyRate * lateDays);

    return {
      filingPenalty: Math.round(filingPenalty),
      filingBasis,
      reductionRate: reduction,
      filingAfterReduction: filingAfter,
      lateDays,
      latePayment,
      total: filingAfter + latePayment,
      note: '납부고지서를 받은 뒤에도 미납하면 3%가 추가되고, 이후 일 0.022%가 계속 붙습니다. 납부지연가산세는 감면되지 않습니다.',
    };
  }

  // 무기장가산세 (소득세): 산출세액 × 20% (소규모사업자 제외). 무신고가산세와 중복 시 큰 것.
  function noBookkeepingPenalty(calculatedTax, isSmallBusiness) {
    return isSmallBusiness ? 0 : Math.round(num(calculatedTax) * R.penalty.noBookkeeping);
  }

  // ── 세무 캘린더 ─────────────────────────────────────────
  /**
   * @param {number} year 달력 연도
   * @param {object} opt {sincerityCheck, hasEmployees, paysFreelancers, localResidentTax, vatPreliminaryExpected, interimExpected}
   */
  function buildCalendar(year, opt = {}) {
    const y = year;
    const ev = [];
    const add = (date, o) => {
      const adj = nextBusinessDay(date);
      ev.push({ ...o, originalDate: date, date: fmtDate(adj), shifted: fmtDate(adj) !== date });
    };
    const P_INCOME = '무신고 20% + 납부지연 일 0.022%. 기한 후 1개월 내 신고 시 무신고가산세 50% 감면.';
    const P_VAT = '무신고 20%(부당 40%) + 납부지연 일 0.022% + 세금계산서 관련 가산세 별도. 1개월 내 기한후신고 시 50% 감면.';

    add(`${y}-01-25`, {
      tax: '부가가치세', title: `${y - 1}년 2기 확정신고·납부`, period: `${y - 1}.07.01 ~ ${y - 1}.12.31`,
      desc: '하반기 6개월 매출·매입 신고. 10월에 예정고지로 낸 세액은 차감됩니다.', penalty: P_VAT, required: true,
    });
    add(`${y}-04-25`, {
      tax: '부가가치세', title: `${y}년 1기 예정고지 납부`, period: `${y}.01.01 ~ ${y}.03.31`,
      desc: '국세청이 직전 6개월 납부세액의 1/2을 고지(50만원 미만이면 고지 없음). 고지서 금액만 납부. ' +
        '실적이 직전 대비 1/3 미만으로 떨어졌거나 조기환급이 필요하면 예정신고 선택 가능.',
      penalty: '고지세액 미납 시 납부지연가산세 3% + 이후 일 0.022%.', required: !!opt.vatPreliminaryExpected, conditional: true,
    });
    add(`${y}-05-31`, {
      tax: '종합소득세', title: `${y - 1}년 귀속 종합소득세·지방소득세 신고·납부`, period: `${y - 1}.01.01 ~ ${y - 1}.12.31`,
      desc: opt.sincerityCheck
        ? '성실신고확인대상자는 6월 30일까지(아래 일정 참고).'
        : '1년치 사업소득 신고. 지방소득세(10%)는 위택스/홈택스 연계로 같은 기한. 3.3% 원천징수액·중간예납액은 기납부세액으로 차감.',
      penalty: P_INCOME + ' 장부 미작성 시 무기장가산세 20% (직전연도 수입 4,800만원 미만은 제외).', required: !opt.sincerityCheck,
    });
    if (opt.sincerityCheck) {
      add(`${y}-06-30`, {
        tax: '종합소득세', title: '성실신고확인대상자 종합소득세 신고', period: `${y - 1}년 귀속`,
        desc: '세무사 등의 성실신고확인서 첨부 필수.', penalty: P_INCOME + ' 확인서 미제출 시 산출세액 5% 추가.', required: true,
      });
    }
    add(fmtDate(addMonths(`${y}-${opt.sincerityCheck ? '06-30' : '05-31'}`, 2)), {
      tax: '종합소득세', title: '종합소득세 분납 기한', period: `${y - 1}년 귀속`,
      desc: '납부할 세액이 1천만원을 넘어 5월 신고 시 분납을 신청한 경우에만 해당.', penalty: '분납액 미납 시 납부지연가산세.',
      required: false, conditional: true,
    });
    add(`${y}-07-25`, {
      tax: '부가가치세', title: `${y}년 1기 확정신고·납부`, period: `${y}.01.01 ~ ${y}.06.30`,
      desc: '상반기 6개월 신고. 4월 예정고지 납부액은 차감.', penalty: P_VAT, required: true,
    });
    if (opt.localResidentTax) {
      add(`${y}-08-31`, {
        tax: '지방세', title: '주민세(사업소분) 신고·납부', period: `${y}.07.01 기준`,
        desc: '직전연도 부가세 과세표준(공급가액) 8천만원 이상 개인사업자. 위택스에서 신고.', penalty: '무신고 20% + 납부지연.', required: true,
      });
    }
    add(`${y}-10-25`, {
      tax: '부가가치세', title: `${y}년 2기 예정고지 납부`, period: `${y}.07.01 ~ ${y}.09.30`,
      desc: '7월 확정 납부세액의 1/2 고지(50만원 미만이면 없음).', penalty: '고지세액 미납 시 3% + 일 0.022%.',
      required: !!opt.vatPreliminaryExpected, conditional: true,
    });
    add(`${y}-11-30`, {
      tax: '종합소득세', title: `${y}년 종합소득세 중간예납 납부`, period: `${y}.01.01 ~ ${y}.06.30`,
      desc: '전년도 종합소득세 납부액의 1/2을 11월 초 고지(50만원 미만이면 없음). 상반기 실적이 30% 미만이면 추계신고로 줄일 수 있음.',
      penalty: '고지세액 미납 시 3% + 일 0.022%.', required: !!opt.interimExpected, conditional: true,
    });

    if (opt.hasEmployees || opt.paysFreelancers) {
      for (let m = 1; m <= 12; m++) {
        add(`${y}-${String(m).padStart(2, '0')}-10`, {
          tax: '원천세', title: `${m === 1 ? 12 : m - 1}월분 원천세 신고·납부`, period: '전월 지급분',
          desc: '직원 급여·프리랜서(3.3%) 지급 시 떼어둔 세금을 다음달 10일까지 신고·납부. (반기납부 승인 시 7/10, 1/10)',
          penalty: '원천징수납부지연가산세: 미납세액 × 3% + 일 0.022% (최대 10%).', required: true, monthly: true,
        });
      }
    }
    if (opt.paysFreelancers) {
      for (let m = 1; m <= 12; m++) {
        add(`${y}-${String(m).padStart(2, '0')}-${String(lastDayOfMonth(y, m)).padStart(2, '0')}`, {
          tax: '지급명세서', title: `${m === 1 ? 12 : m - 1}월분 사업소득 간이지급명세서 제출`, period: '전월 지급분',
          desc: '프리랜서(인적용역) 사업소득 지급분은 매월 제출.', penalty: '미제출 지급금액 × 0.25% (기한 후 1개월 내 0.125%).',
          required: true, monthly: true,
        });
      }
      add(`${y}-03-10`, {
        tax: '지급명세서', title: '사업소득·근로소득 지급명세서 제출', period: `${y - 1}년 지급분`,
        desc: '직원 연말정산·지급명세서 제출(근로), 사업소득 연간 지급명세서.', penalty: '미제출 금액 × 1% (3개월 내 0.5%).', required: true,
      });
    }
    return ev.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  // ── 절세 체크 ───────────────────────────────────────────
  /**
   * @param {object} ctx {profile, income(calcIncomeTax 결과), summary(summarize 결과), classification, compare}
   */
  function savingTips(ctx) {
    const tips = [];
    const inc = ctx.income;
    const prof = ctx.profile || {};
    const spw = inc ? savingPerWon(inc.taxBase) : 0.066;
    const pct = (r) => `${Math.round(r * 1000) / 10}%`;
    const fmt = (n) => Math.round(n).toLocaleString() + '원';

    if (inc && inc.businessIncome > 0) {
      const yuLimit = R.yellowUmbrellaLimits.find((t) => inc.businessIncome <= t.businessIncomeUpTo).limit;
      const room = Math.max(0, Math.min(yuLimit, inc.businessIncome) - inc.deductions.yellowUmbrella);
      if (room > 0) {
        tips.push({ level: 'high', title: '노란우산공제 소득공제 한도가 남아 있어요',
          detail: `올해 추가 납입 가능 공제액 ${fmt(room)} → 예상 절세 약 ${fmt(room * spw)} (한계세율 ${pct(spw)}, 지방세 포함). 12월 31일 납입분까지 올해 공제.`,
          saving: room * spw });
      }
      const pa = R.pensionAccount;
      const used = Math.min(pa.totalLimit, Math.min(num(prof.pensionSavings), pa.pensionSavingsLimit) + num(prof.irp));
      const pRoom = pa.totalLimit - used;
      if (pRoom > 0) {
        const r = inc.totalIncome <= pa.lowIncomeThreshold ? pa.lowIncomeRate : pa.highIncomeRate;
        tips.push({ level: 'mid', title: '연금저축·IRP 세액공제 여유',
          detail: `추가 납입 가능 ${fmt(pRoom)} × ${pct(r * 1.1)} = 약 ${fmt(pRoom * r * 1.1)} 절세 (연금저축 600만 + IRP 합산 900만 한도).`,
          saving: pRoom * r * 1.1 });
      }
    }

    const cls = ctx.classification;
    if (cls) {
      if (cls.isSimpleBook && inc && !prof.doubleEntryBookkeepingCredit && inc.calculatedTax > 0) {
        const c = Math.min(R.taxCredits.bookkeepingLimit, inc.calculatedTax * (inc.businessIncome / Math.max(1, inc.totalIncome)) * 0.2);
        tips.push({ level: 'mid', title: '간편장부대상자인데 복식부기로 신고하면 기장세액공제',
          detail: `산출세액의 20%(최대 100만원) 공제 → 약 ${fmt(c)}. 복식부기 장부(재무상태표·손익계산서)가 필요합니다.`, saving: c });
      }
      if (!cls.isSimpleBook) {
        tips.push({ level: 'warn', title: '복식부기의무자입니다',
          detail: '추계(경비율) 신고 시 무신고로 보아 가산세가 붙고, 사업용계좌 신고·사용 의무가 있습니다(미신고 시 0.2% 가산세). 복식장부 작성 필수.' });
      }
      if (cls.nextYearInfo && cls.nextYearInfo.main && cls.isSimpleBook && !cls.nextYearSimpleBook) {
        tips.push({ level: 'warn', title: '올해 매출 기준으로 내년부터 복식부기의무자가 됩니다',
          detail: `올해 환산 수입 ${fmt(cls.nextYearInfo.amount)} ≥ 기준 ${fmt(cls.nextYearInfo.threshold)}. 내년 1월부터 복식장부·사업용계좌 준비(내년 귀속 신고분부터 적용).` });
      }
      if (cls.sincerityInfo && cls.sincerityInfo.main && cls.sincerityInfo.amount >= cls.sincerityInfo.threshold * 0.8) {
        tips.push({ level: 'warn', title: cls.sincerityCheck ? '성실신고확인대상자입니다' : '성실신고확인 기준의 80%에 근접',
          detail: `환산 수입 ${fmt(cls.sincerityInfo.amount)} / 기준 ${fmt(cls.sincerityInfo.threshold)}. 대상이면 세무사 확인서 필수, 신고기한 6월 30일.` });
      }
    }

    if (ctx.compare && ctx.compare.book != null && ctx.compare.estimate != null) {
      const d = ctx.compare.estimate - ctx.compare.book;
      if (Math.abs(d) > 0) {
        tips.push({ level: d > 0 ? 'high' : 'info', title: d > 0 ? '장부 신고가 추계 신고보다 유리' : '추계(경비율) 신고가 장부보다 유리',
          detail: `장부 신고 예상세액 ${fmt(ctx.compare.book)} vs 추계 ${fmt(ctx.compare.estimate)} (차이 ${fmt(Math.abs(d))}).` +
            (d < 0 ? ' 단, 추계 신고 시 무기장가산세 20%(소규모사업자 제외)와 결손금 공제 불가를 감안하세요.' : '') });
      }
    }

    const s = ctx.summary;
    if (s) {
      if (s.entertainmentExcess > 0) {
        tips.push({ level: 'warn', title: '기업업무추진비 한도 초과',
          detail: `접대비 ${fmt(s.entertainment)} 중 한도 ${fmt(s.entertainmentLimit)} 초과분 ${fmt(s.entertainmentExcess)}은 경비 불인정.` });
      }
      const noEv = s.warnings.filter((w) => w.text.includes('적격증빙'));
      if (noEv.length) {
        tips.push({ level: 'warn', title: `적격증빙 없는 3만원 초과 지출 ${noEv.length}건`,
          detail: '사업용 카드·현금영수증(지출증빙)·세금계산서로 결제하세요. 간이영수증은 경비 인정되더라도 2% 가산세 대상(소규모사업자 제외).' });
      }
      if (s.purchases.nonDeductibleVat > 0) {
        tips.push({ level: 'info', title: `불공제 매입세액 ${fmt(s.purchases.nonDeductibleVat)}`,
          detail: '공제 안 되는 부가세는 버려지는 게 아니라 비용(필요경비)으로 소득세에서 반영됩니다. 다만 세금계산서를 받을 수 있었다면 공제가 훨씬 유리합니다.' });
      }
      const snsCard = num(s.sales.cardReceiptByBiz.sns);
      if (snsCard > 0) {
        tips.push({ level: 'info', title: 'SNS마켓 카드·현금영수증 매출 → 신용카드매출전표 발행세액공제',
          detail: `소매업 카드·현금영수증 매출의 1.3%(2026년까지, 연 1,000만원 한도)를 부가세에서 공제. 현재 ${fmt(snsCard)} → 약 ${fmt(snsCard * 0.013)}. 플랫폼 정산 매출 중 카드결제분도 홈택스 '신용카드 매출자료'에서 확인.` });
      }
    }

    tips.push({ level: 'info', title: '사업용 신용카드를 홈택스에 등록하세요',
      detail: '홈택스 > 사업용 신용카드 등록. 등록 카드는 부가세 신고 때 매입내역이 자동으로 불러와져 누락이 줄어듭니다.' });
    tips.push({ level: 'info', title: '컨설팅 대금 3.3% 원천징수분 꼭 차감',
      detail: '기업에서 컨설팅비를 받을 때 3.3%가 떼였다면(인적용역 사업소득), 홈택스 지급명세서 조회 후 기납부세액으로 차감하세요. 세금계산서를 발행했다면 원천징수 대상이 아닙니다.' });
    tips.push({ level: 'info', title: '중소기업 특별세액감면 / 창업중소기업 감면 대상인지 확인',
      detail: '도소매업·정보통신업 일부·경영컨설팅업은 조세특례제한법 제7조 감면(소득세 5~30%) 대상 업종일 수 있습니다. 창업 5년 이내라면 제6조 창업감면(50~100%)도 확인. 감면율은 업종·지역·규모별로 다르므로 홈택스 신고서의 감면 메뉴로 확인 후 소득세 탭에 입력하세요.' });
    tips.push({ level: 'info', title: '본인 지역 건강보험료는 경비',
      detail: '사업자 본인이 지역가입자로 낸 건강보험료·장기요양보험료는 필요경비. 국민연금은 소득공제로 별도 입력.' });

    const order = { high: 0, warn: 1, mid: 2, info: 3 };
    return tips.sort((a, b) => order[a.level] - order[b.level]);
  }

  const ENGINE = {
    RULES: R, floor10, parseDate, fmtDate, addMonths, daysBetween, nextBusinessDay,
    progressiveTax, marginalRate, savingPerWon, convertedRevenue, classifyBookkeeping, estimateIncome,
    yellowUmbrellaDeduction, entertainmentLimit, calcIncomeTax, calcVat, classifyExpense, vatPeriodOf,
    summarize, calcPenalty, noBookkeepingPenalty, buildCalendar, savingTips,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ENGINE;
  else root.TaxEngine = ENGINE;
})(typeof window !== 'undefined' ? window : globalThis);
