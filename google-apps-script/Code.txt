/*
  Èclat Sweet — سجل الطلبات التلقائي (Google Sheets + Apps Script)

  خطوات الإعداد مرة واحدة فقط (بالعربي البسيط):
  1. افتحي https://script.google.com وسجّلي الدخول بحساب Google نفسه اللي تستخدمينه.
  2. اضغطي «مشروع جديد» (New project).
  3. احذفي الكود الموجود، والصقي هذا الملف كاملاً مكانه.
  4. بدّلي المفتاحين في السطرين تحت بكلمتين مختلفتين من اختيارك
     (مثلاً: eclat_write_7482 و eclat_read_3915) — اكتبيهما في مفكرة لأنك بتحتاجينهما في لوحة المدير.
  5. اضغطي أيقونة «نشر» (Deploy) ← «نشر جديد» (New deployment).
  6. تحت «اختر نوع النشر» اختاري «تطبيق ويب» (Web app).
  7. «التنفيذ باسم» اختاري: «أنا» (Me).
  8. «من لديه حق الوصول» اختاري: «أي شخص» (Anyone) — لازم كذا عشان الموقع يقدر يسجّل الطلبات.
  9. اضغطي «نشر»، ثم وافقي على الأذونات، وانسخي رابط «تطبيق الويب» (ينتهي بـ /exec).
  10. في موقع Èclat Sweet: لوحة المدير ← «التقارير» ← الصقي الرابط والمفتاحين ← «حفظ واختبار الربط».

  الجدول يُنشأ تلقائياً في Google Drive باسم «طلبات اكلات سويت» من أول طلب،
  ولا أحد يقدر يفتحه إلا صاحبة الحساب. لا تشاركي رابط الجدول ولا مفتاح العرض.
*/

const SHEET_NAME = 'طلبات اكلات سويت';
const WRITE_KEY = 'غيّري_مفتاح_التسجيل_1';
const READ_KEY = 'غيّري_مفتاح_العرض_2';

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create(SHEET_NAME);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(['التوقيت', 'اليوم', 'عدد الطلبات', 'الإجمالي', 'تاريخ التوصيل', 'المصدر']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonOutput_(obj, callback) {
  const text = JSON.stringify(obj);
  if (callback && /^[A-Za-z0-9_$.]+$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + text + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(text)
    .setMimeType(ContentService.MimeType.JSON);
}

/* يستقبل الطلبات المؤكدة من الموقع من أي جهاز */
function doPost(e) {
  try {
    let data = {};
    if (e && e.postData && e.postData.contents) {
      try {
        data = JSON.parse(e.postData.contents);
      } catch (err) {
        data = e.parameter || {};
      }
    } else {
      data = (e && e.parameter) || {};
    }

    if (String(data.writeKey || '').trim() !== WRITE_KEY) {
      return jsonOutput_({ ok: false, error: 'مفتاح التسجيل غير صحيح' });
    }

    const day = String(data.day || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      return jsonOutput_({ ok: false, error: 'التاريخ غير صحيح' });
    }
    const total = Math.round((Number(data.total) || 0) * 100) / 100;
    const count = Math.max(1, Math.min(999, Math.floor(Number(data.count) || 1)));
    const deliveryDate = /^\d{4}-\d{2}-\d{2}$/.test(String(data.deliveryDate || ''))
      ? String(data.deliveryDate) : '';
    const at = String(data.at || '').trim().slice(0, 40) || new Date().toISOString();
    const source = String(data.source || 'site').trim().slice(0, 20);

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      getSheet_().appendRow([at, day, count, total, deliveryDate, source]);
    } finally {
      lock.releaseLock();
    }
    return jsonOutput_({ ok: true });
  } catch (error) {
    return jsonOutput_({ ok: false, error: String(error && error.message ? error.message : error) });
  }
}

/* يُرجع السجل للوحة المدير فقط (بمفتاح العرض)، ويدعم JSONP عشان يشتغل من أي متصفح */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const callback = String(params.callback || '');
    if (String(params.readKey || '').trim() !== READ_KEY) {
      return jsonOutput_({ ok: false, error: 'مفتاح العرض غير صحيح' }, callback);
    }

    if (String(params.action || 'stats') === 'clear') {
      const sheet = getSheet_();
      const last = sheet.getLastRow();
      if (last > 1) sheet.deleteRows(2, last - 1);
      return jsonOutput_({ ok: true }, callback);
    }

    const sheet = getSheet_();
    const last = sheet.getLastRow();
    const values = last > 1 ? sheet.getRange(2, 1, last - 1, 6).getValues() : [];
    const entries = values.map(function (row) {
      return {
        at: String(row[0] || ''),
        day: String(row[1] || ''),
        count: Math.max(0, Math.floor(Number(row[2]) || 0)),
        total: Math.round((Number(row[3]) || 0) * 100) / 100,
        deliveryDate: String(row[4] || ''),
        source: String(row[5] || '')
      };
    }).filter(function (item) { return /^\d{4}-\d{2}-\d{2}$/.test(item.day); });

    return jsonOutput_({ ok: true, entries: entries }, callback);
  } catch (error) {
    return jsonOutput_({ ok: false, error: String(error && error.message ? error.message : error) }, String(params.callback || ''));
  }
}
