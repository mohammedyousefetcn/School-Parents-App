# 2) الإشعارات الفورية (Cloudflare Worker مجاني)

يرسل الإشعار لولي الأمر فور تسجيل غياب ابنه، ولو كان التطبيق مغلقاً. الخطوات تُجرى مرة واحدة.

1. **توليد المفاتيح:** افتح `tools/vapid-keys.html` في المتصفح واضغط «توليد». ستحصل على مفتاح عام ومفتاح خاص (سري).
2. **إنشاء Worker:** في https://dash.cloudflare.com ← Workers & Pages ← Create ← **Hello World** ← Deploy ← Edit code، والصق محتوى `worker/push-worker.js` ثم Deploy.
3. **المتغيرات:** Settings ▸ Variables (أضفها كنص وفعّل Encrypt للسري):
   - `SECRET`: كلمة سرية طويلة من اختيارك
   - `VAPID_PUBLIC`: المفتاح العام
   - `VAPID_PRIVATE`: المفتاح الخاص
   - `VAPID_SUBJECT`: `mailto:بريدك@example.com`
4. **ربط الخادم:** في أعلى `Code.gs` اضبط:
   ```js
   WORKER_URL: 'https://اسم-الـworker.اسمك.workers.dev',
   WORKER_SECRET: 'نفس SECRET',
   VAPID_PUBLIC: 'المفتاح العام'
   ```
   ثم انشر إصداراً جديداً (الملف 1).
5. **على هاتف ولي الأمر:** صفحة الإشعارات ← «تفعيل الإشعارات». على iPhone يجب أولاً «إضافة إلى الشاشة الرئيسية» (iOS 16.4+).

التجربة: سجّل غياباً لطالب مرتبط بحساب ولي أمر مفعّل؛ يصل الإشعار خلال ثوانٍ. الإشعارات المرسلة لاشتراكات منتهية تُحذف تلقائياً.
