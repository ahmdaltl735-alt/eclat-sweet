/* إعدادات عامة — لا حاجة لتعديل هذا الملف إلا لتغيير كلمة مرور المدير الافتراضية */
window.APP_CONFIG = {
  appName: "Èclat Sweet",
  version: "1.0.0",

  // رقم واتساب المتجر الافتراضي (يمكن تغييره من لوحة المدير أو من products.json)
  whatsapp: "970597828032",

  // معرف صفحة فيسبوك لماسنجر (m.me/<المعرف>)
  messenger: "Eclat.group",

  // العملة الافتراضية
  currency: "₪",

  // كلمة المرور الافتراضية للمدير هي: admin2026
  // هذا هو SHA-256 لها. لتغييرها من الكود: شغّل الأمر
  // node -e "console.log(require('crypto').createHash('sha256').update('كلمة_المرور_الجديدة').digest('hex'))"
  adminPasswordHash: "6051fc84a7a0d74c225fb18a496b09952da5642e60723ecae543298edd7d82d6",

  storage: {
    catalog: "matam.catalog.v1",
    cart: "matam.cart.v1",
    adminSession: "matam.admin.v1",
    password: "matam.password.v1",
    customerName: "matam.customer.v1",
    publish: "matam.publish.v1",
    publishToken: "matam.publish.token.v1",
    loyalty: "matam.loyalty.v1",
    orderLog: "matam.orders.v1",
    orderLogLast: "matam.orderlog.last.v1",
    reportReadKey: "matam.report.readkey.v1"
  }
};
