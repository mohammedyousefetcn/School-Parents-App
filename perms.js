'use strict';
/*PERMS_BEGIN*/
const ROLE = { admin: 'مدير النظام', principal: 'مدير المدرسة', assistant: 'معاون', counselor: 'مرشد تربوي', teacher: 'معلّم / مدرّس مادة', mentor: 'مربّي الصف', parent: 'ولي الأمر' };
const STAFF_ROLES = ['principal', 'assistant', 'counselor', 'teacher', 'mentor'];
const ACTIONS = [
  ['manageSchool', 'إعدادات المدرسة وهويتها'], ['manageStructure', 'المراحل والصفوف والشعب والمواد'], ['manageStudents', 'إدارة الطلبة'], ['manageStaff', 'إدارة الكادر وحساباته'],
  ['manageAssign', 'توزيع المعلمين والجدول الأسبوعي'], ['takeAttendance', 'تسجيل الحضور والغياب'], ['editAttendance', 'تعديل حضور مسجّل سابقاً'], ['deleteAttendance', 'حذف حضور مسجّل'],
  ['viewAttendanceAll', 'رؤية حضور كل الشعب'], ['manageExams', 'تعريف الامتحانات'], ['enterMarks', 'إدخال الدرجات'], ['viewMarksAll', 'رؤية درجات كل الشعب'],
  ['printCertificates', 'طباعة الشهادات'], ['manageHomework', 'الواجبات'], ['manageConduct', 'السلوك والملاحظات'], ['viewPrivateNotes', 'رؤية الملاحظات الإرشادية الخاصة'],
  ['sendNotices', 'إصدار التبليغات للأهل'], ['reviewExcuses', 'مراجعة أعذار الغياب'], ['manageParents', 'رموز تفعيل أولياء الأمور'], ['manageCards', 'هويات الطلبة (باركود/RFID)'],
  ['viewReports', 'التقارير'], ['exportData', 'تصدير Excel'], ['importData', 'استيراد Excel'], ['viewAudit', 'سجل التعديلات'],
  ['editLayout', 'ترتيب الواجهة بالسحب والإفلات'], ['managePerms', 'تحديد الصلاحيات'], ['forceLogout', 'إجبار مستخدمين على الخروج']
];
const _all = function () { var o = {}; ACTIONS.forEach(function (a) { o[a[0]] = true; }); return o; };
const DEFAULT_PERMS = {
  principal: Object.assign(_all(), { managePerms: false, forceLogout: false }),
  assistant: { manageStudents: true, manageAssign: true, takeAttendance: true, editAttendance: true, viewAttendanceAll: true, manageExams: true, viewMarksAll: true, printCertificates: true, manageHomework: true, manageConduct: true, sendNotices: true, reviewExcuses: true, manageParents: true, manageCards: true, viewReports: true, exportData: true, importData: true },
  counselor: { viewAttendanceAll: true, viewMarksAll: true, manageConduct: true, viewPrivateNotes: true, reviewExcuses: true, viewReports: true, exportData: true },
  teacher: { takeAttendance: true, editAttendance: true, enterMarks: true, manageHomework: true, manageConduct: true, viewReports: true, exportData: true },
  mentor: { takeAttendance: true, editAttendance: true, enterMarks: true, manageHomework: true, manageConduct: true, sendNotices: true, reviewExcuses: true, manageParents: true, printCertificates: true, viewReports: true, exportData: true }
};
/*PERMS_END*/
const PERM_ROLES = STAFF_ROLES;
const isAdmin = () => me() && me().role === 'admin';
/** الصلاحية حسب الدور والمدرسة (دون استثناء المستخدم) */
function permBase(role, a, sid) {
  const S = get('settings', 'main@' + (sid == null ? state.cur : sid)) || {};
  const p = (S.perms || {})[role];
  if (p && Object.prototype.hasOwnProperty.call(p, a)) return !!p[a];
  return !!(DEFAULT_PERMS[role] || {})[a];
}
function permOf(u, a) {
  if (!u) return false; if (u.role === 'admin') return true; if (u.role === 'parent') return false;
  const up = ((SET().userPerms) || {})[u.id];
  if (up && Object.prototype.hasOwnProperty.call(up, a)) return !!up[a];
  return permBase(u.role, a);
}
const can = a => permOf(me(), a);
/** صلاحية الاطلاع الكامل على كل الشعب (مدير المدرسة/المعاون/المرشد أو من مُنح الصلاحية) */
const seesAllSections = () => isAdmin() || can('viewAttendanceAll');
/** الشعب التي يتعامل معها المستخدم الحالي */
function mySections() {
  const all = live('sections');
  if (isAdmin() || seesAllSections()) return all;
  const u = me(), ids = new Set(live('assign').filter(a => a.userId === u.id).map(a => a.sectionId));
  return all.filter(s => ids.has(s.id) || s.mentorId === u.id);
}
/* مسمّى الدور يتبع نوع المدرسة وجنسها: ابتدائية «معلم/معلمة»، وغيرها «مدرس/مدرسة» */
const ROLE_FORMS = { principal: ['مدير', 'مديرة'], assistant: ['معاون', 'معاونة'], counselor: ['مرشد تربوي', 'مرشدة تربوية'], mentor: ['مربّي الصف', 'مربّية الصف'] };
const roleName = (r, sc) => {
  if (sc === undefined) { try { sc = typeof school === 'function' ? school() : null; } catch (e) { sc = null; } }
  if (!sc || !(r in ROLE_FORMS) && r !== 'teacher') return ROLE[r] || r;
  const f = r === 'teacher' ? (sc.type === 'primary' ? ['معلم', 'معلمة'] : ['مدرس', 'مدرسة']) : ROLE_FORMS[r];
  if (sc.gender === 'boys') return f[0];
  if (sc.gender === 'girls') return f[1];
  const m = f[0].split(' '), fm = f[1].split(' ');
  return (m[0] + '/ة' + (m.length > 1 ? ' ' + m.slice(1).join(' ') : '')).replace('مربّي/ة', 'مربّي/ة');
};
const permLabel = a => (ACTIONS.find(x => x[0] === a) || [a, a])[1];
