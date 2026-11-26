/*
 * 세법 상수 모음 (한국, 개인 일반과세자 기준)
 * ------------------------------------------------------------
 * 세법은 매년 바뀝니다. 숫자는 모두 이 파일 한 곳에만 둡니다.
 * 각 항목의 `src`는 근거 조문/자료입니다. 매년 1월(세법 시행령 개정 후)
 * 그리고 3월(국세청 경비율 고시 후)에 한 번씩 점검하세요.
 *
 * 기준: 2026년 귀속(2027년 신고) / 2026~2027년 부가가치세 과세기간
 */
(function (root) {
  const RULES = {
    meta: {
      taxYear: 2026,
      lastReviewed: '2026-11-26',
      disclaimer:
        '이 프로그램은 신고 준비용 추정 계산기입니다. 실제 신고는 홈택스 계산 결과를 기준으로 하고, ' +
        '금액이 크거나 판단이 애매하면 국세청 126 상담 또는 세무사 확인을 받으세요.',
    },

    // ── 종합소득세 ───────────────────────────────────────────
    // 소득세법 제55조 (2023년 귀속부터 적용 중인 세율표)
    incomeTaxBrackets: [
      { upTo: 14_000_000, rate: 0.06, quickDeduction: 0 },
      { upTo: 50_000_000, rate: 0.15, quickDeduction: 1_260_000 },
      { upTo: 88_000_000, rate: 0.24, quickDeduction: 5_760_000 },
      { upTo: 150_000_000, rate: 0.35, quickDeduction: 15_440_000 },
      { upTo: 300_000_000, rate: 0.38, quickDeduction: 19_940_000 },
      { upTo: 500_000_000, rate: 0.40, quickDeduction: 25_940_000 },
      { upTo: 1_000_000_000, rate: 0.42, quickDeduction: 35_940_000 },
      { upTo: Infinity, rate: 0.45, quickDeduction: 65_940_000 },
    ],
    localIncomeTaxRate: 0.10, // 지방소득세 = 소득세 결정세액의 10%

    personalDeductions: {
      basicPerPerson: 1_500_000, // 기본공제 (본인·배우자·부양가족 1인당)
      elderly: 1_000_000, // 경로우대 (70세 이상)
      disabled: 2_000_000, // 장애인
      womanHead: 500_000, // 부녀자 (종합소득금액 3천만원 이하)
      singleParent: 1_000_000, // 한부모 (부녀자와 중복 불가, 큰 것 적용)
    },

    // 노란우산공제 소득공제 한도 (조세특례제한법 제86조의3, 2025년 납입분부터 상향)
    // 한도는 '사업소득금액' 기준이며 사업소득금액을 넘어 공제되지 않음
    yellowUmbrellaLimits: [
      { businessIncomeUpTo: 40_000_000, limit: 6_000_000 },
      { businessIncomeUpTo: 100_000_000, limit: 4_000_000 },
      { businessIncomeUpTo: Infinity, limit: 2_000_000 },
    ],

    // 연금계좌 세액공제 (소득세법 제59조의3)
    pensionAccount: {
      pensionSavingsLimit: 6_000_000, // 연금저축 단독 한도
      totalLimit: 9_000_000, // 연금저축 + IRP 합산 한도
      lowIncomeThreshold: 45_000_000, // 종합소득금액 기준
      lowIncomeRate: 0.15,
      highIncomeRate: 0.12,
    },

    taxCredits: {
      standard: 70_000, // 표준세액공제 (근로소득 없는 사업자)
      eFilingIncomeTax: 20_000, // 소득세 전자신고세액공제
      eFilingVat: 10_000, // 부가세 확정신고 전자신고세액공제
      bookkeepingRate: 0.20, // 기장세액공제: 간편장부대상자가 복식부기로 기장·신고
      bookkeepingLimit: 1_000_000,
    },

    // 분납: 납부할 세액이 1천만원 초과 시 2개월 이내 분납 (소득세법 제77조)
    installment: { threshold: 10_000_000, halfAbove: 20_000_000 },

    // ── 업종군별 기준금액 ─────────────────────────────────────
    // 소득세법 시행령 제208조 제5항(간편장부), 제143조 제4항(단순경비율),
    // 소득세법 제70조의2·시행령 제133조(성실신고확인)
    industryGroups: {
      A: {
        label: '1군 (도매 및 소매업 등)',
        simpleBookkeeping: 300_000_000, // 직전연도 수입이 이 미만이면 간편장부대상자
        simpleExpenseRate: 60_000_000, // 직전연도 수입이 이 미만이면 단순경비율 적용 가능
        sincerityCheck: 1_500_000_000, // 해당연도 수입이 이 이상이면 성실신고확인대상
      },
      B: {
        label: '2군 (제조업, 정보통신업, 숙박·음식점업 등)',
        simpleBookkeeping: 150_000_000,
        simpleExpenseRate: 36_000_000,
        sincerityCheck: 750_000_000,
      },
      C: {
        label: '3군 (전문·과학 및 기술서비스업, 교육서비스업, 부동산임대업 등)',
        simpleBookkeeping: 75_000_000,
        simpleExpenseRate: 24_000_000,
        sincerityCheck: 500_000_000,
      },
    },

    // 무기장가산세가 면제되는 '소규모사업자' 기준 (소득세법 시행령 제132조)
    smallBusinessThreshold: 48_000_000,

    // 추계(기준경비율) 소득금액 상한 배율 (소득세법 시행령 제143조 제3항 단서)
    estimateMultiplier: { simpleBook: 2.8, doubleEntry: 3.4 },

    // ── 부가가치세 ───────────────────────────────────────────
    vat: {
      rate: 0.10,
      // 예정고지: 직전 과세기간 납부세액의 1/2, 고지할 세액이 50만원 미만이면 고지 안 함
      preliminaryNoticeMin: 500_000,
      // 신용카드매출전표 등 발행세액공제 (부가가치세법 제46조)
      // 영수증 발급대상 업종(소매 등) + 직전연도 공급가액 10억 이하 개인사업자
      cardSalesCredit: [
        { until: '2026-12-31', rate: 0.013, annualLimit: 10_000_000 },
        // 2027년 이후는 연장 여부 확인 필요 (기본 규정 기준)
        { until: '9999-12-31', rate: 0.010, annualLimit: 5_000_000, needsCheck: true },
      ],
      cardSalesCreditMaxPrevSales: 1_000_000_000,
    },

    // ── 가산세 (국세기본법 제47조의2~제48조) ───────────────────
    penalty: {
      noFiling: 0.20,
      noFilingFraud: 0.40,
      underFiling: 0.10,
      underFilingFraud: 0.40,
      // 복식부기의무자 무신고: max(세액×20%, 수입금액×7/10,000)
      noFilingRevenueRate: 0.0007,
      noFilingFraudRevenueRate: 0.0014,
      lateDailyRate: 0.00022, // 납부지연가산세 1일 10만분의 22
      noticeUnpaidRate: 0.03, // 납부고지 후 미납 시 3% (고지 이후 발생)
      noBookkeeping: 0.20, // 무기장가산세: 산출세액 × 20%
      noEvidence: 0.02, // 적격증빙 미수취(3만원 초과 거래) 2%
      evidenceThreshold: 30_000,
      // 기한후신고 감면 (법정신고기한 경과 후 기간 → 감면율)
      lateFilingReduction: [
        { withinMonths: 1, rate: 0.5 },
        { withinMonths: 3, rate: 0.3 },
        { withinMonths: 6, rate: 0.2 },
      ],
      // 수정신고 감면
      amendedReduction: [
        { withinMonths: 1, rate: 0.9 },
        { withinMonths: 3, rate: 0.75 },
        { withinMonths: 6, rate: 0.5 },
        { withinMonths: 12, rate: 0.3 },
        { withinMonths: 18, rate: 0.2 },
        { withinMonths: 24, rate: 0.1 },
      ],
      // 세금계산서 관련 (부가가치세법 제60조)
      invoiceNotIssued: 0.02,
      invoiceLateIssued: 0.01,
      eInvoiceLateSent: 0.003,
      eInvoiceNotSent: 0.005,
    },

    // 기업업무추진비(접대비) 한도 (소득세법 제35조) - 복식부기/간편장부 공통 적용
    entertainment: {
      baseSme: 36_000_000, // 중소기업 기본한도 (12개월 기준)
      revenueRateUpTo10b: 0.003, // 수입금액 100억 이하분 × 0.3%
      condolenceEvidenceExempt: 200_000, // 경조사비 20만원까지 증빙 없이 인정
    },

    // 세금 날짜가 토·일·공휴일이면 다음 영업일로 연장 (국세기본법 제5조)
    // 주말은 자동 처리됩니다. 음력 공휴일·대체공휴일·선거일은 매년 관보(인사혁신처 공고)로 확인 후 추가하세요.
    holidays: [
      '2026-12-25',
      '2027-01-01', '2027-02-05', '2027-02-08', '2027-03-01', '2027-05-05', '2027-05-13',
      '2027-06-06', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16',
      '2027-10-04', '2027-10-11', '2027-12-27',
    ],
  };

  // 사용자의 업종 3가지 (사업자등록상 업태-종목)
  // 업종코드는 홈택스 > 조회/발급 > 기타조회 > 기준·단순경비율(업종코드) 에서 반드시 확인
  RULES.defaultBusinesses = [
    {
      id: 'portal',
      name: '정보통신업 - 포털 및 기타 인터넷 정보 매개 서비스업',
      group: 'B',
      industryCode: '',
      receiptIssuer: false, // 신용카드매출전표 발행세액공제 대상 업종 여부
      simpleRate: null, // 단순경비율(%) - 홈택스에서 조회 후 입력
      standardRate: null, // 기준경비율(%)
    },
    {
      id: 'sns',
      name: '도매 및 소매업 - SNS마켓',
      group: 'A',
      industryCode: '525104',
      receiptIssuer: true,
      simpleRate: null,
      standardRate: null,
    },
    {
      id: 'consulting',
      name: '전문, 과학 및 기술서비스업 - 경영 컨설팅업',
      group: 'C',
      industryCode: '741400',
      receiptIssuer: false,
      simpleRate: null,
      standardRate: null,
    },
  ];

  // 비용 분류: 경비 인정 / 부가세 매입세액 공제 / 주의사항
  // expense: 'yes' | 'partial' | 'no' / vat: 'yes' | 'no' | 'depends'
  RULES.expenseCategories = [
    { id: 'goods', name: '상품 매입(원가)', expense: 'yes', vat: 'yes',
      note: 'SNS마켓 판매용 상품. 세금계산서·사업용카드로 매입해야 매입세액 공제. 연말 재고는 원가에서 빠집니다.' },
    { id: 'platformFee', name: '판매 플랫폼 수수료(스마트스토어·쿠팡 등)', expense: 'yes', vat: 'yes',
      note: '플랫폼이 발행한 세금계산서를 홈택스에서 확인하세요(보통 월별 자동 발행).' },
    { id: 'adDomestic', name: '광고비(국내: 네이버·카카오 등)', expense: 'yes', vat: 'yes', note: '' },
    { id: 'adForeign', name: '광고비(해외: 메타·구글 등)', expense: 'yes', vat: 'no',
      note: '해외 법인 결제분은 국내 세금계산서가 없어 매입세액 공제 불가. 결제내역·인보이스 보관.' },
    { id: 'shipping', name: '택배·배송·포장재', expense: 'yes', vat: 'yes', note: '' },
    { id: 'saasDomestic', name: '소프트웨어·클라우드 구독(국내)', expense: 'yes', vat: 'yes', note: '' },
    { id: 'saasForeign', name: '소프트웨어·클라우드 구독(해외)', expense: 'yes', vat: 'no',
      note: '해외 서비스는 사업자번호를 등록하면 VAT가 청구되지 않거나, 청구돼도 매입세액 공제가 안 됩니다.' },
    { id: 'telecom', name: '통신비·인터넷', expense: 'yes', vat: 'yes',
      note: '사업자 명의로 바꾸면 세금계산서 수취 가능. 개인 겸용이면 업무 비율만.' },
    { id: 'rent', name: '사무실 임차료·관리비', expense: 'yes', vat: 'yes',
      note: '임대인에게 세금계산서 요청. 자택 겸 사무실은 원칙적으로 인정이 어렵고 비율 입증 필요.' },
    { id: 'equipment', name: '컴퓨터·장비 등 자산 구입', expense: 'partial', vat: 'yes',
      note: '감가상각으로 나눠 비용 처리(거래 단위 100만원 이하 소액자산은 즉시 비용 가능). 부가세는 구입 시 전액 공제.' },
    { id: 'carSmall', name: '차량(경차·9인승 이상·화물차) 유지비', expense: 'yes', vat: 'yes', note: '' },
    { id: 'carPassenger', name: '차량(일반 승용차) 유지비·유류비', expense: 'partial', vat: 'no',
      note: '매입세액 불공제. 복식부기의무자는 업무전용보험·운행기록 없으면 연 1,500만원 한도 등 제한.' },
    { id: 'entertainment', name: '기업업무추진비(접대비)', expense: 'partial', vat: 'no',
      note: '한도 내에서만 경비. 매입세액 불공제. 3만원 초과는 반드시 사업용카드 등 적격증빙. 경조사비는 20만원까지.' },
    { id: 'outsourcing', name: '외주용역비(프리랜서 3.3%)', expense: 'yes', vat: 'no',
      note: '지급 시 3.3% 원천징수 → 다음달 10일 원천세 신고·납부 + 간이지급명세서 제출 의무.' },
    { id: 'outsourcingCorp', name: '외주용역비(사업자, 세금계산서)', expense: 'yes', vat: 'yes', note: '' },
    { id: 'salary', name: '직원 급여', expense: 'yes', vat: 'no',
      note: '원천세 신고, 4대보험 사업자 부담분도 경비. 가족도 실제 근무하면 인정.' },
    { id: 'healthInsurance', name: '본인 건강보험료(지역가입자)', expense: 'yes', vat: 'no',
      note: '사업자 본인의 지역 건강보험료·장기요양보험료는 필요경비. (국민연금은 경비가 아닌 소득공제)' },
    { id: 'fees', name: '지급수수료(세무·법무·카드결제 수수료 등)', expense: 'yes', vat: 'yes', note: 'PG 결제수수료 포함.' },
    { id: 'education', name: '교육·세미나', expense: 'yes', vat: 'depends', note: '면세 교육기관은 VAT 없음.' },
    { id: 'books', name: '도서·자료 구입', expense: 'yes', vat: 'no', note: '도서는 면세라 매입세액 없음.' },
    { id: 'travel', name: '출장 교통·숙박', expense: 'yes', vat: 'depends',
      note: '항공·버스·택시 등 여객운송은 매입세액 공제 불가. 숙박은 세금계산서 받으면 가능.' },
    { id: 'interest', name: '사업용 대출 이자', expense: 'yes', vat: 'no', note: '사업용 자산 취득·운영 목적이어야 함.' },
    { id: 'insurance', name: '사업 관련 보험료(화재·배상책임 등)', expense: 'yes', vat: 'no', note: '' },
    { id: 'taxesDues', name: '세금과공과(주민세 사업소분, 면허세, 협회비)', expense: 'yes', vat: 'no',
      note: '소득세·부가세 본세와 각종 가산세·벌금은 경비 불가.' },
    { id: 'meals', name: '본인 식비', expense: 'no', vat: 'no',
      note: '본인 식사는 경비 불가. 거래처 식사는 접대비, 직원 식사는 복리후생비로 분류.' },
    { id: 'welfare', name: '복리후생비(직원 식대·간식 등)', expense: 'yes', vat: 'yes', note: '직원이 있어야 인정.' },
    { id: 'giftCards', name: '상품권 구입', expense: 'partial', vat: 'no', note: '상품권은 면세. 사용처(접대·판촉)에 따라 처리.' },
    { id: 'personal', name: '개인 지출(사업무관)', expense: 'no', vat: 'no', note: '넣으면 안 됩니다. 세무조사 시 부인 + 가산세.' },
    { id: 'other', name: '기타 사업 비용', expense: 'yes', vat: 'depends', note: '' },
  ];

  RULES.evidenceTypes = [
    { id: 'taxInvoice', name: '세금계산서', qualified: true, vatDeductible: true },
    { id: 'invoice', name: '계산서(면세)', qualified: true, vatDeductible: false },
    { id: 'card', name: '사업용 신용·체크카드', qualified: true, vatDeductible: true },
    { id: 'cashReceipt', name: '현금영수증(지출증빙용)', qualified: true, vatDeductible: true },
    { id: 'simpleReceipt', name: '간이영수증', qualified: false, vatDeductible: false },
    { id: 'transfer', name: '계좌이체만', qualified: false, vatDeductible: false },
    { id: 'foreign', name: '해외 결제 인보이스', qualified: false, vatDeductible: false },
    { id: 'none', name: '증빙 없음', qualified: false, vatDeductible: false },
  ];

  RULES.salesChannels = [
    { id: 'taxInvoice', name: '세금계산서 발행' },
    { id: 'card', name: '신용카드·간편결제' },
    { id: 'cashReceipt', name: '현금영수증' },
    { id: 'platform', name: '플랫폼 정산(오픈마켓 등)' },
    { id: 'other', name: '기타(증빙 없는 현금 등)' },
    { id: 'zeroRated', name: '영세율(수출 등)' },
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = RULES;
  else root.TaxRules = RULES;
})(typeof window !== 'undefined' ? window : globalThis);
