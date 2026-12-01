/* =========================================================
   요양병원 인력등급 시뮬레이터 — MVP v0.3
   간호 6등급 · 의사 4등급 · 필요인력 별도보상 · 총 가산액 · 회복 시나리오

   근거:
   ① 「건강보험 행위 급여·비급여 목록표 및 급여 상대가치점수」
      제3편 요양병원 제3부 [산정지침] 4.
      마. 의사인력확보수준에 따른 입원료 차등제 (1~4등급, 13%/5%/0/−50%)
      바. 간호인력확보수준에 따른 입원료 차등제 (1~6등급, 60/50/35/20/0/−50%)
         (사) 환자:간호사 18:1 초과 시 15% 감산
         (5) 간호사 비율 2/3 이상 시 1일 2,000원
      사. (중환자실 항목)
      아. 필요인력 확보에 따른 별도 보상제 (약사 + 4직종 이상 → 1일 1,710원)
      ※ 의사 13%/5%는 보건복지부 고시 제2021-59호(’23.7.1. 시행)
   ② 보건복지부 고시 제2019-183호 「요양급여의 적용기준 및 방법에 관한
      세부사항」 Ⅵ. 요양병원 제3부 요-51 나.1)~6) · 다.1)~2)
      — 간호인력 전담·실근무 174시간·단시간·계약직·장기휴가 기준
   ③ 요-51 다.1) 산정기간: 전전분기 마지막 월 15일 ~ 전분기 마지막 월 14일
   ========================================================= */
(() => {
  'use strict';

  /* ---------------- 유틸 ---------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const uid = (pre = 'p') => pre + Math.random().toString(36).slice(2, 9);
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const numOf = (v) => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const n = parseFloat(String(v ?? '').replace(/[,\s]/g, '').replace(/(시간|h|H|일)$/, ''));
    return isFinite(n) ? n : 0;
  };
  const fmt = (n, d = 1) => {
    if (!isFinite(n)) return '-';
    const r = Math.round(n * 10 ** d) / 10 ** d;
    return Number.isInteger(r) ? String(r) : r.toFixed(d);
  };
  const won = (n) => (isFinite(n) ? Math.round(n).toLocaleString('ko-KR') : '-');
  const pad2 = (n) => String(n).padStart(2, '0');

  /* ---------------- 날짜 · 분기 ---------------- */
  const DAY = 864e5;
  const toDate = (s) => {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  };
  const dstr = (d) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  const addDays = (d, n) => new Date(d.getTime() + n * DAY);
  const spanDays = (a, b) => Math.round((b - a) / DAY) + 1;

  // 적용 분기 → 산정기간(전전분기 마지막 월 15일 ~ 전분기 마지막 월 14일)
  function periodOf(year, q) {
    const map = {
      1: [[-1, 9, 15], [-1, 12, 14]],
      2: [[-1, 12, 15], [0, 3, 14]],
      3: [[0, 3, 15], [0, 6, 14]],
      4: [[0, 6, 15], [0, 9, 14]],
    };
    const [s, e] = map[q] || map[1];
    const start = new Date(Date.UTC(year + s[0], s[1] - 1, s[2]));
    const end = new Date(Date.UTC(year + e[0], e[1] - 1, e[2]));
    return { start, end, days: spanDays(start, end) };
  }

  // 적용 분기 자체의 기간(가산금액 산정용)
  function applyPeriodOf(year, q) {
    const start = new Date(Date.UTC(year, q * 3 - 3, 1));
    const end = new Date(Date.UTC(year, q * 3, 0));
    return { start, end, days: spanDays(start, end) };
  }

  function defaultQuarter() {
    const now = new Date();
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    for (let y = now.getFullYear(); y <= now.getFullYear() + 1; y++) {
      for (let q = 1; q <= 4; q++) {
        if (periodOf(y, q).end >= today) return { year: y, quarter: q };
      }
    }
    return { year: now.getFullYear() + 1, quarter: 1 };
  }

  /* ---------------- 기준 상수 ---------------- */
  const STORE_KEY = 'care-grade-v3';
  const LEGACY_KEY = 'care-grade-v1';

  const MONTH = {
    avg: { days: 30.42, hours: 174, label: '월평균 · 174시간' },
    '28': { days: 28, hours: 160, label: '28일 · 160시간' },
    '30': { days: 30, hours: 171, label: '30일 · 171시간' },
    '31': { days: 31, hours: 177, label: '31일 · 177시간' },
  };

  const GRADE_PCT = { 1: 60, 2: 50, 3: 35, 4: 20, 5: 0, 6: -50 };   // 간호 — 요-51 바.(4)
  const DOC_PCT = { 1: 13, 2: 5, 3: 0, 4: -50 };                     // 의사 — 요-51 마.(4)
  const RN_ADD = 2000;      // 간호사 2/3 이상 — 바.(5)
  const NEED_ADD = 1710;    // 필요인력 별도보상 — 아.(1)
  const PENALTY_18 = 15;    // 18:1 초과 감산 — 바.(4)(사)
  const DOC_FULL = 35;      // 의사등급 1·2등급 기준 35:1

  // 요-51 나.2) 제외 대상 + 실무에서 전담 인정이 부정되는 겸직 표기
  const DUTY_KEYS = ['소독', '멸균', '외래', '약제', '조제', '물리치료', '인공신장', '순환', '파견',
    '간호부장', '간호감독', '집중치료', '중환자실', '격리', '행정', '원무', '홍보', '임상실습', 'PRN', 'prn'];

  const PATTERNS = {
    custom: { label: '직접 입력', daily: null, days: null },
    day: { label: '주간 상근 (22일×8h)', daily: 8, days: 22 },
    night2: { label: '나이트 격일 (15일×10.67h)', daily: 10.67, days: 15 },
    night8: { label: '나이트 격일 8h (15일×8h)', daily: 8, days: 15 },
    nnoo: { label: 'N-N-O-O (15일×8h)', daily: 8, days: 15 },
    shift3: { label: '3교대 (21일×8h)', daily: 8, days: 21 },
    two12: { label: '2교대 12h (15일×12h)', daily: 12, days: 15 },
  };

  const DEPTS = ['내과', '외과', '신경과', '정신건강의학과', '재활의학과', '가정의학과', '신경외과', '기타 전문과목'];
  const JOBS = {
    pharmacist: '약사',
    mrm: '보건의료정보관리사(의무기록사)',
    xray: '방사선사',
    lab: '임상병리사',
    pt: '물리치료사',
    sw: '사회복지사',
  };
  const NEED_JOBS = ['mrm', 'xray', 'lab', 'pt', 'sw'];
  const FAC_OF = { pt: 'pt', lab: 'lab', xray: 'xray' };

  /* ---------------- 상태 ---------------- */
  const blankState = () => ({
    hospital: '',
    year: null,
    quarter: null,
    month: 'avg',
    bedFee: 22737,
    patients: { hi: 28, mi: 6, auto: 2, sanjae: 1, etc: 1 },
    nurses: [],
    doctors: [],
    staff: [],
    fac: { pt: true, lab: true, xray: true },
    tab: 'dash',
  });
  let state = blankState();
  let undoNurses = null;

  /* ---------------- 계산 기반 ---------------- */
  const patientTotal = () => {
    const p = state.patients || {};
    return numOf(p.hi) + numOf(p.mi) + numOf(p.auto) + numOf(p.sanjae) + numOf(p.etc);
  };

  function ctxOf() {
    const m = MONTH[state.month] || MONTH.avg;
    const period = periodOf(state.year, state.quarter);
    const ap = applyPeriodOf(state.year, state.quarter);
    return { ...m, weeks: m.days / 7, patients: patientTotal(), period, ap };
  }

  // 산정기간 중 재직비율 (입·퇴사일 미입력 = 1)
  function activeDays(hire, quit, period) {
    const h = toDate(hire);
    const q = toDate(quit);
    if (!h && !q) return period.days;
    const s = h && h > period.start ? h : period.start;
    const e = q && q < period.end ? q : period.end;
    if (e < s) return 0;
    return spanDays(s, e);
  }
  function activeRatio(hire, quit, period) {
    if (!hire && !quit) return 1;
    return activeDays(hire, quit, period) / period.days;
  }

  function fracByWeekly(h) {
    if (h >= 39.5) return 1;
    if (h >= 36) return 0.9;
    if (h >= 32) return 0.8;
    if (h >= 28) return 0.7;
    if (h >= 24) return 0.6;
    if (h >= 20) return 0.5;
    if (h >= 16) return 0.4;
    return 0;
  }

  function gradeFor(ratio) {
    if (!isFinite(ratio) || ratio <= 0) return null;
    if (ratio < 4.5) return 1;
    if (ratio < 5) return 2;
    if (ratio < 5.5) return 3;
    if (ratio < 6) return 4;
    if (ratio < 6.5) return 5;
    return 6;
  }

  const GRADE_MAX = { 1: 4.5, 2: 5, 3: 5.5, 4: 6, 5: 6.5 };

  function longLeaveLabel(v) {
    return { maternity: '분만·육아휴직', sick: '질병휴가 16일↑', other: '기타 장기휴가' }[v] || v;
  }

  /* ---------------- 간호인력 판정 ---------------- */
  function analyzeNurse(p, ctx) {
    const ratio = activeRatio(p.hire, p.quit, ctx.period);
    const effHours = ctx.hours * ratio;
    const daily = numOf(p.daily);
    const days = numOf(p.days);
    const leave = numOf(p.leave);
    const clock = numOf(p.clock);
    const contract = numOf(p.contractWeek) || 40;
    const plan = daily * (days + leave);
    const judged = clock > 0 ? Math.min(plan, clock) : plan;
    const weeksEff = Math.max(0.01, ctx.weeks * (ratio || 1));
    const weekly = judged / weeksEff;
    const shortfall = effHours - judged;

    const dutyHit = DUTY_KEYS.find((k) => String(p.duty || '').includes(k)) || '';
    const longLeave = p.longLeave || '';
    const maternitySub = /출산|분만|대체/.test(String(p.duty || ''));
    const clockGap = clock > 0 ? plan - clock : 0;

    const reasons = [];
    const fixes = [];
    let status = 'ok';

    if (ratio <= 0) {
      status = 'out';
      reasons.push('산정기간 내 재직 없음 — 입·퇴사일 확인');
      fixes.push('입·퇴사일을 다시 확인하거나 삭제');
    } else if (longLeave) {
      status = 'leave';
      reasons.push(`장기휴가(${longLeaveLabel(longLeave)}) — 산정 대상 제외`);
      fixes.push('대체 간호사 투입 시 월평균 40시간 이상 1인 인정(출산휴가 대체는 요-51 나.6))');
    } else if (dutyHit) {
      status = 'duty';
      reasons.push(`‘${dutyHit}’ 겸직 표기 — 전담 인정 불가`);
      fixes.push('근무표·업무분장에서 겸직 삭제, 전담 확인서 준비(주 2~3회 30분도 제외 판례)');
    } else if (judged <= 0) {
      status = 'short';
      reasons.push('근무 실적 없음');
      fixes.push('근무일수·시간을 입력했는지 확인');
    } else if (p.role === 'RN' && p.emp === 'part') {
      status = 'part';
      reasons.push(`단시간 계약 주 ${fmt(contract)}h — 월 ${fmt(judged)}h, 요-51 나.4) 단시간 구간 인정`);
      fixes.push('계약 시간을 주 40시간으로 올리면 1인 인정(0.1씩 상향)');
    } else if (judged < effHours - 3) {
      status = 'short';
      reasons.push(`실근무 ${fmt(judged)}h — 기준 ${fmt(effHours)}h에 ${fmt(shortfall)}h 부족`);
      fixes.push(daily > 0 ? `유급연차 ${Math.ceil(shortfall / daily)}일 추가 배치 또는 1일 근무시간 조정` : '근무일수·시간 조정');
    } else if (judged < effHours) {
      status = 'near';
      reasons.push(`실근무 ${fmt(judged)}h — 기준 ${fmt(effHours)}h까지 ${fmt(shortfall)}h 부족(경계)`);
      fixes.push(daily > 0 ? `유급연차 ${Math.max(1, Math.ceil(shortfall / daily))}일로 해소 가능` : '유급연차 1일 배치');
    }

    if (clock > 0 && Math.abs(clockGap) > Math.max(2, plan * 0.02)) {
      reasons.push(`3단 대조 불일치 — 근무표 ${fmt(plan)}h vs 출퇴근 ${fmt(clock)}h (${fmt(Math.abs(clockGap))}h 차)`);
      fixes.push('근무표·지문기록·급여대장을 같은 값으로 정리');
      if (status === 'ok') status = 'near';
    }

    let base = 0;
    const isRN = p.role === 'RN';
    if (ratio > 0 && !longLeave && !dutyHit && judged > 0) {
      if (isRN) {
        const cap = fracByWeekly(contract);
        base = Math.min(cap, fracByWeekly(weekly));
      } else if (p.emp === 'full') {
        base = judged >= effHours - 0.01 ? 1 : 0;
        if (!base) fixes.push('간호조무사는 부분 인정 규정이 없어 40시간 충족 필요');
      } else if (p.emp === 'temp') {
        base = judged >= effHours - 0.01 && weekly >= 39.5 ? 2 / 3 : 0;
        reasons.push(base
          ? '계약직 간호조무사 전일제 — 3인을 2인(0.667)으로 산정'
          : '계약직 간호조무사 40시간 미달 — 미인정');
        if (base) fixes.push('계약 3개월 이상·근로조건 서면명시(기간제법 제17조) 확인 — 요-51 나.3)·나.5) 단서');
        else fixes.push('주 40시간 충족 또는 정규직 전환');
      } else {
        base = 0;
        reasons.push('단시간 간호조무사 — 부분 인정 규정 없음');
        fixes.push('정규직 전환 또는 간호사 단시간 인력으로 대체');
      }
    }
    if (isRN && p.emp === 'temp' && base >= 1) {
      if (maternitySub) {
        reasons.push('출산휴가 대체 간호사 — 요-51 나.6) 월평균 40시간 이상 1인 산정');
      } else {
        reasons.push('계약직 간호사 전일제 — 요-51 나.5) 1인 산정');
        fixes.push('나.3) 계약 3개월 이상·근로조건 서면명시, 나.4) 단서 정규직 간호사 80% 비율 유지 확인');
      }
    }

    const recognized = base * ratio;
    return {
      ratio, empDays: activeDays(p.hire, p.quit, ctx.period),
      plan, judged, weekly, shortfall, effHours, status, dutyHit, longLeave, clock, clockGap,
      recognized, reasons, fixes,
    };
  }

  function nurseResultOf(people, ctx) {
    const rows = people.map((p) => ({ p, a: analyzeNurse(p, ctx) }));
    const sum = (fn) => rows.reduce((s, r) => s + fn(r), 0);
    // 신고 기준 = 명단 인원을 그대로 1인씩 (재직기간·실근무·겸직 검증 전)
    const claim = rows.filter((r) => r.a.ratio > 0).length;
    const real = sum((r) => r.a.recognized);
    const rnClaim = rows.filter((r) => r.p.role === 'RN' && r.a.ratio > 0).length;
    const rnReal = rows.filter((r) => r.p.role === 'RN').reduce((s, r) => s + r.a.recognized, 0);
    const pats = ctx.patients;
    const gClaim = claim > 0 ? gradeFor(pats / claim) : null;
    const gReal = real > 0 ? gradeFor(pats / real) : null;
    const penClaim = claim > 0 && pats / claim > 18;
    const penReal = real > 0 && pats / real > 18;
    const addClaim = claim > 0 && rnClaim / claim >= 2 / 3;
    const addReal = real > 0 && rnReal / real >= 2 / 3;
    return { rows, claim, real, rnClaim, rnReal, gClaim, gReal, penClaim, penReal, addClaim, addReal };
  }

  /* ---------------- 의사인력 판정 ---------------- */
  function analyzeDoctor(d, ctx) {
    const ratio = activeRatio(d.hire, d.quit, ctx.period);
    const wd = numOf(d.weekDays);
    const wh = numOf(d.weekHours);
    const full = wd >= 5 && wh >= 40;
    const half = wd >= 3 && wh >= 20;
    const notes = [];
    let base = 0;
    let status = 'ok';

    if (ratio <= 0) {
      status = 'out'; notes.push('산정기간 내 재직 없음');
    } else if (d.longLeave) {
      status = 'leave'; notes.push('분만휴가·16일 이상 장기부재 — 산정 제외(마.(2))');
    } else if (d.form === 'temp') {
      if (!d.contract3) { status = 'bad'; notes.push('기간제 3개월 미만 — 1인 인정 불가'); }
      else if (full) { base = 1; notes.push('기간제 전일제·3개월 이상 — 1인 인정'); }
      else if (half) { base = 0.5; status = 'part'; notes.push('기간제지만 주 3일·20시간 수준 — 0.5인'); }
      else { status = 'bad'; notes.push('주 3일·20시간 미달 — 미인정'); }
    } else if (d.form === 'part') {
      if (half) { base = 0.5; status = 'part'; notes.push('시간제·격일제 주 3일 이상 20시간 이상 — 0.5인'); }
      else { status = 'bad'; notes.push('주 3일 또는 주 20시간 미달 — 미인정'); }
    } else {
      if (full) { base = 1; }
      else if (half) {
        base = 0.5; status = 'near';
        notes.push(`상근 신고지만 주 ${fmt(wd)}일·${fmt(wh)}h — 주 5일·40시간 상응 미달로 0.5인 판정`);
      } else {
        status = 'bad'; notes.push('주 3일·20시간 미달 — 미인정');
      }
    }
    const recognized = base * ratio;
    return { ratio, empDays: activeDays(d.hire, d.quit, ctx.period), recognized, base, status, notes, spec: d.spec === 'specialist' };
  }

  function docGradeOf(ratio, specRatio, docCount) {
    if (!isFinite(ratio) || ratio <= 0 || !(docCount > 0)) return { grade: null, raw: null, applied: false };
    let raw;
    if (ratio <= DOC_FULL) raw = specRatio >= 0.5 ? 1 : 2;
    else if (ratio <= 40) raw = 3;
    else raw = 4;
    const applied = raw >= 3 || Math.round(docCount) >= 2;
    return { grade: applied ? raw : 3, raw, applied, ratio, specRatio };
  }

  function doctorResultOf(ctx) {
    const rows = state.doctors.map((d) => ({ d, a: analyzeDoctor(d, ctx) }));
    const claim = rows.filter((r) => r.a.ratio > 0).length;
    const real = rows.reduce((s, r) => s + r.a.recognized, 0);
    const specClaim = rows.filter((r) => r.d.spec === 'specialist' && r.a.ratio > 0).length;
    const specReal = rows.filter((r) => r.d.spec === 'specialist').reduce((s, r) => s + r.a.recognized, 0);
    const grade = docGradeOf(real > 0 ? ctx.patients / real : NaN, real > 0 ? specReal / real : 0, real);
    return { rows, claim, real, specClaim, specReal, grade };
  }

  /* ---------------- 필요인력 판정 ---------------- */
  function analyzeStaff(s, ctx) {
    const ratio = activeRatio(s.hire, s.quit, ctx.period);
    const hours = numOf(s.weekHours);
    const need = s.job === 'pharmacist' ? (ctx.patients < 200 ? 16 : 40) : 40;
    const ok = ratio > 0 && hours >= need;
    let status = 'ok';
    if (ratio <= 0) status = 'out';
    else if (!ok) status = 'bad';
    return { ratio, hours, need, ok, status };
  }

  function facilityOK(job) {
    const key = FAC_OF[job];
    if (!key) return true;
    return !!state.fac[key];
  }

  function staffResultOf(ctx) {
    const rows = state.staff.map((s) => ({ s, a: analyzeStaff(s, ctx) }));
    const pharm = rows.some((r) => r.s.job === 'pharmacist' && r.a.ok);
    const jobsHit = NEED_JOBS.filter((j) => rows.some((r) => r.s.job === j && r.a.ok && facilityOK(j)));
    const facilityBlocked = NEED_JOBS.filter((j) => rows.some((r) => r.s.job === j && r.a.ok) && !facilityOK(j));
    const eligible = pharm && jobsHit.length >= 4;
    const claimPharm = rows.some((r) => r.s.job === 'pharmacist' && r.a.ratio > 0);
    const claimJobs = NEED_JOBS.filter((j) => rows.some((r) => r.s.job === j && r.a.ratio > 0));
    const claimEligible = claimPharm && claimJobs.length >= 4;
    return { rows, pharm, jobsHit, facilityBlocked, eligible, claimEligible, claimPharm, claimJobs };
  }

  /* ---------------- 금액 ---------------- */
  function basisMoney(b) {
    const ctx = b.ctx;
    const nursePct = b.nurseG != null ? GRADE_PCT[b.nurseG] : 0;
    const docPct = b.docG != null ? DOC_PCT[b.docG] : 0;
    const penalty = b.penalty ? PENALTY_18 : 0;
    const rate = nursePct + docPct - penalty;
    const bed = numOf(state.bedFee);
    const dayPct = ctx.patients * bed * rate / 100;
    const dayFix = ctx.patients * ((b.rnAdd ? RN_ADD : 0) + (b.needAdd ? NEED_ADD : 0));
    const perDay = dayPct + dayFix;
    return {
      nurseG: b.nurseG, docG: b.docG, nursePct, docPct, penalty,
      rnAdd: !!b.rnAdd, needAdd: !!b.needAdd,
      rate, perDay, monthly: perDay * ctx.days, quarterly: perDay * ctx.ap.days,
    };
  }

  function realBasis(nr, dr, sr, ctx) {
    const g = nr.gReal;
    return basisMoney({
      ctx,
      nurseG: g,
      docG: dr.grade.grade,
      rnAdd: g != null && g <= 5 && nr.addReal,
      needAdd: sr.eligible,
      penalty: g != null && g <= 5 && nr.penReal,
    });
  }

  function ledger(ctx) {
    const nr = nurseResultOf(state.nurses, ctx);
    const dr = doctorResultOf(ctx);
    const sr = staffResultOf(ctx);
    const gNClaim = nr.claim > 0 ? gradeFor(ctx.patients / nr.claim) : null;
    const docClaim = docGradeOf(dr.claim > 0 ? ctx.patients / dr.claim : NaN, dr.claim > 0 ? dr.specClaim / dr.claim : 0, dr.claim);
    const claim = basisMoney({
      ctx, nurseG: gNClaim, docG: docClaim.grade,
      rnAdd: gNClaim != null && gNClaim <= 5 && nr.addClaim,
      needAdd: sr.claimEligible,
      penalty: gNClaim != null && gNClaim <= 5 && nr.penClaim,
    });
    const real = realBasis(nr, dr, sr, ctx);
    return { ctx, nr, dr, sr, gNClaim, docClaim, claim, real };
  }

  /* ---------------- 회복 시나리오 (What-if) ---------------- */
  function nurseFixesFor(people, ctx) {
    const out = [];
    people.forEach((p) => {
      const a = analyzeNurse(p, ctx);
      if (a.ratio <= 0) return;
      const who = p.name || '(이름 없음)';
      if (a.status === 'leave') {
        out.push({ pid: p.id, kind: 'sub', text: `${who} ${longLeaveLabel(p.longLeave)} → 대체 간호사 1명 투입`, why: '요-51 나.6) 대체 간호사 1인 인정' });
        return;
      }
      if (a.status === 'duty') {
        out.push({ pid: p.id, kind: 'duty', text: `${who} ‘${a.dutyHit}’ 겸직 해소·전담 전환`, why: '근무표·업무분장 정리로 1인 회복' });
        return;
      }
      if (p.role === 'RN' && p.emp === 'part') {
        out.push({ pid: p.id, kind: 'full', text: `${who} 단시간(주 ${fmt(numOf(p.contractWeek))}h) → 주 40시간 전환`, why: `인정 ${fmt(a.recognized, 2)}인 → 1.0인` });
        return;
      }
      const daily = numOf(p.daily) || 8;
      const gap = a.effHours - a.judged;
      if (gap > 0.5) {
        const days = Math.ceil(gap / daily);
        out.push({
          pid: p.id, kind: 'leave', days,
          text: `${who} 유급연차 ${days}일 추가 배치`,
          why: `${fmt(a.judged)}h → ${fmt(a.judged + days * daily)}h (기준 ${fmt(a.effHours)}h)`,
        });
        return;
      }
      if (p.role === 'AN' && p.emp !== 'full' && a.recognized < 0.999) {
        out.push({ pid: p.id, kind: 'full', text: `${who} 정규직 전환`, why: '단시간·계약직 조무사 부분 인정 없음' });
      }
    });
    return out;
  }

  function applyFixTo(people, fix) {
    const arr = people.map((p) => ({ ...p }));
    const p = arr.find((x) => x.id === fix.pid);
    if (!p) return arr;
    if (fix.kind === 'sub') {
      arr.push({
        id: uid('s'), name: '대체 간호사', role: 'RN', emp: 'temp', pattern: 'day',
        contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '출산휴가 대체(기간제)',
        longLeave: '', hire: '', quit: '',
      });
    } else if (fix.kind === 'duty') {
      p.duty = '전담(겸직 해소)';
    } else if (fix.kind === 'full') {
      p.emp = 'full'; p.contractWeek = 40; p.daily = 8; p.days = 22; p.pattern = 'day';
    } else if (fix.kind === 'leave') {
      p.leave = numOf(p.leave) + numOf(fix.days);
      p.pattern = 'custom';
    }
    return arr;
  }

  function scenarioMoney(people, ctx, dr, sr) {
    const nr = nurseResultOf(people, ctx);
    return { nr, money: realBasis(nr, dr, sr, ctx) };
  }

  function comboTarget(ctx, targetGrade, dr, sr) {
    let people = state.nurses.map((p) => ({ ...p }));
    const steps = [];
    let cur = nurseResultOf(people, ctx);
    for (let i = 0; i < 12; i++) {
      if (cur.gReal == null || cur.gReal <= targetGrade) break;
      const fixes = nurseFixesFor(people, ctx);
      let best = null;
      fixes.forEach((f) => {
        const np = applyFixTo(people, f);
        const nr = nurseResultOf(np, ctx);
        const gain = nr.real - cur.real;
        if (gain > 0.001 && (!best || gain > best.gain)) best = { f, np, nr, gain };
      });
      if (!best) break;
      people = best.np;
      steps.push(best.f);
      cur = best.nr;
    }
    const reached = cur.gReal != null && cur.gReal <= targetGrade;
    const money = realBasis(cur, dr, sr, ctx);
    return { steps, nr: cur, money, reached, people };
  }

  function otherHints(ctx, L) {
    const out = [];
    const bed = numOf(state.bedFee);
    const days = ctx.days;

    if (L.nr.penReal && L.nr.gReal != null && L.nr.gReal <= 5) {
      const need = ctx.patients / 18 - L.nr.rnReal;
      out.push({
        icon: '⚠️',
        text: `환자:간호사 ${fmt(ctx.patients / L.nr.rnReal, 1)}:1 — 간호사 <b>${fmt(Math.max(0.1, need), 1)}인</b> 추가 확보 시 18:1 감산(15%) 해제`,
        money: ctx.patients * bed * PENALTY_18 / 100 * days,
      });
    }
    if (L.dr.grade.raw != null && (L.dr.grade.raw === 1 || L.dr.grade.raw === 2) && !L.dr.grade.applied) {
      out.push({
        icon: '🩺',
        text: `의사 수 반올림 <b>${Math.round(L.dr.real)}인</b> — 의사 1명 추가로 ‘2인 이상’ 요건을 채우면 ${L.dr.grade.raw}등급 가산 적용`,
        money: ctx.patients * bed * (DOC_PCT[L.dr.grade.raw] || 0) / 100 * days,
      });
    }
    if (!L.sr.eligible) {
      const missing = NEED_JOBS.filter((j) => !L.sr.jobsHit.includes(j)).map((j) => JOBS[j]);
      out.push({
        icon: '🧪',
        text: `필요인력 4직종 미달${missing.length ? ` (부족: ${missing.slice(0, 3).join('·')}${missing.length > 3 ? ' 등' : ''})` : ''} — 충족 시 별도보상 1,710원/일`,
        money: ctx.patients * NEED_ADD * days,
      });
    }
    if (L.gNClaim != null && L.nr.gReal != null && L.gNClaim > L.nr.gReal && !L.nr.addReal && L.nr.gReal <= 5) {
      out.push({
        icon: '👩‍⚕️',
        text: `간호사 비율 <b>${fmt(L.nr.rnReal / L.nr.real * 100, 0)}%</b> — 2/3 이상이면 1일 2,000원 별도 가산`,
        money: ctx.patients * RN_ADD * days,
      });
    }
    return out;
  }

  /* ---------------- 샘플 데이터 ---------------- */
  function sampleData(ctx) {
    const hire30 = dstr(addDays(ctx.period.start, 30));
    const nurses = [
      { name: '김정숙', role: 'RN', emp: 'full', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '2병동 주간 전담', longLeave: '' },
      { name: '박미란', role: 'RN', emp: 'full', pattern: 'night2', contractWeek: 40, daily: 10.67, days: 15, leave: 0, clock: '', duty: '나이트 전담(격일)', longLeave: '' },
      { name: '이하늘', role: 'RN', emp: 'full', pattern: 'night2', contractWeek: 40, daily: 10.67, days: 15, leave: 2, clock: '', duty: '나이트 전담(격일) + 연차 2일', longLeave: '', hire: hire30 },
      { name: '윤세라', role: 'RN', emp: 'full', pattern: 'day', contractWeek: 40, daily: 8, days: 20, leave: 2, clock: '', duty: '1병동 주간 + 연차 2일', longLeave: '' },
      { name: '서보라', role: 'RN', emp: 'full', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: 165, duty: '2병동 주간 전담', longLeave: '' },
      { name: '한지민', role: 'RN', emp: 'part', pattern: 'custom', contractWeek: 24, daily: 6, days: 16, leave: 0, clock: '', duty: '오전 단시간(주 24시간)', longLeave: '' },
      { name: '오세훈', role: 'AN', emp: 'temp', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '1병동 간호보조(기간제)', longLeave: '' },
      { name: '최영수', role: 'AN', emp: 'full', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '2병동 간호보조', longLeave: '' },
      { name: '정소연', role: 'AN', emp: 'full', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '오전 소독실·멸균 업무 겸직', longLeave: '' },
      { name: '강대호', role: 'AN', emp: 'full', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '오후 외래 접수 지원', longLeave: '' },
      { name: '문경아', role: 'RN', emp: 'full', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '1병동 주간 전담', longLeave: 'maternity' },
      { name: '김보람', role: 'RN', emp: 'temp', pattern: 'day', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '문경아 분만휴가 대체(계약직)', longLeave: '' },
    ].map((p) => ({ id: uid(), hire: '', quit: '', ...p }));

    const doctors = [
      { name: '최현우', spec: 'specialist', dept: '내과', form: 'full', weekDays: 5, weekHours: 40, contract3: false, longLeave: false, hire: '', quit: '' },
      { name: '장민수', spec: 'general', dept: '내과', form: 'full', weekDays: 4, weekHours: 32, contract3: false, longLeave: false, hire: '', quit: '' },
      { name: '한수진', spec: 'specialist', dept: '재활의학과', form: 'part', weekDays: 3, weekHours: 24, contract3: false, longLeave: false, hire: '', quit: '' },
    ].map((d) => ({ id: uid('d'), ...d }));

    const staff = [
      { name: '이정미', job: 'pharmacist', weekHours: 20, hire: '', quit: '' },
      { name: '박상현', job: 'xray', weekHours: 40, hire: '', quit: '' },
      { name: '김유진', job: 'lab', weekHours: 40, hire: '', quit: '' },
      { name: '조은비', job: 'pt', weekHours: 40, hire: '', quit: '' },
      { name: '윤다솜', job: 'sw', weekHours: 40, hire: '', quit: '' },
    ].map((s) => ({ id: uid('s'), ...s }));

    return { nurses, doctors, staff };
  }

  /* ---------------- 렌더: 기준 칩 ---------------- */
  function syncChips(ctx) {
    const p = ctx.period;
    const deadline = new Date(Date.UTC(p.end.getUTCFullYear(), p.end.getUTCMonth(), 16));
    $('#chipPeriod').textContent = `${dstr(p.start)} ~ ${dstr(p.end)}`;
    $('#chipDays').textContent = p.days;
    $('#chipDeadline').textContent = `${p.end.getUTCFullYear()}-${pad2(p.end.getUTCMonth() + 1)}-16~20`;
    $('#chipApply').textContent = `${state.year}년 ${state.quarter}분기 (${ctx.ap.days}일)`;
    $('#chipHours').textContent = ctx.hours;
    $('#chipPatients').textContent = fmt(ctx.patients);
    void deadline;
  }

  /* ---------------- 렌더: 간호인력 ---------------- */
  const patternOptions = (cur) => Object.keys(PATTERNS)
    .map((k) => `<option value="${k}"${cur === k ? ' selected' : ''}>${PATTERNS[k].label}</option>`).join('');

  function nurseRowHTML(p) {
    return `<tr data-kind="nurse" data-id="${p.id}">
      <td class="c-name"><input data-f="name" value="${esc(p.name)}" placeholder="이름" autocomplete="off" /></td>
      <td><select data-f="role">
        <option value="RN"${p.role === 'RN' ? ' selected' : ''}>간호사</option>
        <option value="AN"${p.role === 'AN' ? ' selected' : ''}>간호조무사</option>
      </select></td>
      <td><select data-f="emp">
        <option value="full"${p.emp === 'full' ? ' selected' : ''}>정규직</option>
        <option value="temp"${p.emp === 'temp' ? ' selected' : ''}>기간제</option>
        <option value="part"${p.emp === 'part' ? ' selected' : ''}>단시간</option>
      </select></td>
      <td class="c-pattern"><select data-f="pattern">${patternOptions(p.pattern || 'custom')}</select></td>
      <td><input data-f="contractWeek" type="number" step="0.5" min="0" value="${esc(p.contractWeek)}" /></td>
      <td><input data-f="daily" type="number" step="0.01" min="0" value="${esc(p.daily)}" /></td>
      <td><input data-f="days" type="number" step="1" min="0" value="${esc(p.days)}" /></td>
      <td><input data-f="leave" type="number" step="1" min="0" value="${esc(p.leave)}" /></td>
      <td><input data-f="clock" type="number" step="0.1" min="0" value="${esc(p.clock)}" placeholder="선택" /></td>
      <td class="c-date"><input data-f="hire" type="date" value="${esc(p.hire || '')}" /></td>
      <td class="c-date"><input data-f="quit" type="date" value="${esc(p.quit || '')}" /></td>
      <td class="c-duty"><input data-f="duty" value="${esc(p.duty)}" placeholder="예) 소독실 겸직, 나이트 격일" /></td>
      <td><select data-f="longLeave">
        <option value=""${!p.longLeave ? ' selected' : ''}>없음</option>
        <option value="maternity"${p.longLeave === 'maternity' ? ' selected' : ''}>분만·육아</option>
        <option value="sick"${p.longLeave === 'sick' ? ' selected' : ''}>질병 16일↑</option>
        <option value="other"${p.longLeave === 'other' ? ' selected' : ''}>기타 장기</option>
      </select></td>
      <td class="c-status" data-cell="status"></td>
      <td class="c-del"><button class="del" data-del type="button" title="삭제" aria-label="${esc(p.name)} 삭제">✕</button></td>
    </tr>`;
  }

  function renderNurseRows() {
    $('#rosterBody').innerHTML = state.nurses.map(nurseRowHTML).join('');
    $('#emptyHint').classList.toggle('hide', state.nurses.length > 0);
    $('#countBadge').textContent = state.nurses.length + '명';
    $('#tabNurseCount').textContent = state.nurses.length;
    state.nurses.forEach(paintNurseRow);
  }

  function paintNurseRow(p) {
    const tr = document.querySelector(`tr[data-kind="nurse"][data-id="${p.id}"]`);
    if (!tr) return;
    const a = analyzeNurse(p, ctxOf());
    const cell = tr.querySelector('[data-cell="status"]');
    let cls, label;
    if (a.status === 'out') { cls = 'ex'; label = '재직 없음'; }
    else if (a.status === 'leave') { cls = 'ex'; label = '장기휴가 제외'; }
    else if (a.status === 'duty') { cls = 'bad'; label = '겸직 제외'; }
    else if (a.status === 'short') { cls = 'bad'; label = '시간 미달'; }
    else if (a.status === 'part') { cls = 'part'; label = '단시간 인정'; }
    else if (a.status === 'near') { cls = 'near'; label = '경계'; }
    else { cls = 'ok'; label = '충족'; }

    const recTxt = `${fmt(a.recognized, 2)}인`;
    const empTxt = a.ratio < 1 ? ` · 재직 ${a.empDays}일 ${fmt(a.ratio * 100, 0)}%` : '';
    cell.innerHTML = `<span class="st ${cls}">${label} · ${recTxt}</span>
      <span class="st-reason">${fmt(a.judged)}h / ${fmt(a.effHours)}h · 주 ${fmt(a.weekly)}h${empTxt}</span>`;

    tr.classList.toggle('risk', cls === 'bad');
    tr.classList.toggle('warn', cls === 'near' || cls === 'part');
  }

  function renderNurseResults(ctx) {
    const nr = nurseResultOf(state.nurses, ctx);
    const g1 = nr.gClaim;
    const g2 = nr.gReal;
    const rows = nr.rows;

    $('#g1').textContent = g1 ?? '—';
    $('#g2').textContent = g2 ?? '—';
    $('#c1').textContent = nr.claim ? `${fmt(nr.claim, 2)}인` : '—';
    $('#c2').textContent = nr.real ? `${fmt(nr.real, 2)}인` : '—';
    const r1 = nr.claim ? ctx.patients / nr.claim : NaN;
    const r2 = nr.real ? ctx.patients / nr.real : NaN;
    $('#r1').textContent = isFinite(r1) ? `${fmt(r1, 2)} : 1` : '—';
    $('#r2').textContent = isFinite(r2) ? `${fmt(r2, 2)} : 1` : '—';
    $('#p1').textContent = g1 ? pctLabel(GRADE_PCT[g1]) : '—';
    $('#p2').textContent = g2 ? pctLabel(GRADE_PCT[g2]) : '—';

    const real = document.querySelector('.grade-card.real');
    real.classList.remove('down', 'up');
    const delta = $('#deltaBadge');
    delta.classList.remove('down', 'same');
    if (g1 && g2) {
      if (g2 > g1) { delta.textContent = `▼ ${g1} → ${g2}등급`; delta.classList.add('down'); real.classList.add('down'); }
      else if (g2 < g1) { delta.textContent = `▲ ${g1} → ${g2}등급`; real.classList.add('up'); }
      else { delta.textContent = '= 유지'; delta.classList.add('same'); }
    } else {
      delta.textContent = '—';
    }

    const verdict = $('#verdict');
    verdict.classList.remove('ok');
    let html = '';
    if (!rows.length || ctx.patients <= 0) {
      html = '인력 명단과 입원환자 수를 입력하면 신고 등급과 실제 인정 등급을 비교합니다.';
      verdict.classList.remove('show');
    } else if (g1 && g2) {
      const dGrade = g2 - g1;
      if (dGrade > 0) {
        html = `⚠️ <b>신고 ${g1}등급 → 실제 ${g2}등급</b> — 리스크 인원을 빼면 <b>${dGrade}단계</b> 떨어집니다. ` +
          `인정 인원 ${fmt(nr.claim, 2)}명 → <b>${fmt(nr.real, 2)}명</b> (${fmt(nr.claim - nr.real, 2)}명분 소멸).`;
        const fee = numOf(state.bedFee);
        if (fee > 0) {
          const gapPct = (GRADE_PCT[g1] - GRADE_PCT[g2]) / 100;
          const money = ctx.patients * ctx.days * fee * gapPct;
          html += `<span class="money">가산율 ${GRADE_PCT[g1]}% → ${GRADE_PCT[g2]}% (${fmt(gapPct * 100, 0)}%p). 월 약 <b>${won(money)}원</b> 차이 — 소급 환수 시 분기 단위로 불어납니다.</span>`;
        }
      } else if (dGrade === 0) {
        const lost = nr.claim - nr.real;
        if (lost > 0.05) {
          html = `⚠️ 등급은 <b>${g1}등급 그대로</b>지만 인정 인원이 ${fmt(nr.claim, 2)}명 → <b>${fmt(nr.real, 2)}명</b>으로 ${fmt(lost, 2)}명분 줄었습니다. ` +
            `다만 신고 인원·등급이 근거와 다르면 그 자체가 부당청구 환수 사유가 됩니다.`;
        } else {
          verdict.classList.add('ok');
          html = `✅ 신고 ${g1}등급 = 실제 ${g2}등급 — 이번 명단에서는 등급 하락 요인이 없습니다. (인정 ${fmt(nr.real, 2)}명 / ${fmt(r2, 2)}:1)`;
        }
      } else {
        verdict.classList.add('ok');
        html = `✅ 실제 인정 등급이 ${g2}등급으로 더 높습니다 — 신고를 ${g2}등급 기준으로 다시 계산해 보세요.`;
      }
      verdict.classList.add('show');
    } else {
      html = '입원환자 수 또는 인정 인원이 0이라 등급을 계산할 수 없습니다.';
      verdict.classList.remove('show');
    }
    verdict.innerHTML = html;

    const side = $('#sideWarn');
    const notes = [];
    if (nr.real > 0 && ctx.patients / nr.rnReal > 18) {
      notes.push(`환자 ÷ 간호사 = ${fmt(ctx.patients / nr.rnReal, 1)}:1 — <b>18:1 초과</b>. 1~5등급이라도 입원료 15% 감산 대상입니다.`);
    }
    if (nr.real > 0) {
      const share = nr.rnReal / nr.real * 100;
      notes.push(share >= 66.67
        ? `간호사 비율 ${fmt(share, 0)}% — 1~5등급이면 <b>1일 2,000원</b> 별도 가산 대상`
        : `간호사 비율 ${fmt(share, 0)}% — 2/3 미만이라 1일 2,000원 가산 해당 없음`);
    }
    side.innerHTML = notes.join('<br />');
    side.classList.toggle('show', notes.length > 0);

    renderAlerts(rows, ctx);
    renderDetail(rows, ctx);
  }

  function pctLabel(p) {
    if (p > 0) return `+${p}%`;
    if (p < 0) return `${p}%`;
    return '가산 없음';
  }

  function renderAlerts(rows, ctx) {
    const ul = $('#alerts');
    if (!rows.length) {
      ul.innerHTML = '<li class="none">명단이 비어 있습니다. 인력을 추가하거나 샘플 데이터를 불러오면 경보가 표시됩니다.</li>';
      return;
    }
    const items = [];
    rows.forEach(({ p, a }) => {
      if (a.status === 'ok' && !a.reasons.length) return;
      const level = (a.status === 'duty' || a.status === 'short' || a.status === 'leave' || a.status === 'out') ? 'high'
        : (a.status === 'near' || a.status === 'part' ? 'mid' : 'low');
      const who = `${p.name || '(이름 없음)'} · ${p.role === 'RN' ? '간호사' : '간호조무사'}${p.emp === 'part' ? ' 단시간' : p.emp === 'temp' ? ' 기간제' : ''}`;
      const why = a.reasons.join(' / ') || '확인 필요';
      const fix = a.fixes[0] ? `<span class="fix">→ ${a.fixes[0]}</span>` : '';
      items.push({ level, html: `<li class="${level}"><span class="who">${who}</span><span class="why">${why}${fix}</span></li>` });
    });

    if (!items.length) {
      ul.innerHTML = '<li class="none">위험 인원이 없습니다. 명단 전체가 전담·시간 기준을 충족합니다.</li>';
      return;
    }
    const order = { high: 0, mid: 1, low: 2 };
    items.sort((x, y) => order[x.level] - order[y.level]);
    const counts = { high: 0, mid: 0, low: 0 };
    items.forEach((i) => counts[i.level]++);
    const head = `<li class="low"><span class="who">요약</span><span class="why">제외 위험 <b>${counts.high}명</b> · 경계 <b>${counts.mid}명</b> · 확인 <b>${counts.low}명</b> — 기준 ${ctx.hours}시간(월평균 주 40시간)</span></li>`;
    ul.innerHTML = head + items.map((i) => i.html).join('');
  }

  function renderDetail(rows, ctx) {
    const tb = $('#detailBody');
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="8" class="whycell">명단이 없습니다.</td></tr>';
      return;
    }
    tb.innerHTML = rows.map(({ p, a }) => {
      const recCls = a.recognized >= 0.999 ? 'one' : a.recognized > 0 ? 'part' : 'zero';
      const why = a.reasons.join(' · ') || '이상 없음';
      const fix = a.fixes[0] ? `<i>→ ${a.fixes[0]}</i>` : '';
      const emp = a.ratio < 1 ? `${a.empDays}일<br /><i>(${fmt(a.ratio * 100, 0)}%)</i>` : '전체';
      return `<tr>
        <td><b>${esc(p.name || '(이름 없음)')}</b><br /><i style="color:#71879a;font-size:11.5px">${p.role === 'RN' ? '간호사' : '간호조무사'} · ${p.emp === 'full' ? '정규직' : p.emp === 'temp' ? '기간제' : '단시간'}</i></td>
        <td class="h">${emp}</td>
        <td class="h">${fmt(a.plan)}h</td>
        <td class="h">${a.clock > 0 ? fmt(a.clock) + 'h' : '—'}</td>
        <td class="h">${fmt(a.judged)}h</td>
        <td class="h">${fmt(a.weekly)}h</td>
        <td class="h"><span class="${recCls}">${fmt(a.recognized, 2)}</span></td>
        <td class="whycell">${why}${fix}</td>
      </tr>`;
    }).join('');
  }

  /* ---------------- 렌더: 의사 ---------------- */
  function doctorRowHTML(d) {
    const deptOpts = DEPTS.map((x) => `<option value="${x}"${d.dept === x ? ' selected' : ''}>${x}</option>`).join('');
    return `<tr data-kind="doctor" data-id="${d.id}">
      <td class="c-name"><input data-f="name" value="${esc(d.name)}" placeholder="의사명" /></td>
      <td><select data-f="spec">
        <option value="specialist"${d.spec === 'specialist' ? ' selected' : ''}>전문의</option>
        <option value="general"${d.spec === 'general' ? ' selected' : ''}>일반의</option>
      </select></td>
      <td><select data-f="dept"${d.spec === 'general' ? ' disabled' : ''}>${deptOpts}</select></td>
      <td><select data-f="form">
        <option value="full"${d.form === 'full' ? ' selected' : ''}>상근(전일제)</option>
        <option value="part"${d.form === 'part' ? ' selected' : ''}>시간제·격일제</option>
        <option value="temp"${d.form === 'temp' ? ' selected' : ''}>기간제</option>
      </select></td>
      <td><input data-f="weekDays" type="number" step="0.5" min="0" value="${esc(d.weekDays)}" /></td>
      <td><input data-f="weekHours" type="number" step="0.5" min="0" value="${esc(d.weekHours)}" /></td>
      <td class="c-check"><input data-f="contract3" type="checkbox"${d.contract3 ? ' checked' : ''} title="기간제 3개월 이상 고용계약" /></td>
      <td class="c-check"><input data-f="longLeave" type="checkbox"${d.longLeave ? ' checked' : ''} title="분만휴가·16일 이상 장기부재" /></td>
      <td class="c-date"><input data-f="hire" type="date" value="${esc(d.hire || '')}" /></td>
      <td class="c-date"><input data-f="quit" type="date" value="${esc(d.quit || '')}" /></td>
      <td class="c-status" data-cell="status"></td>
      <td class="c-del"><button class="del" data-del type="button" title="삭제">✕</button></td>
    </tr>`;
  }

  function renderDoctorRows() {
    $('#docBody').innerHTML = state.doctors.map(doctorRowHTML).join('');
    $('#docEmpty').classList.toggle('hide', state.doctors.length > 0);
    $('#docCountBadge').textContent = state.doctors.length + '명';
    $('#tabDocCount').textContent = state.doctors.length;
    state.doctors.forEach(paintDoctorRow);
  }

  function paintDoctorRow(d) {
    const tr = document.querySelector(`tr[data-kind="doctor"][data-id="${d.id}"]`);
    if (!tr) return;
    const a = analyzeDoctor(d, ctxOf());
    const cell = tr.querySelector('[data-cell="status"]');
    let cls = 'ok';
    let label = '상근';
    if (a.status === 'out') { cls = 'ex'; label = '재직 없음'; }
    else if (a.status === 'leave') { cls = 'ex'; label = '장기부재 제외'; }
    else if (a.status === 'bad') { cls = 'bad'; label = '미인정'; }
    else if (a.status === 'near') { cls = 'near'; label = '상근 미달'; }
    else if (a.status === 'part') { cls = 'part'; label = '시간제'; }
    const empTxt = a.ratio < 1 ? ` · 재직 ${a.empDays}일` : '';
    cell.innerHTML = `<span class="st ${cls}">${label} · ${fmt(a.recognized, 2)}인</span>
      <span class="st-reason">${a.spec ? '전문의' : '일반의'}${empTxt}</span>`;
    tr.classList.toggle('risk', cls === 'bad');
    tr.classList.toggle('warn', cls === 'near' || cls === 'part');
  }

  /* ---------------- 렌더: 기타 필요인력 ---------------- */
  function staffRowHTML(s) {
    const opts = Object.keys(JOBS).map((k) => `<option value="${k}"${s.job === k ? ' selected' : ''}>${JOBS[k]}</option>`).join('');
    return `<tr data-kind="staff" data-id="${s.id}">
      <td class="c-name"><input data-f="name" value="${esc(s.name)}" placeholder="이름" /></td>
      <td><select data-f="job">${opts}</select></td>
      <td><input data-f="weekHours" type="number" step="0.5" min="0" value="${esc(s.weekHours)}" /></td>
      <td class="c-date"><input data-f="hire" type="date" value="${esc(s.hire || '')}" /></td>
      <td class="c-date"><input data-f="quit" type="date" value="${esc(s.quit || '')}" /></td>
      <td class="c-status" data-cell="status"></td>
      <td class="c-del"><button class="del" data-del type="button" title="삭제">✕</button></td>
    </tr>`;
  }

  function renderStaffRows() {
    $('#staffBody').innerHTML = state.staff.map(staffRowHTML).join('');
    $('#staffEmpty').classList.toggle('hide', state.staff.length > 0);
    $('#staffCountBadge').textContent = state.staff.length + '명';
    $('#tabStaffCount').textContent = state.staff.length;
    state.staff.forEach(paintStaffRow);
  }

  function paintStaffRow(s) {
    const tr = document.querySelector(`tr[data-kind="staff"][data-id="${s.id}"]`);
    if (!tr) return;
    const a = analyzeStaff(s, ctxOf());
    const cell = tr.querySelector('[data-cell="status"]');
    let cls = 'ok';
    let label = '상근';
    if (a.status === 'out') { cls = 'ex'; label = '재직 없음'; }
    else if (a.status === 'bad') { cls = 'bad'; label = '비상근'; }
    const needTxt = s.job === 'pharmacist' ? `기준 주 ${a.need}h` : '기준 주 40h';
    cell.innerHTML = `<span class="st ${cls}">${label} · ${fmt(a.ratio * 100, 0)}%</span>
      <span class="st-reason">주 ${fmt(a.hours)}h · ${needTxt}</span>`;
    tr.classList.toggle('risk', cls === 'bad');
  }

  /* ---------------- 렌더: 결과 요약 ---------------- */
  function renderDoctorResults(ctx) {
    const dr = doctorResultOf(ctx);
    const g = dr.grade;
    $('#docRatio').textContent = dr.real > 0 ? `${fmt(ctx.patients / dr.real, 1)} : 1` : '—';
    $('#docCountReal').textContent = dr.real > 0 ? `${fmt(dr.real, 2)}인` : '—';
    $('#docSpecRatio').textContent = dr.real > 0 ? `${fmt(dr.specReal / dr.real * 100, 0)}%` : '—';
    $('#docGrade').textContent = g.grade ? `${g.grade}등급` : '—';
    $('#docPct').textContent = g.grade ? pctLabel(DOC_PCT[g.grade]) : '—';
    const pct = g.grade ? DOC_PCT[g.grade] : 0;
    const money = ctx.patients * numOf(state.bedFee) * pct / 100 * ctx.days;
    $('#docMoneyMonth').textContent = !g.grade ? '—'
      : pct === 0 ? '가산 없음'
        : `${pct > 0 ? '+' : ''}${won(money)}원`;

    const notes = [];
    if (!state.doctors.length) notes.push('의사 명단이 없습니다 — 의사 가산은 0으로 계산됩니다.');
    if (g.grade && (g.raw === 1 || g.raw === 2) && !g.applied) {
      notes.push(`⚠️ 의사 수가 반올림 <b>${Math.round(dr.real)}인</b>이라 1·2등급 가산을 적용할 수 없습니다(2인 이상 요건). 3등급(가산 없음)으로 계산했습니다.`);
    }
    if (g.grade === 4) notes.push('⚠️ 40:1 초과 — 입원료 50% 감산. 의사 확보가 시급합니다.');
    if (g.grade && g.raw === 2) notes.push('전문의 비율이 50% 미만이라 2등급(+5%)입니다 — 전문의 1명 확보 시 1등급(+13%)이 됩니다.');
    if (g.grade === 1) notes.push('✅ 35:1 이하 + 전문의 50% 이상 — 1등급(+13%).');
    $('#docNote').innerHTML = notes.join('<br />') || '입력값 기준 특이사항이 없습니다.';
    $('#docNote').classList.toggle('show', notes.length > 0);
  }

  function renderStaffResults(ctx) {
    const sr = staffResultOf(ctx);
    $('#needPharm').textContent = sr.pharm ? '충족' : (state.staff.some((s) => s.job === 'pharmacist') ? '미달' : '없음');
    $('#needJobs').textContent = `${sr.jobsHit.length} / 5 직종`;
    $('#needEligible').textContent = sr.eligible ? '적용' : '미적용';
    $('#needPerDay').textContent = sr.eligible ? `${won(NEED_ADD)}원` : '—';
    const money = sr.eligible ? ctx.patients * NEED_ADD * ctx.days : 0;
    $('#needMoneyMonth').textContent = sr.eligible ? `${won(money)}원` : '—';

    const notes = [];
    if (!sr.pharm) notes.push('약사 상근 요건 미충족 — 필요인력 보상 전체가 적용되지 않습니다.');
    if (sr.jobsHit.length < 4) {
      const missing = NEED_JOBS.filter((j) => !sr.jobsHit.includes(j)).map((j) => JOBS[j]);
      notes.push(`상근 직종 ${sr.jobsHit.length}개 — 4개 이상이어야 합니다. 부족: <b>${missing.slice(0, 3).join('·')}${missing.length > 3 ? ' 등' : ''}</b>`);
    }
    if (sr.facilityBlocked.length) {
      notes.push(`시설·장비 미충족: <b>${sr.facilityBlocked.map((j) => JOBS[j]).join('·')}</b> — 해당 직종은 직종 수에 포함되지 않습니다.`);
    }
    if (sr.eligible) notes.push(`✅ 필요인력 요건 충족 — 입원환자 1명당 1일 1,710원 별도 산정.`);
    $('#needNote').innerHTML = notes.join('<br />');
    $('#needNote').classList.toggle('show', notes.length > 0);
  }

  /* ---------------- 렌더: 환자 ---------------- */
  const PT_FIELDS = { ptHi: 'hi', ptMi: 'mi', ptAuto: 'auto', ptSanjae: 'sanjae', ptEtc: 'etc' };
  const PT_LABEL = { hi: '건강보험', mi: '의료급여', auto: '자동차', sanjae: '산재', etc: '기타' };

  function renderPatientsView(ctx) {
    const total = ctx.patients;
    $('#ptTotal').textContent = fmt(total);
    const parts = Object.keys(PT_LABEL).map((k) => ({ k, v: numOf(state.patients[k]) }));
    const rn = total > 0 ? ctx.patients / Math.max(0.001, nurseResultOf(state.nurses, ctx).rnReal || 0.001) : NaN;
    $('#ptTotalSub').textContent = total > 0
      ? `간호인력 ${fmt(nurseResultOf(state.nurses, ctx).real, 2)}인 · 환자:간호사 ${isFinite(rn) ? fmt(rn, 1) + ':1' : '—'}`
      : '환자 수를 입력하면 등급이 계산됩니다.';
    $('#ptBars').innerHTML = parts.map(({ k, v }) => {
      const pct = total > 0 ? v / total * 100 : 0;
      return `<div class="pt-bar"><span class="pb-k">${PT_LABEL[k]}</span>
        <span class="pb-track"><i style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i></span>
        <b>${fmt(v)}</b><span class="pb-p">${fmt(pct, 0)}%</span></div>`;
    }).join('');
  }

  /* ---------------- 렌더: 대시보드 ---------------- */
  function renderDashboard(ctx) {
    const L = ledger(ctx);
    const { nr, dr, sr } = L;

    $('#kPat').textContent = `${fmt(ctx.patients)}명`;
    $('#kNurse').textContent = `${fmt(nr.real, 2)}인`;
    $('#kNurseRatio').textContent = nr.real > 0 ? `환자 ${fmt(ctx.patients / nr.real, 2)}:1 · ${nr.gReal}등급` : '명단 없음';
    $('#kDoc').textContent = `${fmt(dr.real, 2)}인`;
    $('#kDocRatio').textContent = dr.real > 0 ? `환자 ${fmt(ctx.patients / dr.real, 1)}:1 · ${dr.grade.grade}등급` : '명단 없음';
    $('#kNeed').textContent = sr.eligible ? '충족' : '미적용';
    $('#kNeedJobs').textContent = `상근 직종 ${sr.jobsHit.length}/5 · 약사 ${sr.pharm ? 'O' : 'X'}`;

    const gCell = (g, pct) => (g ? `${g}등급 <i>(${pctLabel(pct)})</i>` : '—');
    const row = (label, a, b, diff, cls) => `<tr><th>${label}</th><td>${a}</td><td>${b}</td><td class="${cls || ''}">${diff}</td></tr>`;

    const pctDiff = (a, b) => {
      const d = a - b;
      if (!d) return '0%p';
      return `${d > 0 ? '−' : '+'}${fmt(Math.abs(d), 0)}%p`;
    };

    const rows = [];
    rows.push(row('간호등급', gCell(L.gNClaim, GRADE_PCT[L.gNClaim] ?? 0), gCell(nr.gReal, GRADE_PCT[nr.gReal] ?? 0),
      (L.gNClaim && nr.gReal) ? pctDiff(GRADE_PCT[L.gNClaim], GRADE_PCT[nr.gReal]) : '—', (L.gNClaim && nr.gReal && L.gNClaim < nr.gReal) ? 'dn' : ''));
    rows.push(row('의사등급', gCell(L.docClaim.grade, DOC_PCT[L.docClaim.grade] ?? 0), gCell(dr.grade.grade, DOC_PCT[dr.grade.grade] ?? 0),
      (L.docClaim.grade && dr.grade.grade) ? pctDiff(DOC_PCT[L.docClaim.grade], DOC_PCT[dr.grade.grade]) : '—', (L.docClaim.grade && dr.grade.grade && DOC_PCT[L.docClaim.grade] > DOC_PCT[dr.grade.grade]) ? 'dn' : ''));
    rows.push(row('간호사 2/3 가산', L.claim.rnAdd ? `+${won(RN_ADD)}원/일` : '미적용', L.real.rnAdd ? `+${won(RN_ADD)}원/일` : '미적용',
      L.claim.rnAdd === L.real.rnAdd ? '동일' : (L.real.rnAdd ? '회복' : '상실'), (!L.real.rnAdd && L.claim.rnAdd) ? 'dn' : ''));
    rows.push(row('필요인력 보상', L.claim.needAdd ? `+${won(NEED_ADD)}원/일` : '미적용', L.real.needAdd ? `+${won(NEED_ADD)}원/일` : '미적용',
      L.claim.needAdd === L.real.needAdd ? '동일' : (L.real.needAdd ? '회복' : '상실'), (!L.real.needAdd && L.claim.needAdd) ? 'dn' : ''));
    rows.push(row('18:1 감산', L.claim.penalty ? '−15%' : '—', L.real.penalty ? '−15%' : '—',
      L.claim.penalty === L.real.penalty ? '동일' : (L.real.penalty ? '추가' : '해제'), L.real.penalty ? 'dn' : ''));
    rows.push(row('<b>합계 가산율</b>', `<b>${rateLabel(L.claim.rate)}</b>`, `<b>${rateLabel(L.real.rate)}</b>`,
      pctDiff(L.claim.rate, L.real.rate), (L.claim.rate > L.real.rate) ? 'dn' : ''));
    $('#dashBody').innerHTML = rows.join('');

    const foot = [
      row('월 가산액', won(L.claim.monthly) + '원', won(L.real.monthly) + '원', (L.claim.monthly - L.real.monthly) > 0 ? `−${won(L.claim.monthly - L.real.monthly)}원` : '—', 'dn'),
      row('분기 가산액', won(L.claim.quarterly) + '원', won(L.real.quarterly) + '원', (L.claim.quarterly - L.real.quarterly) > 0 ? `−${won(L.claim.quarterly - L.real.quarterly)}원` : '—', 'dn'),
    ];
    $('#dashFoot').innerHTML = foot.join('');

    $('#mRealMonth').textContent = won(L.real.monthly) + '원';
    $('#mRealQuarter').textContent = won(L.real.quarterly) + '원';
    const loss = L.claim.monthly - L.real.monthly;
    $('#mDiff').textContent = (loss > 0 ? '-' : loss < 0 ? '+' : '') + won(Math.abs(loss)) + '원';
    $('#mDiffBox').classList.toggle('ok', loss <= 0);
    $('#moneyNote').textContent = `${fmt(ctx.patients)}명 × ${ctx.days}일(기준 월) × ${won(numOf(state.bedFee))}원 기준 · ` +
      `분기는 적용 분기 ${ctx.ap.days}일 기준 · 질지원금·입원기간 감액은 포함하지 않습니다.`;

    renderWhatIf(ctx, L);
  }

  function rateLabel(rate) {
    if (!isFinite(rate) || !rate) return '0%';
    return `${rate > 0 ? '+' : ''}${fmt(rate, 1)}%`;
  }

  function renderWhatIf(ctx, L) {
    const box = $('#whatif');
    const baseNr = L.nr;
    const baseMoney = L.real;

    if (!state.nurses.length) {
      box.innerHTML = '<p class="empty">간호인력 명단이 없습니다. 샘플 데이터를 불러오면 회복 시나리오가 계산됩니다.</p>';
      renderUndo();
      return;
    }

    const header = `<div class="whatif-now">
      <span>현재 실제 인정</span>
      <b>${baseNr.gReal ?? '—'}등급</b>
      <span>${baseNr.real ? fmt(ctx.patients / baseNr.real, 2) + ':1' : '—'}</span>
      <span>월 ${won(baseMoney.monthly)}원</span>
    </div>`;

    const curG = baseNr.gReal;
    const hints = otherHints(ctx, L);
    const hintHTML = hints.length
      ? `<div class="hint-block"><h4>다른 축에서 회복할 수 있는 것</h4><ul>${hints.map((h) => `<li><span>${h.icon}</span><div>${h.text}${h.money > 0 ? `<i>월 약 +${won(h.money)}원</i>` : ''}</div></li>`).join('')}</ul></div>`
      : '';

    if (!curG) {
      box.innerHTML = header + '<div class="note-box show">입원환자 수(또는 인정 인원)가 0이라 등급을 계산할 수 없습니다. ‘입원환자’ 탭에서 환자 수를 입력하세요.</div>' + hintHTML;
      renderUndo();
      return;
    }
    if (curG === 1) {
      box.innerHTML = header + '<div class="note-box show">✅ 이미 1등급(최고 등급)입니다 — 유지 관리가 목표입니다. 겸직·실근무 미달 인원이 생기면 곧바로 등급이 떨어집니다.</div>' + hintHTML;
      renderUndo();
      return;
    }

    const singles = nurseFixesFor(state.nurses, ctx).map((f) => {
      const np = applyFixTo(state.nurses, f);
      const nr = nurseResultOf(np, ctx);
      const money = realBasis(nr, L.dr, L.sr, ctx);
      return { fix: f, nr, money, gain: money.monthly - baseMoney.monthly };
    }).filter((x) => x.nr.real > baseNr.real + 0.001);
    singles.sort((a, b) => b.gain - a.gain || b.nr.real - a.nr.real);

    const combos = [];
    const targets = [];
    if (curG > 2) targets.push(curG - 1);
    targets.push(1);
    targets.forEach((t) => {
      const c = comboTarget(ctx, t, L.dr, L.sr);
      if (!c.steps.length || !c.reached) return;
      const sig = c.steps.map((s) => s.pid + ':' + s.kind + ':' + (s.days || 0)).join('|');
      if (combos.some((x) => x.sig === sig)) return;
      combos.push({ ...c, target: t, sig });
    });
    combos.sort((a, b) => (a.target - b.target) || (a.steps.length - b.steps.length));

    const cards = [];
    const seen = new Set();
    const sigOf = (steps) => steps.map((s) => s.pid + ':' + s.kind + ':' + (s.days || 0)).sort().join('|');
    const pushCard = (steps, opts) => {
      const sig = sigOf(steps);
      if (seen.has(sig)) return;
      seen.add(sig);
      cards.push(scenarioHTML({ ...opts, steps }));
    };

    combos.filter((c) => c.target === 1).slice(0, 1).forEach((c) => {
      pushCard(c.steps, {
        title: c.steps.length > 1 ? `한 번에 회복 — 1등급까지 (${c.steps.length}건 조치)` : '1건 조치로 1등급 회복',
        beforeG: curG, afterG: c.nr.gReal,
        beforeR: ctx.patients / (baseNr.real || NaN), afterR: ctx.patients / (c.nr.real || NaN),
        beforeN: baseNr.real, afterN: c.nr.real,
        gain: c.money.monthly - baseMoney.monthly, best: true,
      });
    });
    const nextCombo = combos.find((c) => c.target !== 1 || !combos.some((x) => x.target === 1));
    if (nextCombo) {
      pushCard(nextCombo.steps, {
        title: `한 단계 회복 — ${nextCombo.target}등급까지 (${nextCombo.steps.length}건 조치)`,
        beforeG: curG, afterG: nextCombo.nr.gReal,
        beforeR: ctx.patients / (baseNr.real || NaN), afterR: ctx.patients / (nextCombo.nr.real || NaN),
        beforeN: baseNr.real, afterN: nextCombo.nr.real,
        gain: nextCombo.money.monthly - baseMoney.monthly,
      });
    }
    const seenSigs = new Set();
    singles.filter((s) => !seenSigs.has(sigOf([s.fix]))).slice(0, 3).forEach((s, i) => {
      seenSigs.add(sigOf([s.fix]));
      pushCard([s.fix], {
        title: `개별 조치 대안 ${i + 1}`,
        beforeG: curG, afterG: s.nr.gReal,
        beforeR: ctx.patients / (baseNr.real || NaN), afterR: ctx.patients / (s.nr.real || NaN),
        beforeN: baseNr.real, afterN: s.nr.real,
        gain: s.gain,
      });
    });

    let empty = '';
    if (!cards.length) {
      const need = (g) => ctx.patients / GRADE_MAX[g];
      const lines = [];
      lines.push(`${curG - 1}등급까지 인정 <b>${fmt(need(curG - 1), 2)}인</b> 필요 (현재 ${fmt(baseNr.real, 2)}인 → ${fmt(Math.max(0, need(curG - 1) - baseNr.real), 2)}인 부족)`);
      lines.push(`1등급까지 인정 <b>${fmt(need(1), 2)}인</b> 필요 (현재 ${fmt(baseNr.real, 2)}인)`);
      empty = `<div class="note-box show">명단 안에서 시간·겸직을 고쳐 회복할 수 있는 인원이 없습니다. 신규 채용이 필요합니다.<br />${lines.join('<br />')}</div>`;
    }

    box.innerHTML = header + (cards.length ? `<div class="sc-list">${cards.join('')}</div>` : empty) + hintHTML;
    renderUndo();
  }

  function scenarioHTML(s) {
    const stepsHtml = s.steps.map((x) => `<li>${esc(x.text)}${x.why ? ` <i>— ${esc(x.why)}</i>` : ''}</li>`).join('');
    const gradeTxt = (s.beforeG && s.afterG)
      ? `${s.beforeG}등급 → <b class="${s.afterG < s.beforeG ? 'up' : ''}">${s.afterG}등급</b>`
      : '—';
    const ratioTxt = (isFinite(s.beforeR) && isFinite(s.afterR)) ? `${fmt(s.beforeR, 2)}:1 → <b>${fmt(s.afterR, 2)}:1</b>` : '';
    const nDelta = (s.afterN || 0) - (s.beforeN || 0);
    const nTxt = nDelta > 0.001 ? `인정 +${fmt(nDelta, 2)}인` : '';
    const gainTxt = s.gain > 0
      ? `월 <b class="up">+${won(s.gain)}원</b>`
      : (nTxt ? `${nTxt} · 등급 유지` : '금액 변화 없음');
    const data = esc(JSON.stringify(s.steps.map((x) => ({ pid: x.pid, kind: x.kind, days: x.days || 0 }))));
    return `<article class="scenario${s.best ? ' best' : ''}">
      <div class="sc-head"><b>${s.title}</b><span class="sc-tag">${gradeTxt}</span></div>
      <ul class="sc-steps">${stepsHtml}</ul>
      <div class="sc-foot">
        <span>${ratioTxt}${ratioTxt ? ' · ' : ''}${gainTxt}</span>
        <button class="btn primary small whatif-apply" type="button" data-fix="${data}">▶ 시뮬레이션 적용</button>
      </div>
    </article>`;
  }

  function renderUndo() {
    const wrap = $('#undoWrap');
    if (!undoNurses) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = `<button class="btn ghost small" id="undoBtn" type="button">↩ 방금 적용한 시뮬레이션 되돌리기</button>`;
  }

  /* ---------------- 탭 ---------------- */
  function setTab(tab) {
    state.tab = tab;
    $$('.tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    $$('.panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + tab));
  }

  /* ---------------- 저장 ---------------- */
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function restore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && Array.isArray(s.nurses)) {
          state = { ...blankState(), ...s };
          state.patients = { ...blankState().patients, ...(s.patients || {}) };
          state.fac = { ...blankState().fac, ...(s.fac || {}) };
          return true;
        }
      }
      const old = localStorage.getItem(LEGACY_KEY);
      if (old) {
        const s = JSON.parse(old);
        if (s && Array.isArray(s.people)) {
          state.hospital = s.hospital || '';
          state.month = s.month || 'avg';
          state.bedFee = s.bedFee || 22737;
          state.patients = { hi: numOf(s.patients) || 0, mi: 0, auto: 0, sanjae: 0, etc: 0 };
          state.nurses = s.people.map((p) => ({
            id: p.id || uid(),
            name: p.name || '', role: p.role || 'RN', emp: p.emp || 'full', pattern: 'custom',
            contractWeek: p.contractWeek ?? 40, daily: p.daily ?? 8, days: p.days ?? 22,
            leave: p.leave ?? 0, clock: p.clock ?? '', duty: p.duty || '', longLeave: p.longLeave || '',
            hire: '', quit: '',
          }));
          return true;
        }
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function syncControls() {
    const dq = defaultQuarter();
    if (!state.year) state.year = dq.year;
    if (!state.quarter) state.quarter = dq.quarter;

    $('#hospital').value = state.hospital;
    $('#applyYear').value = String(state.year);
    $('#applyQuarter').value = String(state.quarter);
    $('#month').value = state.month;
    $('#bedFee').value = state.bedFee;

    const pm = { ptHi: 'hi', ptMi: 'mi', ptAuto: 'auto', ptSanjae: 'sanjae', ptEtc: 'etc' };
    Object.keys(pm).forEach((id) => { $('#' + id).value = numOf(state.patients[pm[id]]) || 0; });

    $('#facPT').checked = !!state.fac.pt;
    $('#facLab').checked = !!state.fac.lab;
    $('#facXray').checked = !!state.fac.xray;
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2400);
  }

  function repaintAll() {
    state.nurses.forEach(paintNurseRow);
    state.doctors.forEach(paintDoctorRow);
    state.staff.forEach(paintStaffRow);
  }

  function renderAll() {
    const ctx = ctxOf();
    syncChips(ctx);
    repaintAll();
    renderNurseResults(ctx);
    renderDoctorResults(ctx);
    renderStaffResults(ctx);
    renderPatientsView(ctx);
    renderDashboard(ctx);
    $('#tabNurseCount').textContent = state.nurses.length;
    $('#tabDocCount').textContent = state.doctors.length;
    $('#tabStaffCount').textContent = state.staff.length;
  }

  /* ---------------- 이벤트 ---------------- */
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'hospital') { state.hospital = el.value; save(); return; }
    if (el.id === 'bedFee') { state.bedFee = el.value; save(); renderAll(); return; }
    if (PT_FIELDS[el.id]) { state.patients[PT_FIELDS[el.id]] = el.value; save(); renderAll(); return; }

    const tr = el.closest('tr[data-kind]');
    if (!tr) return;
    const kind = tr.dataset.kind;
    const f = el.dataset.f;
    if (!f) return;
    const list = kind === 'nurse' ? state.nurses : kind === 'doctor' ? state.doctors : state.staff;
    const item = list.find((x) => x.id === tr.dataset.id);
    if (!item) return;

    item[f] = el.type === 'checkbox' ? el.checked : el.value;

    if (kind === 'nurse' && (f === 'daily' || f === 'days') && item.pattern !== 'custom') {
      item.pattern = 'custom';
      const sel = tr.querySelector('[data-f="pattern"]');
      if (sel) sel.value = 'custom';
    }
    if (kind === 'doctor' && f === 'spec') {
      const dept = tr.querySelector('[data-f="dept"]');
      if (dept) dept.disabled = item.spec === 'general';
    }
    save();
    if (kind === 'nurse') paintNurseRow(item);
    if (kind === 'doctor') paintDoctorRow(item);
    if (kind === 'staff') paintStaffRow(item);
    renderAll();
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'applyYear') { state.year = +el.value; save(); renderAll(); return; }
    if (el.id === 'applyQuarter') { state.quarter = +el.value; save(); renderAll(); return; }
    if (el.id === 'month') { state.month = el.value; save(); renderAll(); return; }
    if (el.id === 'facPT' || el.id === 'facLab' || el.id === 'facXray') {
      if (el.id === 'facPT') state.fac.pt = el.checked;
      if (el.id === 'facLab') state.fac.lab = el.checked;
      if (el.id === 'facXray') state.fac.xray = el.checked;
      save(); renderAll(); return;
    }

    const tr = el.closest('tr[data-kind]');
    if (tr && el.dataset.f === 'pattern') {
      const p = state.nurses.find((x) => x.id === tr.dataset.id);
      if (!p) return;
      const pat = PATTERNS[el.value] || PATTERNS.custom;
      p.pattern = el.value;
      if (pat.daily != null) {
        p.daily = pat.daily;
        p.days = pat.days;
        const d1 = tr.querySelector('[data-f="daily"]');
        const d2 = tr.querySelector('[data-f="days"]');
        if (d1) d1.value = pat.daily;
        if (d2) d2.value = pat.days;
      }
      save(); paintNurseRow(p); renderAll();
      toast(`패턴 ‘${pat.label}’ 적용 — 숫자는 직접 수정할 수 있습니다`);
    }
  });

  document.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) { setTab(tab.dataset.tab); save(); return; }

    const del = e.target.closest('[data-del]');
    if (del) {
      const tr = del.closest('tr[data-kind]');
      if (!tr) return;
      const kind = tr.dataset.kind;
      const id = tr.dataset.id;
      if (kind === 'nurse') {
        state.nurses = state.nurses.filter((p) => p.id !== id);
        renderNurseRows();
      } else if (kind === 'doctor') {
        state.doctors = state.doctors.filter((d) => d.id !== id);
        renderDoctorRows();
      } else {
        state.staff = state.staff.filter((s) => s.id !== id);
        renderStaffRows();
      }
      save(); renderAll();
      return;
    }

    if (e.target.id === 'addNurse') {
      state.nurses.push({
        id: uid(), name: '', role: 'RN', emp: 'full', pattern: 'day', contractWeek: 40,
        daily: 8, days: 22, leave: 0, clock: '', duty: '', longLeave: '', hire: '', quit: '',
      });
      save(); renderNurseRows(); renderAll();
      const rows = document.querySelectorAll('#rosterBody tr');
      const last = rows[rows.length - 1];
      if (last) last.querySelector('input')?.focus();
      return;
    }
    if (e.target.id === 'addDoctor') {
      state.doctors.push({
        id: uid('d'), name: '', spec: 'specialist', dept: '내과', form: 'full',
        weekDays: 5, weekHours: 40, contract3: false, longLeave: false, hire: '', quit: '',
      });
      save(); renderDoctorRows(); renderAll();
      return;
    }
    if (e.target.id === 'addStaff') {
      state.staff.push({ id: uid('s'), name: '', job: 'pharmacist', weekHours: 40, hire: '', quit: '' });
      save(); renderStaffRows(); renderAll();
      return;
    }

    if (e.target.id === 'clearNurses' || e.target.id === 'clearDoctors' || e.target.id === 'clearStaff') {
      const which = e.target.id === 'clearNurses' ? 'nurses' : e.target.id === 'clearDoctors' ? 'doctors' : 'staff';
      const label = which === 'nurses' ? '간호인력' : which === 'doctors' ? '의사' : '기타 인력';
      if (!state[which].length) { toast('이미 비어 있습니다'); return; }
      if (!confirm(`${label} 명단을 모두 지울까요? (되돌릴 수 없습니다)`)) return;
      state[which] = [];
      save();
      if (which === 'nurses') renderNurseRows();
      if (which === 'doctors') renderDoctorRows();
      if (which === 'staff') renderStaffRows();
      renderAll();
      toast(`${label} 명단을 비웠습니다`);
      return;
    }

    if (e.target.id === 'loadSample') {
      const ctx = ctxOf();
      const s = sampleData(ctx);
      state.nurses = s.nurses;
      state.doctors = s.doctors;
      state.staff = s.staff;
      state.patients = { hi: 28, mi: 6, auto: 2, sanjae: 1, etc: 1 };
      state.fac = { pt: true, lab: true, xray: true };
      if (!numOf(state.bedFee)) state.bedFee = 22737;
      $('#bedFee').value = state.bedFee;
      Object.keys(PT_FIELDS).forEach((id) => { $('#' + id).value = state.patients[PT_FIELDS[id]]; });
      $('#facPT').checked = true; $('#facLab').checked = true; $('#facXray').checked = true;
      save();
      renderNurseRows(); renderDoctorRows(); renderStaffRows(); renderAll();
      toast('샘플 20명(간호 12 · 의사 3 · 필요인력 5)과 환자 38명을 불러왔습니다 — 대시보드에서 총액을 확인하세요');
      return;
    }

    if (e.target.id === 'csvTemplate') { downloadTemplate(); return; }
    if (e.target.id === 'reportCsv') { downloadReport(); return; }

    const apply = e.target.closest('.whatif-apply');
    if (apply) {
      let steps = [];
      try { steps = JSON.parse(apply.dataset.fix || '[]'); } catch (err) { steps = []; }
      if (!steps.length) return;
      undoNurses = state.nurses.map((p) => ({ ...p }));
      steps.forEach((st) => { state.nurses = applyFixTo(state.nurses, st); });
      save();
      renderNurseRows(); renderAll(); renderUndo();
      toast(`${steps.length}건 적용 — 회복 결과를 확인하세요 (되돌리기 가능)`);
      return;
    }

    if (e.target.id === 'undoBtn') {
      if (!undoNurses) return;
      state.nurses = undoNurses;
      undoNurses = null;
      save(); renderNurseRows(); renderAll(); renderUndo();
      toast('시뮬레이션 적용을 되돌렸습니다');
    }
  });

  /* ---------------- CSV ---------------- */
  const CSV_HEAD = ['이름', '직종', '고용형태', '계약주시간', '일실근무시간', '월근무일수', '유급연차일수', '출퇴근기록월시간', '담당업무메모', '장기휴가', '근무패턴', '입사일', '퇴사일'];

  function csvCell(v) {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  const toCSV = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

  function download(name, text) {
    const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function downloadTemplate() {
    const rows = [CSV_HEAD,
      ['김정숙', '간호사', '정규직', 40, 8, 22, 0, '', '2병동 주간 전담', '없음', '주간 상근', '', ''],
      ['박미란', '간호사', '정규직', 40, 10.67, 15, 1, '', '나이트 격일', '없음', '나이트 격일', '', ''],
      ['정소연', '간호조무사', '정규직', 40, 8, 22, 0, '', '오전 소독실 겸직', '없음', '주간 상근', '', ''],
    ];
    download('간호등급_인력명단_양식.csv', toCSV(rows));
    toast('CSV 양식을 내려받았습니다 (엑셀에서 바로 열림)');
  }

  function downloadReport() {
    const ctx = ctxOf();
    const L = ledger(ctx);
    const today = new Date();
    const d = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
    const lines = [];

    lines.push(['요양병원 인력등급 종합 사전점검 결과 (MVP v0.3)']);
    lines.push(['병원명', state.hospital || '(미입력)']);
    lines.push(['점검일', d]);
    lines.push(['적용 분기', `${state.year}년 ${state.quarter}분기`]);
    lines.push(['산정기간', `${dstr(ctx.period.start)} ~ ${dstr(ctx.period.end)} (${ctx.period.days}일)`]);
    lines.push(['기준 월', MONTH[state.month].label]);
    lines.push(['기준 실근무시간(월)', ctx.hours + 'h']);
    lines.push(['1인 1일 입원료', numOf(state.bedFee)]);
    lines.push([]);

    lines.push(['[입원환자]', '인원']);
    lines.push(['건강보험', fmt(numOf(state.patients.hi))]);
    lines.push(['의료급여', fmt(numOf(state.patients.mi))]);
    lines.push(['자동차보험', fmt(numOf(state.patients.auto))]);
    lines.push(['산재보험', fmt(numOf(state.patients.sanjae))]);
    lines.push(['기타', fmt(numOf(state.patients.etc))]);
    lines.push(['총 평균 입원환자', fmt(ctx.patients)]);
    lines.push([]);

    lines.push(['[간호인력]', `신고 ${L.gNClaim || '-'}등급 / 실제 ${L.nr.gReal || '-'}등급`]);
    lines.push(['신고 인정 인원', fmt(L.nr.claim, 3), '실제 인정 인원', fmt(L.nr.real, 3)]);
    lines.push(['환자:간호사', L.nr.rnReal > 0 ? fmt(ctx.patients / L.nr.rnReal, 2) + ':1' : '-', '18:1 감산', L.nr.penReal ? '대상' : '해당없음']);
    lines.push(['간호사 비율', L.nr.real > 0 ? fmt(L.nr.rnReal / L.nr.real * 100, 0) + '%' : '-', '2/3 가산', L.real.rnAdd ? '적용' : '미적용']);
    lines.push(['이름', '직종', '고용형태', '재직일수', '재직비율', '근무패턴', '근무표(h)', '출퇴근(h)', '판정(h)', '주환산(h)', '인정', '사유', '조치']);
    L.nr.rows.forEach(({ p, a }) => {
      lines.push([
        p.name || '(이름 없음)', p.role === 'RN' ? '간호사' : '간호조무사',
        p.emp === 'full' ? '정규직' : p.emp === 'temp' ? '기간제' : '단시간',
        a.empDays, fmt(a.ratio * 100, 0) + '%', (PATTERNS[p.pattern] || PATTERNS.custom).label,
        fmt(a.plan), a.clock > 0 ? fmt(a.clock) : '', fmt(a.judged), fmt(a.weekly),
        fmt(a.recognized, 2), a.reasons.join(' / ') || '이상 없음', a.fixes.join(' / '),
      ]);
    });
    lines.push([]);

    lines.push(['[의사인력]', `${L.dr.grade.grade || '-'}등급`]);
    lines.push(['환자:의사', L.dr.real > 0 ? fmt(ctx.patients / L.dr.real, 1) + ':1' : '-', '전문의 비율', L.dr.real > 0 ? fmt(L.dr.specReal / L.dr.real * 100, 0) + '%' : '-']);
    lines.push(['의사명', '구분', '전문과목', '근무형태', '주일수', '주시간', '재직비율', '인정', '비고']);
    L.dr.rows.forEach(({ d: doc, a }) => {
      lines.push([doc.name || '(이름 없음)', doc.spec === 'specialist' ? '전문의' : '일반의', doc.dept,
        doc.form === 'full' ? '상근' : doc.form === 'part' ? '시간제·격일제' : '기간제',
        fmt(numOf(doc.weekDays)), fmt(numOf(doc.weekHours)), fmt(a.ratio * 100, 0) + '%', fmt(a.recognized, 2), a.notes.join(' / ')]);
    });
    lines.push([]);

    lines.push(['[필요인력]', L.sr.eligible ? '별도보상 적용' : '미적용']);
    lines.push(['약사 상근', L.sr.pharm ? 'O' : 'X', '상근 직종 수', L.sr.jobsHit.length + '/5']);
    lines.push(['이름', '직종', '주시간', '재직비율', '판정']);
    L.sr.rows.forEach(({ s, a }) => {
      lines.push([s.name || '(이름 없음)', JOBS[s.job], fmt(a.hours), fmt(a.ratio * 100, 0) + '%', a.ok ? '상근' : '비상근']);
    });
    lines.push([]);

    lines.push(['[총 가산액]', '신고 기준', '실제 인정', '차이']);
    lines.push(['합계 가산율', rateLabel(L.claim.rate), rateLabel(L.real.rate), pctLabel(L.claim.rate - L.real.rate)]);
    lines.push(['월 가산액', won(L.claim.monthly), won(L.real.monthly), won(L.claim.monthly - L.real.monthly)]);
    lines.push(['분기 가산액', won(L.claim.quarterly), won(L.real.quarterly), won(L.claim.quarterly - L.real.quarterly)]);
    lines.push([]);
    lines.push(['※ 입력값 기반 사전 점검 결과입니다. 질지원금·입원기간 감액은 포함하지 않았으며, 최종 등급·환수 여부는 심평원 산정기준과 현지확인 결과에 따릅니다.']);

    download(`인력등급_사전점검_${(state.hospital || '요양병원').replace(/[\\/:*?"<>|\s]/g, '')}_${state.year}Q${state.quarter}_${d}.csv`, toCSV(lines));
    toast('종합 점검 CSV를 내려받았습니다');
  }

  /* ---------------- CSV 업로드 ---------------- */
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'csvInput') return;
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await readSmart(file);
      const rows = parseCSV(text);
      const nurses = rowsToNurses(rows);
      if (!nurses.length) { toast('행을 찾지 못했습니다 — 첫 줄이 머리글인지 확인해 주세요'); return; }
      state.nurses = nurses;
      save(); renderNurseRows(); renderAll();
      toast(`${nurses.length}명을 CSV에서 불러왔습니다${file.name ? ' · ' + file.name : ''}`);
    } catch (err) {
      console.error(err);
      toast('CSV를 읽지 못했습니다: ' + (err.message || err));
    } finally {
      e.target.value = '';
    }
  });

  async function readSmart(file) {
    const buf = await file.arrayBuffer();
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('\uFFFD')) {
      try { text = new TextDecoder('euc-kr').decode(buf); }
      catch (_) { /* EUC-KR 미지원 브라우저면 UTF-8 결과 유지 */ }
    }
    return text.replace(/^\uFEFF/, '');
  }

  function parseCSV(text) {
    const out = [];
    let row = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else q = false;
        } else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
      else if (c === '\r') { /* skip */ }
      else cell += c;
    }
    if (cell.length || row.length) { row.push(cell); out.push(row); }
    return out.filter((r) => r.some((c) => String(c).trim() !== ''));
  }

  const HEAD_MAP = {
    name: ['이름', '성명', 'name'],
    role: ['직종', 'role'],
    emp: ['고용형태', '고용', 'emp'],
    contractWeek: ['계약주시간', '계약주', '계약시간', 'contract'],
    daily: ['일실근무시간', '일실근무', '실근무시간', 'daily'],
    days: ['월근무일수', '근무일수', '월근무일', 'days'],
    leave: ['유급연차일수', '유급연차', '연차', 'leave'],
    clock: ['출퇴근기록월시간', '출퇴근기록', '출퇴근', 'clock'],
    duty: ['담당업무메모', '담당업무', '메모', 'duty'],
    longLeave: ['장기휴가', 'longleave'],
    hire: ['입사일', 'hire'],
    quit: ['퇴사일', 'quit'],
  };

  function rowsToNurses(rows) {
    if (!rows.length) return [];
    const head = rows[0].map((h) => String(h).replace(/\s/g, '').toLowerCase());
    const idx = {};
    Object.keys(HEAD_MAP).forEach((k) => {
      idx[k] = head.findIndex((h) => HEAD_MAP[k].some((alias) => h === alias.toLowerCase() || h.includes(alias.toLowerCase())));
    });
    if (idx.name < 0) {
      idx.name = 0; idx.role = 1; idx.emp = 2; idx.contractWeek = 3; idx.daily = 4;
      idx.days = 5; idx.leave = 6; idx.clock = 7; idx.duty = 8; idx.longLeave = 9;
    }
    const pick = (r, k) => (idx[k] >= 0 && r[idx[k]] != null ? String(r[idx[k]]).trim() : '');
    const body = rows[0].some((c) => ['이름', 'name', '성명'].includes(String(c).trim().toLowerCase())) ? rows.slice(1) : rows;
    return body.map((r) => {
      const roleRaw = pick(r, 'role');
      const empRaw = pick(r, 'emp');
      const lvRaw = pick(r, 'longLeave');
      const role = /조무|AN/i.test(roleRaw) ? 'AN' : 'RN';
      const emp = /단시간|파트|part/i.test(empRaw) ? 'part' : /기간|임시|계약|temp/i.test(empRaw) ? 'temp' : 'full';
      const lv = /분만|육아|출산/.test(lvRaw) ? 'maternity' : /질병|병가/.test(lvRaw) ? 'sick' : (/없음|^$/.test(lvRaw) ? '' : 'other');
      const dateOk = (v) => (/^\d{4}-\d{1,2}-\d{1,2}$/.test(v) ? v : '');
      return {
        id: uid(),
        name: pick(r, 'name'),
        role,
        emp,
        pattern: 'custom',
        contractWeek: numOf(pick(r, 'contractWeek')) || (emp === 'part' ? 20 : 40),
        daily: numOf(pick(r, 'daily')),
        days: numOf(pick(r, 'days')),
        leave: numOf(pick(r, 'leave')),
        clock: numOf(pick(r, 'clock')) || '',
        duty: pick(r, 'duty'),
        longLeave: lv,
        hire: dateOk(pick(r, 'hire')),
        quit: dateOk(pick(r, 'quit')),
      };
    }).filter((p) => p.name || p.daily || p.days);
  }

  /* ---------------- 시작 ---------------- */
  function boot() {
    const had = restore();
    syncControls();
    if (had && state.nurses.length) renderNurseRows();
    else $('#emptyHint').classList.remove('hide');
    renderDoctorRows();
    renderStaffRows();
    setTab(state.tab || 'dash');
    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 점검용 (브라우저 검증·디버깅)
  window.__careGrade = { get state() { return state; }, ctxOf, ledger, analyzeNurse, analyzeDoctor, analyzeStaff };
})();
