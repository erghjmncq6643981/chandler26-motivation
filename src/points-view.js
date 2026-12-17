import { esc, photoIconSvg, subjTagClass, todayStr } from "./shared.js";
import { firstTaskDate, formatRecordDuration, getNetEarnedPoints, getNetSpentPoints, getTaskAwardedPoints, getTaskDuration, getTaskPhotos, getTaskRecordings, getTaskStatus, getTodayEarnedPoints, isPhotoExpired, isRecordingExpired, taskOccursOn, tasksForDate } from "./ledger.js";

export function pagePoints(child, state){
  const isParent = state.role === 'parent';
  const today = todayStr();
  const todayEarned = getTodayEarnedPoints(child);
  const redeemed = child.redemptions
    .filter(record => record.status === 'used' || record.status === 'pending')
    .reduce((total, record) => total + record.cost, 0);
  const sortedRewards = child.rewards.slice().sort((a,b) => state.rewardSort==='asc' ? a.cost - b.cost : b.cost - a.cost);
  const recMap = { 全部:'全部', 待使用:'pending', 已使用:'used', 已拒绝:'rejected' };
  const recs = state.recordFilter==='全部' ? child.redemptions : child.redemptions.filter(r => r.status === recMap[state.recordFilter]);

  let body = '';
  if(state.pointsSub === 'stats'){
    const inP = (ds,p) => {
      if(p==='today') return ds===todayStr(0);
      const d=new Date(ds+'T00:00:00'), now=new Date();
      if(p==='week'){ const st=new Date(now); st.setDate(now.getDate()-((now.getDay()+6)%7)); st.setHours(0,0,0,0); return d>=st; }
      if(p==='month') return d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth();
      return true;
    };
    const earnedSum = p => getNetEarnedPoints(child, ds => inP(ds, p));
    const spentSum = p => getNetSpentPoints(child, ds => inP(ds, p));
    const periods = [{k:'今日',p:'today'},{k:'本周',p:'week'},{k:'本月',p:'month'},{k:'累计',p:'all'}];
    body = `<div class="grid-2">
      <div class="card"><div class="card-h"><h2>📈 积分获得</h2></div><div style="display:grid;grid-template-columns:repeat(4,1fr);text-align:center">${periods.map(g=>`<div><b style="font-size:20px;color:var(--green)">${earnedSum(g.p)}</b><div style="font-size:11px;color:var(--sub)">${g.k}</div></div>`).join('')}</div></div>
      <div class="card"><div class="card-h"><h2>📉 积分消耗</h2></div><div style="display:grid;grid-template-columns:repeat(4,1fr);text-align:center">${periods.map(g=>`<div><b style="font-size:20px;color:#FF7043">${spentSum(g.p)}</b><div style="font-size:11px;color:var(--sub)">${g.k}</div></div>`).join('')}</div></div>
    </div>
    <div class="card"><div class="card-h"><h2>积分流水明细</h2><span style="font-size:12px;color:var(--sub)">${child.pointLogs.length} 条</span></div>
      ${child.pointLogs.slice(0,30).map(l=>`<div class="grp-item" style="cursor:default"><span class="gi">${l.icon||'⭐'}</span><div class="gt">${esc(l.reason)}<div style="font-size:11px;color:var(--sub);font-weight:400;margin-top:2px">${esc(l.ts||l.date)}</div></div><b style="color:${l.type==='earn'?'var(--green)':'#FF7043'};font-size:15px">${l.type==='earn'?'+':'-'}${l.amount}</b></div>`).join('') || '<div class="empty"><p>暂无流水</p></div>'}
    </div>`;
  } else if(state.pointsSub === 'history'){
    const recentDays = Array.from({ length: 365 }, (_, offset) => {
      const day = todayStr(-offset);
      const tasks = tasksForDate(child, day);
      return { total: tasks.length, done: tasks.filter(task => getTaskStatus(task, day) === 'done').length };
    });
    const statDays = n => {
      const days = recentDays.slice(0, n);
      return days.reduce((sum, day) => sum + day.done, 0) + '/' +
        days.reduce((sum, day) => sum + day.total, 0);
    };
    let list = child.tasks;
    if(state.dynSubject !== '全部') list = list.filter(t => t.subject === state.dynSubject);
    if(state.dynKey) list = list.filter(t => t.title.includes(state.dynKey) || (t.detail||'').includes(state.dynKey));
    const groups = Object.create(null);
    list.forEach(task => {
      const days = new Set([firstTaskDate(task)].filter(Boolean));
      if (task.repeat) {
        if (taskOccursOn(task, today)) days.add(today);
        for (const [day, status] of Object.entries(task.completions || {})) {
          if (status === 'done') days.add(day);
        }
      }
      for (const day of days) (groups[day] ||= []).push(task);
    });
    const dates = Object.keys(groups).sort((a,b)=>b.localeCompare(a));

    body = `<div class="card" style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">
      ${[['近 7 天',statDays(7)],['近 30 天',statDays(30)],['近 365 天',statDays(365)]].map(x=>`<div style="background:#FFFBF5;border-radius:12px;padding:12px;text-align:center"><b style="font-size:18px;color:var(--green)">${x[1]}</b><div style="font-size:11px;color:var(--sub);margin-top:2px">${x[0]}</div></div>`).join('')}
    </div>
    <div class="card">
      <div style="display:flex;gap:8px;margin-bottom:14px">
        <select id="dynSubSelect" style="width:130px;border:1px solid #E2E3E8;border-radius:10px;padding:8px">
          ${['全部',...child.subjects].map(s=>`<option value="${esc(s)}" ${state.dynSubject===s?'selected':''}>${s==='全部'?'全部科目':esc(s)}</option>`).join('')}
        </select>
        <input type="text" id="dynKeyInput" value="${esc(state.dynKey)}" placeholder="搜索作业关键字" style="flex:1;border:1px solid #E2E3E8;border-radius:10px;padding:8px 12px">
        <button class="btn btn-pri btn-sm" data-a="dynsearch">搜索</button>
      </div>
      ${dates.length ? dates.map(d => {
        const ds = groups[d];
        const done = ds.filter(t => getTaskStatus(t, d) === 'done').length;
        return `<div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;padding:6px 0;color:#444"><span>📅 ${d}</span><span style="color:${done===ds.length?'var(--green)':'var(--ora-3)'}">${done}/${ds.length} 项</span></div>
          ${ds.map(t=>{
            const completed = getTaskStatus(t, d) === 'done';
            const points = completed ? getTaskAwardedPoints(t, d) : t.points;
            const dur = getTaskDuration(t, d);
            const recs = getTaskRecordings(t, d);
            const totalRecSec = recs.reduce((sum, item) => sum + (Number(item.durationSec) || 0), 0);
            const allPurged = recs.length > 0 && recs.every(item => item.audioPurged || isRecordingExpired(item, d));
            const recBadge = recs.length
              ? (allPurged
                ? `<button class="rec-btn rec-purged" data-a="openrecordmodal" data-v="${esc(t.id)}" data-date="${esc(d)}">🎧 已录·已清理</button>`
                : `<button class="rec-btn has-rec" data-a="openrecordmodal" data-v="${esc(t.id)}" data-date="${esc(d)}">🎧 ${recs.length > 1 ? `${recs.length}段 ` : ''}${formatRecordDuration(totalRecSec)}</button>`)
              : '';
            const photos = getTaskPhotos(t, d);
            const allPhotosPurged = photos.length > 0 && photos.every(item => item.photoPurged || isPhotoExpired(item, d));
            const photoBadge = photos.length
              ? (allPhotosPurged
                ? `<button class="photo-btn rec-purged" data-a="openphotomodal" data-v="${esc(t.id)}" data-date="${esc(d)}" aria-label="查看作业照片状态" title="已清理">${photoIconSvg(13)}<span>已清理</span></button>`
                : `<button class="photo-btn has-photo" data-a="openphotomodal" data-v="${esc(t.id)}" data-date="${esc(d)}" aria-label="查看作业照片（${photos.length}张）" title="查看作业照片">${photoIconSvg(13)}<span>${photos.length}</span></button>`)
              : '';
            return `<div style="padding:8px 10px;background:#FAFAFC;border-radius:10px;margin-bottom:6px;display:flex;align-items:center;gap:8px;font-size:13px"><span>${completed?'✅':'⏳'}</span><span class="tag ${subjTagClass(t.subject)}">${esc(t.subject)}</span><span style="flex:1;overflow-wrap:anywhere">${esc(t.title)}</span>${recBadge}${photoBadge}${dur?`<span class="tag gray">⏱ ${dur}分钟</span>`:''}<span style="color:var(--sub);font-size:11px">+${points}</span></div>`;
          }).join('')}
        </div>`;
      }).join('') : '<div class="empty"><p>没有匹配记录</p></div>'}
    </div>`;
  } else if(state.pointsSub === 'shop'){
    body = `<div class="card">
      <div class="card-h">
        <h2>可兑换奖励</h2>
        <div class="card-actions">
          <button class="link-btn" data-a="sortreward">${state.rewardSort==='asc'?'积分低→高':'积分高→低'} ⇄</button>
          ${isParent?'<button class="btn btn-gho btn-sm" data-a="openreward">＋ 添加奖励</button>':''}
        </div>
      </div>
      ${sortedRewards.length ? `<div class="reward-grid">${sortedRewards.map(r=>`<div class="rg-card">
        ${r.category?`<span class="rg-tag">${esc(r.category)}</span>`:''}
        ${isParent?`<button class="rg-edit" data-a="openreward" data-v="${r.id}">✎</button>`:''}
        <div class="rg-ic">${r.icon}</div>
        <div class="rg-name">${esc(r.name)}</div>
        <div class="rg-desc">${esc(r.desc||'')}</div>
        <div class="rg-bot">
          <span class="cost">◈ ${r.cost}</span>
          ${isParent
            ? `<button class="btn btn-gray btn-sm" data-a="delreward" data-v="${r.id}">删除</button>`
            : `<button class="btn ${child.points.balance>=r.cost?'btn-pri':'btn-gray'} btn-sm" data-a="redeem" data-v="${r.id}" ${child.points.balance<r.cost?'disabled':''}>兑换</button>`}
        </div>
      </div>`).join('')}</div>` : '<div class="empty"><div class="ei">🎁</div><p>暂无奖励</p></div>'}
    </div>
    <div class="card">
      <div class="card-h"><h2>兑换记录</h2></div>
      <div class="chips">${['全部','待使用','已使用','已拒绝'].map(s=>`<button class="chip ${state.recordFilter===s?'on':''}" data-a="recfilter" data-v="${s}">${s}</button>`).join('')}</div>
      ${recs.length ? recs.map(r=>{
        const map = { pending:['待使用',''], used:['已使用','g'], rejected:['已拒绝','gray'] };
        return `<div class="grp-item" style="cursor:default">
          <span class="gi">${r.icon}</span>
          <div class="gt">${esc(r.name)}<div style="font-size:11px;color:var(--sub);font-weight:400">${r.date} · ${r.cost} 积分</div></div>
          <span class="tag ${map[r.status][1]}">${map[r.status][0]}</span>
          ${isParent && r.status==='pending' ? `<button class="btn btn-green btn-sm" data-a="userecord" data-v="${r.id}">已使用</button><button class="btn btn-danger btn-sm" data-a="rejectrecord" data-v="${r.id}">拒绝退分</button>` : ''}
        </div>`;
      }).join('') : '<div class="empty"><div class="ei">🧾</div><p>暂无兑换记录</p></div>'}
    </div>`;
  } else {
    const prizes = ['⭐ +10分','🌟 +5分','🎉 +20分','🏅 +15分','🔁 再来一次','💎 +30分'];
    body = `<div class="card" style="text-align:center">
      <div class="card-h"><h2>🎰 幸运抽奖</h2><span style="font-size:13px;color:var(--ora-3);font-weight:700">20 积分 / 次</span></div>
      <div class="wheel-wrap">
        <div class="wheel-ptr"></div>
        <div class="wheel" id="wheel" style="background:conic-gradient(#FFE0B2 0deg 60deg,#FFF4E3 60deg 120deg,#FFE0B2 120deg 180deg,#FFF4E3 180deg 240deg,#FFE0B2 240deg 300deg,#FFF4E3 300deg 360deg)">
          <div class="wheel-labels">${prizes.map((p,i)=>`<div style="transform:rotate(${i*60+30}deg) translateY(-82px) rotate(${-i*60-30}deg)">${p}</div>`).join('')}</div>
        </div>
        <button class="wheel-btn" data-a="dolottery">抽奖</button>
      </div>
      <div style="font-size:13px;color:var(--sub);margin-top:8px">可用积分：<b style="color:var(--ora-2)" id="lotteryBal">${child.points.balance}</b></div>
    </div>`;
  }

  return `<div class="card">
    <div class="card-h">
      <h2>${esc(child.name)} · 积分账户</h2>
      ${isParent?'<button class="btn btn-gho btn-sm" data-a="openmanualpts">⚖️ 手动调分</button>':''}
    </div>
    <div class="stats-strip">
      <div class="stat-box"><b>+${todayEarned}</b><span>今日获得</span></div>
      ${isParent
        ? `<button type="button" class="stat-box stat-box-btn" data-a="openmanualpts" title="点击增减可用积分"><b>${child.points.balance}</b><span>可用积分 ✎</span></button>`
        : `<div class="stat-box"><b>${child.points.balance}</b><span>可用积分</span></div>`}
      <div class="stat-box"><b>${redeemed}</b><span>已兑积分</span></div>
      <div class="stat-box"><b>${child.points.earned}</b><span>累计积分</span></div>
    </div>
    ${child.points.shortfall > 0 ? `<p style="margin-top:10px;color:var(--sub);font-size:12px">历史超支 ${child.points.shortfall} 分，将从后续入账积分中抵扣</p>` : ''}
  </div>
  <div class="seg2" style="margin-bottom:14px">
    <button class="${state.pointsSub==='stats'?'on':''}" data-a="pointssub" data-v="stats">📈 积分统计</button>
    <button class="${state.pointsSub==='history'?'on':''}" data-a="pointssub" data-v="history">📊 作业历史</button>
    <button class="${state.pointsSub==='shop'?'on':''}" data-a="pointssub" data-v="shop">🎁 兑换商城</button>
    <button class="${state.pointsSub==='lottery'?'on':''}" data-a="pointssub" data-v="lottery">🎉 幸运抽奖</button>
  </div>
  ${body}`;
}
