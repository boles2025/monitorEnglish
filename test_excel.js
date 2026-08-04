function buildExcelHtml(studentsList) {
  let tableRows = studentsList.map(item => {
    const regDate = item.timestamp ? new Date(item.timestamp).toLocaleString('ar-EG') : '';
    const appDate = item.approvedAt ? new Date(item.approvedAt).toLocaleString('ar-EG') : 'لم يتم الإرسال';
    const statusAr = item.status === 'approved' ? 'تم الإرسال للاختبار' : 'في انتظار الإرسال';
    
    let examStatusAr = 'جاهز للاختبار';
    if (item.examStatus === 'completed') examStatusAr = 'تم الاختبار بنجاح (مكتمل)';

    return `
      <tr>
        <td style="mso-number-format:'\\@';">${escapeXml(item.studentCode || '')}</td>
        <td style="mso-number-format:'\\@';">${escapeXml(item.nationalId || '')}</td>
        <td>${escapeXml(item.studentName || '')}</td>
        <td>${escapeXml(item.college || '')}</td>
        <td>${escapeXml(item.examSubject || 'اختبار اللغة')}</td>
        <td>${escapeXml(statusAr)}</td>
        <td>${escapeXml(examStatusAr)}</td>
        <td>${escapeXml(regDate)}</td>
        <td>${escapeXml(appDate)}</td>
      </tr>
    `;
  }).join('');

  return `\uFEFF<html xmlns:o="urn:schemas-microsoft-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8">
<meta http-equiv="content-type" content="text/html; charset=UTF-8">
<!--[if gte mso 9]><xml>
<x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
<x:Name>سجل تقارير الطلاب</x:Name>
<x:WorksheetOptions><x:DisplayRightToLeft/></x:WorksheetOptions>
</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook>
</xml><![endif]-->
<style>
  body { font-family: 'Segoe UI', Tahoma, sans-serif; }
  table { border-collapse: collapse; width: 100%; direction: rtl; }
  th { background-color: #4f46e5; color: #ffffff; font-weight: bold; border: 1px solid #cbd5e1; padding: 8px; text-align: center; }
  td { border: 1px solid #cbd5e1; padding: 8px; text-align: right; }
  tr:nth-child(even) { background-color: #f8fafc; }
</style>
</head>
<body dir="rtl">
<table>
  <thead>
    <tr>
      <th>كود الطالب</th>
      <th>الرقم القومي</th>
      <th>اسم الطالب</th>
      <th>الكلية</th>
      <th>مادة الاختبار</th>
      <th>حالة الطلب</th>
      <th>حالة أداء الاختبار</th>
      <th>تاريخ التسجيل</th>
      <th>تاريخ الاعتماد</th>
    </tr>
  </thead>
  <tbody>
    ${tableRows}
  </tbody>
</table>
</body>
</html>`;
}

function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

console.log("Excel HTML Builder Ready!");
