/* =========================================================
   요양병원 간호등급 시뮬레이터 — 실근무 174시간 · 겸직 3단 대조
   근거: 보건복지부 고시 제2019-183호(2019.8.22. 발령, 2020.1.1. 적용)
        「요양급여의 적용기준 및 방법에 관한 세부사항」Ⅵ. 요양병원
        제3부 요-51 요양병원 입원료 — 「간호인력 확보수준에 따른
        요양병원 입원료 차등적용 관련 기준」 나.1)~6) · 다.1)~2)
        + 「건강보험 행위 급여·비급여 목록표 및 급여 상대가치점수」
        제3편 제3부 [산정지침] 4.바(2)~(5) (등급 구간·가산율)
   ========================================================= */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  /* ---------------- 기준 상수 ---------------- */
  const MONTH = {
    avg: { days: 30.42, hours: 174, label: '월평균 · 174시간' },
    '28': { days: 28, hours: 160, label: '28일 · 160시간' },
    '30': { days: 30, hours: 171, label: '30일 · 171시간' },
    '31': { days: 31, hours: 177, label: '31일 · 177시간' },
  };
  const GRADE_PCT = { 1: 60, 2: 50, 3: 35, 4: 20, 5: 0, 6: -50 };
  // 요-51 나.2) 제외 대상 + 실무에서 전담 인정이 부정되는 겸직 표기
  const DUTY_KEYS = ['소독', '멸균', '외래', '약제', '조제', '물리치료', '인공신장', '순환', '파견',
    '간호부장', '간호감독', '집중치료', '중환자실', '격리', '행정', '원무', '홍보', '임상실습', 'PRN', 'prn'];
  const STORE_KEY = 'care-grade-v1';

  /* ---------------- 상태 ---------------- */
  let state = { hospital: '', month: 'avg', patients: 38, bedFee: '', people: [] };

  const uid = () => 'p' + Math.random().toString(36).slice(2, 9);
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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

  /* ---------------- 계산 엔진 ---------------- */
  function fracByWeekly(h) {
    // 단시간 간호사 인정 비율 (휴게 제외 주 근로시간)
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

  function ctxOf() {
    const m = MONTH[state.month] || MONTH.avg;
    return { ...m, weeks: m.days / 7, patients: numOf(state.patients) };
  }

  function analyze(p, ctx) {
    const daily = numOf(p.daily);
    const days = numOf(p.days);
    const leave = numOf(p.leave);
    const clock = numOf(p.clock);
    const contract = numOf(p.contractWeek) || 40;
    const plan = daily * (days + leave);
    const judged = clock > 0 ? Math.min(plan, clock) : plan;
    const weekly = judged / ctx.weeks;
    const shortfall = ctx.hours - judged;

    const dutyHit = DUTY_KEYS.find((k) => String(p.duty || '').includes(k)) || '';
    const longLeave = p.longLeave || '';
    // 요-51 나.6) 출산휴가자 대체 간호사
    const maternitySub = /출산|분만|대체/.test(String(p.duty || ''));
    const clockGap = clock > 0 ? plan - clock : 0;

    const reasons = [];
    const fixes = [];
    let status = 'ok';

    if (longLeave) {
      status = 'leave';
      reasons.push(`장기휴가(${longLeaveLabel(longLeave)}) — 산정 대상 제외`);
      fixes.push('대체 간호사를 투입하면 월평균 40시간 이상 1인 인정(출산휴가 대체는 요-51 나.6))');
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
    } else if (judged < ctx.hours - 3) {
      status = 'short';
      reasons.push(`실근무 ${fmt(judged)}h — 기준 ${ctx.hours}h에 ${fmt(shortfall)}h 부족`);
      fixes.push(daily > 0 ? `연차 ${Math.ceil(shortfall / daily)}일 추가 배치 또는 1일 근무시간 조정` : '근무일수·시간 조정');
    } else if (judged < ctx.hours) {
      status = 'near';
      reasons.push(`실근무 ${fmt(judged)}h — 기준까지 ${fmt(shortfall)}h 부족(경계)`);
      fixes.push(daily > 0 ? `연차 ${Math.max(1, Math.ceil(shortfall / daily))}일로 해소 가능` : '연차 1일 배치');
    }

    if (clock > 0 && Math.abs(clockGap) > Math.max(2, plan * 0.02)) {
      reasons.push(`3단 대조 불일치 — 근무표 ${fmt(plan)}h vs 출퇴근 ${fmt(clock)}h (${fmt(Math.abs(clockGap))}h 차)`);
      fixes.push('근무표·지문기록·급여대장을 같은 값으로 정리');
      if (status === 'ok') status = 'near';
    }

    let recognized = 0;
    const isRN = p.role === 'RN';
    if (!longLeave && !dutyHit && judged > 0) {
      if (isRN) {
        const cap = fracByWeekly(contract);
        recognized = Math.min(cap, fracByWeekly(weekly));
      } else if (p.emp === 'full') {
        recognized = judged >= ctx.hours ? 1 : 0;
        if (!recognized) fixes.push('간호조무사는 부분 인정 규정이 없어 40시간 충족 필요');
      } else if (p.emp === 'temp') {
        recognized = judged >= ctx.hours && weekly >= 39.5 ? 2 / 3 : 0;
        reasons.push(recognized
          ? '계약직 간호조무사 전일제 — 3인을 2인(0.667)으로 산정'
          : '계약직 간호조무사 40시간 미달 — 미인정');
        if (recognized) fixes.push('계약 3개월 이상·근로조건 서면명시(기간제법 제17조) 확인 — 요-51 나.3)·나.5) 단서');
        else fixes.push('주 40시간 충족 또는 정규직 전환');
      } else {
        recognized = 0;
        reasons.push('단시간 간호조무사 — 부분 인정 규정 없음');
        fixes.push('정규직 전환 또는 간호사 단시간 인력으로 대체');
      }
    }
    if (isRN && p.emp === 'temp' && recognized >= 1) {
      if (maternitySub) {
        reasons.push('출산휴가 대체 간호사 — 요-51 나.6) 월평균 40시간 이상 1인 산정');
      } else {
        reasons.push('계약직 간호사 전일제 — 요-51 나.5) 1인 산정');
        fixes.push('나.3) 계약 3개월 이상·근로조건 서면명시, 나.4) 단서 정규직 간호사 80% 비율 유지 확인');
      }
    }

    return { plan, judged, weekly, shortfall, status, dutyHit, longLeave, clock, clockGap, recognized, reasons, fixes };
  }

  function longLeaveLabel(v) {
    return { maternity: '분만·육아휴직', sick: '질병휴가 16일 이상', other: '기타 장기휴가' }[v] || v;
  }

  /* ---------------- 샘플 데이터 ---------------- */
  function sample() {
    return [
      { name: '김정숙', role: 'RN', emp: 'full', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '2병동 주간 전담', longLeave: '' },
      { name: '박미란', role: 'RN', emp: 'full', contractWeek: 40, daily: 10.67, days: 15, leave: 0, clock: '', duty: '나이트 전담(격일)', longLeave: '' },
      { name: '이하늘', role: 'RN', emp: 'full', contractWeek: 40, daily: 10.67, days: 15, leave: 2, clock: '', duty: '나이트 전담(격일) + 연차 2일', longLeave: '' },
      { name: '윤세라', role: 'RN', emp: 'full', contractWeek: 40, daily: 8, days: 20, leave: 2, clock: '', duty: '1병동 주간 + 연차 2일', longLeave: '' },
      { name: '서보라', role: 'RN', emp: 'full', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: 165, duty: '2병동 주간 전담', longLeave: '' },
      { name: '한지민', role: 'RN', emp: 'part', contractWeek: 24, daily: 6, days: 16, leave: 0, clock: '', duty: '오전 단시간(주 24시간)', longLeave: '' },
      { name: '오세훈', role: 'AN', emp: 'temp', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '1병동 간호보조(기간제)', longLeave: '' },
      { name: '최영수', role: 'AN', emp: 'full', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '2병동 간호보조', longLeave: '' },
      { name: '정소연', role: 'AN', emp: 'full', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '오전 소독실·멸균 업무 겸직', longLeave: '' },
      { name: '강대호', role: 'AN', emp: 'full', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '오후 외래 접수 지원', longLeave: '' },
      { name: '문경아', role: 'RN', emp: 'full', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '1병동 주간 전담', longLeave: 'maternity' },
      { name: '김보람', role: 'RN', emp: 'temp', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '문경아 분만휴가 대체(계약직)', longLeave: '' },
    ].map((p) => ({ id: uid(), ...p }));
  }

  /* ---------------- 렌더 ---------------- */
  function renderRoster() {
    const body = $('#rosterBody');
    body.innerHTML = state.people.map((p) => rowHTML(p)).join('');
    $('#emptyHint').classList.toggle('hide', state.people.length > 0);
    $('#countBadge').textContent = state.people.length + '명';
    state.people.forEach((p) => paintStatus(p));
  }

  function rowHTML(p) {
    return `<tr data-id="${p.id}">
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
      <td><input data-f="contractWeek" type="number" step="0.5" min="0" value="${esc(p.contractWeek)}" /></td>
      <td><input data-f="daily" type="number" step="0.01" min="0" value="${esc(p.daily)}" /></td>
      <td><input data-f="days" type="number" step="1" min="0" value="${esc(p.days)}" /></td>
      <td><input data-f="leave" type="number" step="1" min="0" value="${esc(p.leave)}" /></td>
      <td><input data-f="clock" type="number" step="0.1" min="0" value="${esc(p.clock)}" placeholder="선택" /></td>
      <td class="c-duty"><input data-f="duty" value="${esc(p.duty)}" placeholder="예) 소독실 겸직, 나이트 격일" /></td>
      <td><select data-f="longLeave">
        <option value=""${!p.longLeave ? ' selected' : ''}>없음</option>
        <option value="maternity"${p.longLeave === 'maternity' ? ' selected' : ''}>분만·육아</option>
        <option value="sick"${p.longLeave === 'sick' ? ' selected' : ''}>질병 16일↑</option>
        <option value="other"${p.longLeave === 'other' ? ' selected' : ''}>기타 장기</option>
      </select></td>
      <td class="c-status" data-cell="status"></td>
      <td class="c-del"><button class="del" type="button" title="삭제" aria-label="${esc(p.name)} 삭제">✕</button></td>
    </tr>`;
  }

  function paintStatus(p) {
    const tr = document.querySelector(`tr[data-id="${p.id}"]`);
    if (!tr) return;
    const a = analyze(p, ctxOf());
    const cell = tr.querySelector('[data-cell="status"]');
    let cls, label;
    if (a.status === 'leave') { cls = 'ex'; label = '장기휴가 제외'; }
    else if (a.status === 'duty') { cls = 'bad'; label = '겸직 제외'; }
    else if (a.status === 'short') { cls = 'bad'; label = '시간 미달'; }
    else if (a.status === 'part') { cls = 'part'; label = '단시간 인정'; }
    else if (a.status === 'near') { cls = 'near'; label = '경계'; }
    else { cls = 'ok'; label = '충족'; }

    const recTxt = (a.status === 'leave' || a.status === 'duty') ? '0인' : `${fmt(a.recognized, 2)}인`;
    cell.innerHTML = `<span class="st ${cls}">${label} · ${recTxt}</span>
      <span class="st-reason">${fmt(a.judged)}h / ${ctxOf().hours}h · 주 ${fmt(a.weekly)}h</span>`;

    tr.classList.toggle('risk', cls === 'bad');
    tr.classList.toggle('warn', cls === 'near' || cls === 'part');
  }

  function renderResults() {
    const ctx = ctxOf();
    $('#reqHours').textContent = ctx.hours;
    $('#reqWeekly').textContent = fmt(ctx.hours / ctx.weeks);
    $('#patientChip').textContent = fmt(ctx.patients);
    $('#countBadge').textContent = state.people.length + '명';

    const rows = state.people.map((p) => ({ p, a: analyze(p, ctx) }));
    const claimCount = rows.length; // 병원이 명단 그대로 1인씩 신고한다고 가정
    const realCount = rows.reduce((s, r) => s + r.a.recognized, 0);
    const rnReal = rows.filter((r) => r.p.role === 'RN').reduce((s, r) => s + r.a.recognized, 0);

    const ratio1 = claimCount > 0 ? ctx.patients / claimCount : NaN;
    const ratio2 = realCount > 0 ? ctx.patients / realCount : NaN;
    const g1 = gradeFor(ratio1);
    const g2 = gradeFor(ratio2);

    $('#g1').textContent = g1 ?? '—';
    $('#g2').textContent = g2 ?? '—';
    $('#c1').textContent = claimCount ? `${claimCount.toFixed(2)}인` : '—';
    $('#c2').textContent = realCount ? `${fmt(realCount, 2)}인` : '—';
    $('#r1').textContent = isFinite(ratio1) ? `${fmt(ratio1, 2)} : 1` : '—';
    $('#r2').textContent = isFinite(ratio2) ? `${fmt(ratio2, 2)} : 1` : '—';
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

    // 판정 문구
    const verdict = $('#verdict');
    verdict.classList.remove('ok');
    let html = '';
    if (!rows.length || ctx.patients <= 0) {
      html = '인력 명단과 월 평균 입원환자 수를 입력하면 신고 등급과 실제 인정 등급을 비교합니다.';
      verdict.classList.remove('show');
    } else if (g1 && g2) {
      const dGrade = g2 - g1;
      if (dGrade > 0) {
        html = `⚠️ <b>신고 ${g1}등급 → 실제 ${g2}등급</b> — 리스크 인원을 빼면 <b>${dGrade}단계</b> 떨어집니다. ` +
          `인정 인원 ${fmt(claimCount, 2)}명 → <b>${fmt(realCount, 2)}명</b> (${fmt(claimCount - realCount, 2)}명분 소멸).`;
        const fee = numOf(state.bedFee);
        if (fee > 0) {
          const gapPct = (GRADE_PCT[g1] - GRADE_PCT[g2]) / 100;
          const money = ctx.patients * ctx.days * fee * gapPct;
          html += `<span class="money">가산율 ${GRADE_PCT[g1]}% → ${GRADE_PCT[g2]}% (${fmt(gapPct * 100, 0)}%p). 1인 1일 입원료 ${fee.toLocaleString()}원 기준 월 약 <b>${Math.round(money).toLocaleString()}원</b> 차이 — 소급 환수 시 분기 단위로 불어납니다.</span>`;
        }
      } else if (dGrade === 0) {
        const lost = claimCount - realCount;
        if (lost > 0.05) {
          html = `⚠️ 등급은 <b>${g1}등급 그대로</b>지만 인정 인원이 ${fmt(claimCount, 2)}명 → <b>${fmt(realCount, 2)}명</b>으로 ${fmt(lost, 2)}명분 줄었습니다 ` +
            `(이미 최저 등급이라 더 떨어질 곳은 없음). 다만 신고 인원·등급이 근거와 다르면 그 자체가 부당청구 환수 사유가 됩니다.`;
        } else {
          verdict.classList.add('ok');
          html = `✅ 신고 ${g1}등급 = 실제 ${g2}등급 — 이번 명단에서는 등급 하락 요인이 없습니다. (인정 ${fmt(realCount, 2)}명 / ${fmt(ratio2, 2)}:1)`;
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

    // 부가 경고
    const side = $('#sideWarn');
    const notes = [];
    if (ctx.patients > 0 && rnReal > 0 && ctx.patients / rnReal > 18) {
      notes.push(`환자 ÷ 간호사 = ${fmt(ctx.patients / rnReal, 1)}:1 — <b>18:1 초과</b>. 1~5등급이라도 입원료 15% 감산 대상입니다.`);
    }
    if (realCount > 0 && rnReal / realCount >= 2 / 3) {
      notes.push(`간호사 비율 ${fmt((rnReal / realCount) * 100, 0)}% (2/3 이상) — 1~5등급이면 <b>1일 2,000원</b> 별도 가산 대상입니다.`);
    }
    if (realCount > 0 && rnReal / realCount < 2 / 3) {
      notes.push(`간호사 비율 ${fmt((rnReal / realCount) * 100, 0)}% — 2/3 미만이라 1일 2,000원 가산은 해당 없음.`);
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
      const level = (a.status === 'duty' || a.status === 'short' || a.status === 'leave') ? 'high'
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
      tb.innerHTML = '<tr><td colspan="7" class="whycell">명단이 없습니다.</td></tr>';
      return;
    }
    tb.innerHTML = rows.map(({ p, a }) => {
      const recCls = a.recognized >= 0.999 ? 'one' : a.recognized > 0 ? 'part' : 'zero';
      const why = a.reasons.join(' · ') || '이상 없음';
      const fix = a.fixes[0] ? `<i>→ ${a.fixes[0]}</i>` : '';
      return `<tr>
        <td><b>${esc(p.name || '(이름 없음)')}</b><br /><i style="color:#71879a;font-size:11.5px">${p.role === 'RN' ? '간호사' : '간호조무사'} · ${p.emp === 'full' ? '정규직' : p.emp === 'temp' ? '기간제' : '단시간'}</i></td>
        <td class="h">${fmt(a.plan)}h</td>
        <td class="h">${a.clock > 0 ? fmt(a.clock) + 'h' : '—'}</td>
        <td class="h">${fmt(a.judged)}h</td>
        <td class="h">${fmt(a.weekly)}h</td>
        <td class="h"><span class="${recCls}">${fmt(a.recognized, 2)}</span></td>
        <td class="whycell">${why}${fix}</td>
      </tr>`;
    }).join('');
  }

  /* ---------------- 저장 ---------------- */
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }
  function restore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return false;
      const s = JSON.parse(raw);
      if (!s || !Array.isArray(s.people)) return false;
      state = { hospital: s.hospital || '', month: s.month || 'avg', patients: s.patients ?? 38, bedFee: s.bedFee ?? '', people: s.people };
      return true;
    } catch (e) { return false; }
  }

  function syncControls() {
    $('#hospital').value = state.hospital;
    $('#month').value = state.month;
    $('#patients').value = state.patients;
    $('#bedFee').value = state.bedFee;
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  /* ---------------- 이벤트 ---------------- */
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'hospital') { state.hospital = el.value; save(); return; }
    if (el.id === 'patients') { state.patients = el.value; save(); renderResults(); return; }
    if (el.id === 'bedFee') { state.bedFee = el.value; save(); renderResults(); return; }
    const tr = el.closest('tr[data-id]');
    if (!tr) return;
    const p = state.people.find((x) => x.id === tr.dataset.id);
    if (!p) return;
    const f = el.dataset.f;
    if (!f) return;
    p[f] = el.value;
    save();
    paintStatus(p);
    renderResults();
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'month') { state.month = el.value; save(); renderRoster(); renderResults(); }
  });

  document.addEventListener('click', (e) => {
    const del = e.target.closest('.del');
    if (del) {
      const tr = del.closest('tr[data-id]');
      if (!tr) return;
      state.people = state.people.filter((p) => p.id !== tr.dataset.id);
      save();
      renderRoster();
      renderResults();
      return;
    }
    if (e.target.id === 'loadSample') {
      state.people = sample();
      if (!numOf(state.patients)) state.patients = 38;
      $('#patients').value = state.patients;
      save();
      renderRoster();
      renderResults();
      toast('샘플 인력 12명을 불러왔습니다 — 나이트 격일·소독 겸직·단시간·분만휴가 포함');
      return;
    }
    if (e.target.id === 'addRow') {
      state.people.push({ id: uid(), name: '', role: 'RN', emp: 'full', contractWeek: 40, daily: 8, days: 22, leave: 0, clock: '', duty: '', longLeave: '' });
      save();
      renderRoster();
      renderResults();
      const rows = document.querySelectorAll('#rosterBody tr');
      const last = rows[rows.length - 1];
      if (last) last.querySelector('input')?.focus();
      return;
    }
    if (e.target.id === 'clearAll') {
      if (!state.people.length) { toast('이미 비어 있습니다'); return; }
      if (!confirm('인력 명단을 모두 지울까요? (되돌릴 수 없습니다)')) return;
      state.people = [];
      save();
      renderRoster();
      renderResults();
      toast('명단을 비웠습니다');
      return;
    }
    if (e.target.id === 'csvTemplate') { downloadTemplate(); return; }
    if (e.target.id === 'reportCsv') { downloadReport(); return; }
  });

  /* ---------------- CSV ---------------- */
  const CSV_HEAD = ['이름', '직종', '고용형태', '계약주시간', '일실근무시간', '월근무일수', '유급연차일수', '출퇴근기록월시간', '담당업무메모', '장기휴가'];

  function csvCell(v) {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) { return rows.map((r) => r.map(csvCell).join(',')).join('\r\n'); }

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
      ['김정숙', '간호사', '정규직', 40, 8, 22, 0, '', '2병동 주간 전담', '없음'],
      ['박미란', '간호사', '정규직', 40, 10.67, 15, 1, '', '나이트 격일', '없음'],
      ['정소연', '간호조무사', '정규직', 40, 8, 22, 0, '', '오전 소독실 겸직', '없음'],
    ];
    download('간호등급_인력명단_양식.csv', toCSV(rows));
    toast('CSV 양식을 내려받았습니다 (엑셀에서 바로 열림)');
  }

  function downloadReport() {
    const ctx = ctxOf();
    const rows = state.people.map((p) => ({ p, a: analyze(p, ctx) }));
    const claimCount = rows.length;
    const realCount = rows.reduce((s, r) => s + r.a.recognized, 0);
    const rnReal = rows.filter((r) => r.p.role === 'RN').reduce((s, r) => s + r.a.recognized, 0);
    const ratio1 = claimCount ? ctx.patients / claimCount : NaN;
    const ratio2 = realCount ? ctx.patients / realCount : NaN;
    const g1 = gradeFor(ratio1), g2 = gradeFor(ratio2);
    const today = new Date();
    const dstr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const lines = [];
    lines.push(['요양병원 간호등급(입원료 차등제) 사전점검 결과']);
    lines.push(['병원명', state.hospital || '(미입력)']);
    lines.push(['점검일', dstr]);
    lines.push(['기준 월', MONTH[state.month].label]);
    lines.push(['기준 실근무시간(월)', ctx.hours + 'h']);
    lines.push(['월 평균 입원환자 수', fmt(ctx.patients)]);
    lines.push(['신고 기준 인정 인원', claimCount.toFixed(2)]);
    lines.push(['신고 기준 환자:인력', isFinite(ratio1) ? fmt(ratio1, 2) + ':1' : '-']);
    lines.push(['신고 기준 예상 등급', g1 || '-']);
    lines.push(['실제 인정 인원', fmt(realCount, 2)]);
    lines.push(['실제 환자:인력', isFinite(ratio2) ? fmt(ratio2, 2) + ':1' : '-']);
    lines.push(['실제 인정 등급', g2 || '-']);
    lines.push(['간호사 인정 인원', fmt(rnReal, 2)]);
    lines.push(['환자:간호사 비(18:1 감산 여부)', rnReal > 0 ? fmt(ctx.patients / rnReal, 2) + ':1' : '-']);
    lines.push(['간호사 비율(2/3 가산 여부)', realCount > 0 ? fmt((rnReal / realCount) * 100, 0) + '%' : '-']);
    lines.push([]);
    lines.push(['이름', '직종', '고용형태', '계약주시간', '근무표 산출(h)', '출퇴근기록(h)', '판정 실근무(h)', '주 환산(h)', '인정 인원', '위험 사유', '조치']);

    rows.forEach(({ p, a }) => {
      lines.push([
        p.name || '(이름 없음)',
        p.role === 'RN' ? '간호사' : '간호조무사',
        p.emp === 'full' ? '정규직' : p.emp === 'temp' ? '기간제' : '단시간',
        numOf(p.contractWeek),
        fmt(a.plan), a.clock > 0 ? fmt(a.clock) : '', fmt(a.judged), fmt(a.weekly),
        fmt(a.recognized, 2),
        a.reasons.join(' / ') || '이상 없음',
        a.fixes.join(' / '),
      ]);
    });
    lines.push([]);
    lines.push(['※ 입력값 기반 사전 점검 결과입니다. 최종 등급·환수 여부는 심평원 산정기준과 현지확인 결과에 따릅니다.']);

    download(`간호등급_사전점검_${(state.hospital || '요양병원').replace(/[\\/:*?"<>|\s]/g, '')}_${dstr}.csv`, toCSV(lines));
    toast('점검 결과 CSV를 내려받았습니다');
  }

  /* ---------------- 파일 업로드 ---------------- */
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'csvInput') return;
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await readSmart(file);
      const rows = parseCSV(text);
      const people = rowsToPeople(rows);
      if (!people.length) { toast('행을 찾지 못했습니다 — 첫 줄이 머리글인지 확인해 주세요'); return; }
      state.people = people;
      save();
      renderRoster();
      renderResults();
      toast(`${people.length}명을 CSV에서 불러왔습니다${file.name ? ' · ' + file.name : ''}`);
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
    let row = [], cell = '', q = false;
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
  };

  function rowsToPeople(rows) {
    if (!rows.length) return [];
    const head = rows[0].map((h) => String(h).replace(/\s/g, '').toLowerCase());
    const idx = {};
    Object.keys(HEAD_MAP).forEach((k) => {
      idx[k] = head.findIndex((h) => HEAD_MAP[k].some((alias) => h === alias.toLowerCase() || h.includes(alias.toLowerCase())));
    });
    if (idx.name < 0) {
      // 머리글이 없으면 이름/직종/시간 순서로 가정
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
      return {
        id: uid(),
        name: pick(r, 'name'),
        role, emp,
        contractWeek: numOf(pick(r, 'contractWeek')) || (emp === 'part' ? 20 : 40),
        daily: numOf(pick(r, 'daily')),
        days: numOf(pick(r, 'days')),
        leave: numOf(pick(r, 'leave')),
        clock: numOf(pick(r, 'clock')) || '',
        duty: pick(r, 'duty'),
        longLeave: lv,
      };
    }).filter((p) => p.name || p.daily || p.days);
  }

  /* 시작 */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else boot();

  function boot() {
    const had = restore();
    syncControls();
    if (had && state.people.length) renderRoster();
    else $('#emptyHint').classList.remove('hide');
    renderResults();
  }
})();
