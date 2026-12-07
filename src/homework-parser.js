import { uid } from "./shared.js";

/* ===== 群作业示例 ===== */
export const SAMPLE_CN = `今日作业:
语文-老师 2026年12月02号 星期三 13:27
行规作业: 顶书静坐10分钟，要求做到头正、肩平、臂展、足安。
语文作业:
1、复习《乌鸦喝水》。2号本签名。练习卷签名。明交。
2、预习《雨点儿》
3、每日积累:
课文例句1: 瓶子里的水渐渐升高了。
仿写例句:
弟弟渐渐长大了。小树渐渐长高了。太阳渐渐落山了。天空渐渐变黑了。
课文例句2: 一只乌鸦口渴了，到处找水喝。
仿写例句:
一只小鸟肚子饿了，到处找水喝。
春天来了，到处鸟语花香。
4、亲子阅读15分钟，共同阅读一个小故事。
5、明天上交两份用餐回执。
明天默写参考:
乌鸦  乌云  办法  办公  开办  多少  多人  许多  石子  石头  山石  日出   出口  出去  出门  出厂  一只  方法  只是  只好  只有
句子：乌鸦把小石子一颗一颗地放进瓶子里。
2号本全对: 17.22.
练习卷最高星: 1.12.15.22.26.29.`;

export const SAMPLE_EN = `1、朗读课文
2、朗读单词表（核心单词拼读）`;

export const SAMPLE_MATH = `自主练习口算参考：
15+2=     5+14=    11+7=
6+12=     17-2=    10+10=
18-5=     19-8=    14-4=
15-2=     16-6=    20-10=
15+2-3=   16+3-5=    5+5+5=
10+9-9=   18-8+5=   10-10+10=`;

/* ===== 离线群作业智能解析引擎 ===== */
function normalizeSectionSubject(line, availableSubjects){
  const m = line.match(/^(?:【)?(语文|数学|英语|行规|体育|音乐|美术|科学|道法|其他|其它)(?:作业|任务)?(?:】)?\s*[:：]\s*(.*)$/);
  if(!m) return null;
  let subj = m[1] === '其它' ? '其他' : m[1];
  if(subj === '行规' && Array.isArray(availableSubjects) && !availableSubjects.includes('行规')) subj = '其他';
  return { subject: subj, rest: (m[2]||'').trim(), rawLabel: m[1] };
}

export function guessSubjectByText(text, fallbackSubject){
  if(/口算|算术|加减|乘除|应用题|几何|计算|数学/.test(text) || /\d+\s*[+\-×÷*/]\s*\d+\s*=/.test(text)) return '数学';
  if(/单词|拼读|abc|ABC|[Uu]nit|英文|英语|英语书/.test(text)) return '英语';
  if(/生字|抄写|古诗|默写|仿写|组词|造句|日记|乌鸦|雨点儿|语文/.test(text)) return '语文';
  if(/行规|静坐|坐姿|整理书包/.test(text)) return '其他';
  return fallbackSubject || '语文';
}

function countEquations(line){
  const matches = line.match(/\d+(?:\s*[+\-×÷*/]\s*\d+)+\s*=/g);
  return matches ? matches.length : 0;
}

function isEquationDominantLine(line){
  const cnt = countEquations(line);
  if(cnt >= 2) return true;
  if(cnt === 1 && /^[\d\s+\-×÷*/=()]+$/.test(line.trim())) return true;
  return false;
}

function isIgnoredMetaOrPraiseLine(line){
  const t = line.trim();
  if(!t) return true;
  if(/^(今日作业|作业详情|家庭作业|作业通知|温馨提示)\s*[:：]?$/i.test(t)) return true;
  if(/^(?:[一-龥A-Za-z]+[-—])?[一-龥A-Za-z0-9_]*老师\s*\d{4}年/.test(t)) return true;
  if(/^\d{4}年\d{1,2}月\d{1,2}[日号].*星期[一二三四五六日天]/.test(t)) return true;
  if(/^[\w.\-]+\s+\d{4}年\d{1,2}月\d{1,2}[日号]/.test(t)) return true;
  if(!isEquationDominantLine(t) && /(全对|最高星|表扬|名单|学号|过关|红花榜|星星榜)\s*[:：]/.test(t)) return true;
  if(!isEquationDominantLine(t) && /^.{1,14}[:：]\s*(?:\d+[.、,\s]+){2,}\d*\.?$/.test(t)) return true;
  return false;
}

function isReferenceBlockHeader(line){
  return /^(?:明天)?(?:默写参考|听写参考|背诵参考|预习参考|每日积累参考|练习参考|知识要点)\s*[:：]?\s*$/.test(line.trim());
}

function isMathBlockHeader(line){
  return /^(?:自主练习)?(?:口算|计算|算式)(?:练习|参考|题)?\s*[:：]?\s*$/.test(line.trim());
}

export function parseHomeworkText(rawText, defaultSubject='auto', availableSubjects=['语文','数学','英语','其他'], defaultPoints=10){
  const lines = String(rawText || '').replace(/\r\n/g,'\n').split('\n');
  const tasks = [];
  const ignored = [];
  let sectionSubject = null;
  let activeTask = null;
  let pendingMathHeader = '';
  const fallbackSubj = defaultSubject && defaultSubject !== 'auto' ? defaultSubject : null;

  const pushTask = (title, subject, detail='') => {
    const cleanTitle = title.trim().replace(/[:：]+$/,'');
    if(!cleanTitle) return null;
    const resolvedSubj = subject || sectionSubject || fallbackSubj || guessSubjectByText(cleanTitle + '\n' + detail, '语文');
    const item = { id: uid(), enabled: true, subject: resolvedSubj, title: cleanTitle, detail: detail.trim(), points: defaultPoints };
    tasks.push(item);
    return item;
  };

  for(let i=0; i<lines.length; i++){
    const line = lines[i].trim();
    if(!line) continue;

    if(isIgnoredMetaOrPraiseLine(line)){ ignored.push(line); continue; }

    const sec = normalizeSectionSubject(line, availableSubjects);
    if(sec){
      activeTask = null; pendingMathHeader = '';
      if(!sec.rest){ sectionSubject = sec.subject; continue; }
      const titlePrefix = sec.rawLabel === '行规' && sec.subject === '其他' ? '行规：' : '';
      activeTask = pushTask(titlePrefix + sec.rest, sec.subject, '');
      continue;
    }

    if(isMathBlockHeader(line)){
      pendingMathHeader = line.replace(/[:：]+$/,'');
      activeTask = null;
      continue;
    }

    if(isEquationDominantLine(line)){
      const eqCount = countEquations(line);
      if(activeTask && activeTask._isMathBlock){
        activeTask.detail = (activeTask.detail ? activeTask.detail + '\n' : '') + line;
        activeTask._eqCount += eqCount;
        activeTask.title = `${activeTask._baseTitle}（${activeTask._eqCount}题）`;
      } else {
        const base = pendingMathHeader || '口算练习';
        pendingMathHeader = '';
        activeTask = pushTask(`${base}（${eqCount}题）`, '数学', line);
        activeTask._isMathBlock = true;
        activeTask._baseTitle = base;
        activeTask._eqCount = eqCount;
      }
      continue;
    }

    if(isReferenceBlockHeader(line)){
      const refTitle = line.replace(/[:：]+$/,'');
      const refSubj = sectionSubject || fallbackSubj || guessSubjectByText(refTitle, '语文');
      activeTask = pushTask(refTitle, refSubj, '');
      continue;
    }

    const numMatch = line.match(/^[（(]?(\d{1,2})[、.)）]\s*(.+)$/);
    if(numMatch){
      pendingMathHeader = '';
      const content = numMatch[2].trim();
      const subj = sectionSubject || fallbackSubj || guessSubjectByText(content, '语文');
      activeTask = pushTask(content, subj, '');
      continue;
    }

    if(activeTask){
      activeTask.detail = activeTask.detail ? (activeTask.detail + '\n' + line) : line;
      continue;
    }

    const subj = sectionSubject || fallbackSubj || guessSubjectByText(line, '语文');
    activeTask = pushTask(line, subj, '');
  }

  tasks.forEach(t => { delete t._isMathBlock; delete t._baseTitle; delete t._eqCount; });
  return { tasks, ignored };
}
