const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');

test('누진세율: 구간 경계값', () => {
  assert.equal(E.progressiveTax(14_000_000), 840_000);
  assert.equal(E.progressiveTax(50_000_000), 6_240_000); // 5천만×15% − 126만
  assert.equal(E.progressiveTax(88_000_000), 15_360_000);
  assert.equal(E.progressiveTax(150_000_000), 37_060_000);
  assert.equal(E.progressiveTax(0), 0);
});

test('누진공제와 구간별 직접 계산이 일치', () => {
  const direct = (b) => {
    const br = E.RULES.incomeTaxBrackets;
    let tax = 0, low = 0;
    for (const x of br) {
      if (b > low) tax += (Math.min(b, x.upTo) - low) * x.rate;
      low = x.upTo;
    }
    return Math.floor(tax / 10) * 10;
  };
  for (const b of [5e6, 3e7, 7e7, 1.2e8, 2.5e8, 4e8, 8e8, 1.5e9]) {
    assert.equal(E.progressiveTax(b), direct(b), `base ${b}`);
  }
});

test('주업종 환산: 도소매(주) + 컨설팅', () => {
  // 도소매 2억 + 컨설팅 5천만 × (3억/7,500만 = 4) = 4억 → 3억 이상 → 복식부기의무자
  const r = E.classifyBookkeeping({
    businesses: [
      { id: 'sns', group: 'A', prevRevenue: 200_000_000, revenue: 0 },
      { id: 'consulting', group: 'C', prevRevenue: 50_000_000, revenue: 0 },
    ],
  });
  assert.equal(r.prevConverted.amount, 400_000_000);
  assert.equal(r.obligation, '복식부기의무자');
});

test('주업종 환산: 간편장부대상자 유지', () => {
  const r = E.classifyBookkeeping({
    businesses: [
      { id: 'sns', group: 'A', prevRevenue: 100_000_000, revenue: 120_000_000 },
      { id: 'consulting', group: 'C', prevRevenue: 20_000_000, revenue: 10_000_000 },
      { id: 'portal', group: 'B', prevRevenue: 10_000_000, revenue: 0 },
    ],
  });
  // 1억 + 2천만×4 + 1천만×2 = 2억 < 3억
  assert.equal(r.prevConverted.amount, 200_000_000);
  assert.equal(r.isSimpleBook, true);
  assert.equal(r.smallBusiness, false); // 직전 1.3억 ≥ 4,800만
});

test('신규사업자는 간편장부, 전문자격사는 복식', () => {
  const biz = [{ id: 'c', group: 'C', prevRevenue: 0, revenue: 10_000_000 }];
  assert.equal(E.classifyBookkeeping({ businesses: biz, isNewBusiness: true }).isSimpleBook, true);
  assert.equal(E.classifyBookkeeping({ businesses: biz, isProfessional: true }).isSimpleBook, false);
});

test('기준경비율 소득금액은 단순경비율 × 배율을 넘지 않음', () => {
  const b = { revenue: 100_000_000, simpleRate: 90, standardRate: 10, majorExpenses: 0 };
  const r = E.estimateIncome(b, { useSimpleRate: false, isSimpleBook: true });
  // 기준: 1억 − 1천만 = 9천만, 상한: 1천만 × 2.8 = 2,800만
  assert.equal(r.income, 28_000_000);
  const s = E.estimateIncome(b, { useSimpleRate: true, isSimpleBook: true });
  assert.equal(s.income, 10_000_000);
});

test('노란우산 공제 한도', () => {
  assert.equal(E.yellowUmbrellaDeduction(10_000_000, 30_000_000), 6_000_000);
  assert.equal(E.yellowUmbrellaDeduction(10_000_000, 80_000_000), 4_000_000);
  assert.equal(E.yellowUmbrellaDeduction(10_000_000, 200_000_000), 2_000_000);
  assert.equal(E.yellowUmbrellaDeduction(5_000_000, 3_000_000), 3_000_000); // 사업소득금액 한도
});

test('종합소득세 전체 흐름', () => {
  const r = E.calcIncomeTax({
    businessIncome: 60_000_000,
    dependents: { basic: 1 },
    nationalPension: 3_000_000,
    yellowUmbrella: 3_000_000,
    prepaid: { withheld: 900_000 },
  });
  // 과세표준 = 6천만 − 150만 − 300만 − 300만 = 5,250만
  assert.equal(r.taxBase, 52_500_000);
  assert.equal(r.calculatedTax, 52_500_000 * 0.24 - 5_760_000);
  // 공제: 표준 7만 + 전자신고 2만
  assert.equal(r.determinedTax, r.calculatedTax - 90_000);
  assert.equal(r.payable, r.determinedTax - 900_000);
  assert.equal(r.localTax, Math.floor(r.determinedTax * 0.1 / 10) * 10);
});

test('분납 가능액', () => {
  const a = E.calcIncomeTax({ businessIncome: 80_000_000 });
  assert.ok(a.payable > 10_000_000);
  assert.equal(a.installmentMax, a.payable <= 20_000_000 ? a.payable - 10_000_000 : Math.floor(a.payable / 2));
});

test('부가세: 카드발행세액공제는 납부세액을 넘지 않음', () => {
  const r = E.calcVat({
    sales: { taxable: 10_000_000, cardAndCashReceipt: 11_000_000, receiptIssuerShare: 1 },
    purchases: { deductibleVat: 900_000 },
    periodEnd: '2026-06-30',
  });
  assert.equal(r.outputVat, 1_000_000);
  assert.equal(r.netBeforeCredits, 100_000);
  assert.equal(r.cardCredit, 100_000); // 143,000 이지만 납부세액 한도
  assert.equal(r.payable, 0);
});

test('부가세: 예정고지 50만원 미만 생략', () => {
  const r = E.calcVat({ sales: { taxable: 20_000_000 }, purchases: { deductibleVat: 1_200_000 }, periodEnd: '2026-12-31' });
  // 200만 − 120만 − 1만 = 79만 → 1/2 = 39.5만 < 50만
  assert.equal(r.determined, 790_000);
  assert.equal(r.nextPreliminary, 0);
});

test('비용 분류: 승용차·접대비 매입세액 불공제, 증빙 없는 지출 경고', () => {
  const car = E.classifyExpense({ category: 'carPassenger', evidence: 'card', supply: 100_000, vat: 10_000 });
  assert.equal(car.vatDeductible, false);
  assert.equal(car.expenseAmount, 110_000);
  const goods = E.classifyExpense({ category: 'goods', evidence: 'taxInvoice', supply: 100_000, vat: 10_000 });
  assert.equal(goods.deductibleVat, 10_000);
  assert.equal(goods.expenseAmount, 100_000);
  const noev = E.classifyExpense({ category: 'other', evidence: 'simpleReceipt', supply: 50_000, vat: 0 });
  assert.ok(noev.warnings.some((w) => w.includes('적격증빙')));
  const meal = E.classifyExpense({ category: 'meals', evidence: 'card', supply: 10_000, vat: 1_000 });
  assert.equal(meal.expenseAmount, 0);
});

test('장부 집계와 접대비 한도', () => {
  const txs = [
    { date: '2026-02-01', kind: 'sale', bizId: 'sns', channel: 'card', supply: 10_000_000, vat: 1_000_000 },
    { date: '2026-03-01', kind: 'sale', bizId: 'consulting', channel: 'taxInvoice', supply: 5_000_000, vat: 500_000 },
    { date: '2026-03-05', kind: 'expense', bizId: 'sns', category: 'goods', evidence: 'taxInvoice', supply: 4_000_000, vat: 400_000 },
    { date: '2026-04-05', kind: 'expense', bizId: 'consulting', category: 'entertainment', evidence: 'card', supply: 40_000_000, vat: 0 },
    { date: '2025-12-31', kind: 'sale', bizId: 'sns', channel: 'card', supply: 99, vat: 9 },
  ];
  const s = E.summarize(txs, { year: 2026 });
  assert.equal(s.totalRevenue, 15_000_000);
  assert.equal(s.sales.cardAndCashReceipt, 11_000_000);
  assert.equal(s.purchases.deductibleVat, 400_000);
  assert.equal(s.entertainmentLimit, 36_000_000 + 45_000);
  assert.equal(s.entertainmentExcess, 40_000_000 - 36_045_000);
});

test('가산세: 기한후신고 1개월 내 50% 감면 + 납부지연', () => {
  const r = E.calcPenalty({
    type: 'noFiling', taxAmount: 1_000_000, dueDate: '2027-05-31', filedDate: '2027-06-20', paidDate: '2027-06-20',
  });
  assert.equal(r.filingPenalty, 200_000);
  assert.equal(r.reductionRate, 0.5);
  assert.equal(r.filingAfterReduction, 100_000);
  assert.equal(r.lateDays, 20);
  assert.equal(r.latePayment, 4_400);
});

test('가산세: 복식부기의무자 무신고는 수입금액 기준과 비교', () => {
  const r = E.calcPenalty({ type: 'noFiling', taxAmount: 100_000, doubleEntry: true, revenue: 1_000_000_000, dueDate: '2027-05-31' });
  assert.equal(r.filingPenalty, 700_000);
});

test('가산세: 수정신고 감면 구간', () => {
  const base = { type: 'underFiling', taxAmount: 1_000_000, dueDate: '2027-05-31' };
  assert.equal(E.calcPenalty({ ...base, filedDate: '2027-06-30' }).reductionRate, 0.9);
  assert.equal(E.calcPenalty({ ...base, filedDate: '2027-08-31' }).reductionRate, 0.75);
  assert.equal(E.calcPenalty({ ...base, filedDate: '2028-05-31' }).reductionRate, 0.3);
  assert.equal(E.calcPenalty({ ...base, filedDate: '2029-06-01' }).reductionRate, 0);
  assert.equal(E.calcPenalty({ ...base, filedDate: '2027-06-30', fraud: true }).reductionRate, 0);
});

test('세무 캘린더: 주말이면 다음 영업일', () => {
  // 2027-07-25 일요일 → 7/26 월요일
  const ev = E.buildCalendar(2027, {});
  const vat1 = ev.find((e) => e.title.includes('1기 확정'));
  assert.equal(vat1.date, '2027-07-26');
  assert.equal(vat1.shifted, true);
  // 2027-05-31 월요일 → 그대로
  assert.equal(ev.find((e) => e.tax === '종합소득세' && e.title.includes('귀속')).date, '2027-05-31');
});

test('세무 캘린더: 원천세 옵션', () => {
  assert.equal(E.buildCalendar(2027, {}).filter((e) => e.tax === '원천세').length, 0);
  assert.equal(E.buildCalendar(2027, { paysFreelancers: true }).filter((e) => e.tax === '원천세').length, 12);
});

test('절세 팁 생성', () => {
  const income = E.calcIncomeTax({ businessIncome: 50_000_000 });
  const tips = E.savingTips({ income, profile: {}, classification: null, summary: null });
  assert.ok(tips.some((t) => t.title.includes('노란우산')));
  assert.ok(tips[0].level === 'high');
});

test('직전연도 수입 0원이면 간편장부대상자·단순경비율', () => {
  const r = E.classifyBookkeeping({ businesses: [{ id: 'sns', group: 'A', prevRevenue: 0, revenue: 30_000_000 }] });
  assert.equal(r.isSimpleBook, true);
  assert.equal(r.simpleRateAllowed, true);
  assert.equal(r.smallBusiness, true);
});
