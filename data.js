'use strict';
/* المنطق المشترك: أنواع المدارس، الصفوف الافتراضية، سجلات الحضور، الأعذار، الإحصاءات */
const SCHOOL_TYPES = { primary: 'ابتدائية', intermediate: 'متوسطة', preparatory: 'إعدادية', secondary: 'ثانوية (متوسطة + إعدادية)' };
const GENDERS = { boys: 'بنين', girls: 'بنات', mixed: 'مختلطة' };
const DEFAULT_GRADES = {
  primary: ['الأول الابتدائي', 'الثاني الابتدائي', 'الثالث الابتدائي', 'الرابع الابتدائي', 'الخامس الابتدائي', 'السادس الابتدائي'],
  intermediate: ['الأول المتوسط', 'الثاني المتوسط', 'الثالث المتوسط'],
  preparatory: ['الرابع الإعدادي', 'الخامس العلمي', 'الخامس الأدبي', 'السادس العلمي', 'السادس الأدبي']
};
DEFAULT_GRADES.secondary = DEFAULT_GRADES.intermediate.concat(DEFAULT_GRADES.preparatory);
const DEFAULT_SUBJECTS = {
  primary: ['التربية الإسلامية', 'اللغة العربية', 'الرياضيات', 'العلوم', 'الاجتماعيات', 'اللغة الإنكليزية', 'التربية الفنية', 'التربية الرياضية'],
  intermediate: ['التربية الإسلامية', 'اللغة العربية', 'اللغة الإنكليزية', 'الرياضيات', 'العلوم', 'التاريخ', 'الجغرافية', 'الحاسوب', 'التربية الفنية', 'التربية الرياضية'],
  preparatory: ['التربية الإسلامية', 'اللغة العربية', 'اللغة الإنكليزية', 'الرياضيات', 'الفيزياء', 'الكيمياء', 'الأحياء', 'التاريخ', 'الجغرافية', 'الحاسوب']
};
DEFAULT_SUBJECTS.secondary = Array.from(new Set(DEFAULT_SUBJECTS.intermediate.concat(DEFAULT_SUBJECTS.preparatory)));
const STAGE_NAMES = { primary: 'المرحلة الابتدائية', intermediate: 'المرحلة المتوسطة', preparatory: 'المرحلة الإعدادية', secondary: 'المرحلة الثانوية' };
const DEFAULT_PERIODS = { primary: 6, intermediate: 7, preparatory: 7, secondary: 7 };
const WEEK = [0, 1, 2, 3, 4]; // الأحد–الخميس
const ST_LABEL = { present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'غياب بعذر' };
const CONDUCT_TYPES = { positive: 'سلوك إيجابي', negative: 'مخالفة سلوكية', note: 'ملاحظة', counsel: 'ملاحظة إرشادية' };
const EXAM_KINDS = ['امتحان شهري', 'امتحان يومي', 'امتحان نصف السنة', 'امتحان نهاية السنة', 'نشاط / واجب', 'مشاركة', 'اختبار تحريري'];

const gradeName = id => (get('grades', id) || {}).name || '—';
const sectionName = id => { const s = get('sections', id); if (!s) return '—'; return gradeName(s.gradeId) + ' / ' + s.name; };
const subjectName = id => (get('subjects', id) || {}).name || '—';
const userName = id => (get('users', id) || {}).name || '—';
const studentsOf = secId => live('students').filter(s => s.sectionId === secId && s.status !== 'left').sort(byName);
const periodsCount = () => SET().periods || DEFAULT_PERIODS[(school() || {}).type] || 7;
const attId = (sec, date, per) => sec + '|' + date + '|' + per;
const attRec = (sec, date, per) => get('attendance', attId(sec, date, per));
const attMode = () => SET().attMode || 'both'; // both | period | daily

/** غياب مجاز بعذر مقبول */
function excusedOn(studentId, date) {
  return live('excuses').some(e => e.studentId === studentId && e.status === 'approved' && e.from <= date && date <= (e.to || e.from));
}
function statusOf(rec, studentId, date) {
  if (!rec) return null;
  if ((rec.absent || []).includes(studentId)) return excusedOn(studentId, date || rec.date) ? 'excused' : 'absent';
  if ((rec.late || []).includes(studentId)) return 'late';
  return 'present';
}
/** إحصاءات طالب: أيام الغياب (يومي أو ≥ نصف الحصص المسجّلة) وحصص الغياب والتأخر */
function studentStats(studentId, from, to) {
  const st = get('students', studentId); if (!st) return null;
  const days = {}; let absP = 0, lateP = 0, excP = 0;
  live('attendance').filter(r => r.sectionId === st.sectionId && (!from || r.date >= from) && (!to || r.date <= to)).forEach(r => {
    const d = days[r.date] = days[r.date] || { daily: null, per: 0, absent: 0 };
    const isAbs = (r.absent || []).includes(studentId), isLate = (r.late || []).includes(studentId);
    if (+r.period === 0) d.daily = isAbs ? 'a' : isLate ? 'l' : 'p';
    else { d.per++; if (isAbs) { d.absent++; absP++; if (excusedOn(studentId, r.date)) excP++; } if (isLate) lateP++; }
  });
  let absDays = 0, excDays = 0, lateDays = 0, rec = 0;
  Object.keys(days).forEach(k => {
    const d = days[k]; rec++;
    const absent = d.daily === 'a' || (d.daily == null && d.per && d.absent * 2 >= d.per);
    if (absent) { absDays++; if (excusedOn(studentId, k)) excDays++; } else if (d.daily === 'l') lateDays++;
  });
  return { recorded: rec, absDays, excDays, lateDays, absPeriods: absP, latePeriods: lateP, excPeriods: excP, pct: rec ? Math.round((rec - absDays) / rec * 100) : 100 };
}
/** سجل تعديل */
function audit(table, recId, action, summary) {
  const u = me(); if (!u) return;
  saveRec('audit', { id: uid('a'), table, recId, action, summary, userId: u.id, userName: u.name, at: Date.now() });
}
function scoreOf(markRec, studentId) { const v = markRec && markRec.scores ? markRec.scores[studentId] : undefined; return v === undefined || v === null || v === '' ? null : Number(v); }
/** مجموع مادة لطالب ضمن فصل (نسبة مئوية من 100) */
function subjectTotal(studentId, subjectId, term) {
  const st = get('students', studentId); if (!st) return null;
  const sec = get('sections', st.sectionId); if (!sec) return null;
  let got = 0, max = 0, parts = [];
  live('exams').filter(e => e.gradeId === sec.gradeId && e.subjectId === subjectId && (!term || e.term === term) && !e.hidden).forEach(e => {
    const m = get('marks', e.id + '|' + st.sectionId), sc = scoreOf(m, studentId);
    parts.push({ exam: e, score: sc });
    if (sc !== null) { got += sc; max += Number(e.max); }
  });
  return { got, max, pct: max ? Math.round(got / max * 1000) / 10 : null, parts };
}
