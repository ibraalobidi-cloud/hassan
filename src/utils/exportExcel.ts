import ExcelJS from 'exceljs';
import type { SchoolSettings } from '../types';
import type { WorkspaceAnalytics } from './analytics';

function triggerDownload(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportImpactReportExcel(
  settings: SchoolSettings,
  analytics: WorkspaceAnalytics,
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = settings.programName;
  wb.created = new Date();

  // Sheet 1: Summary
  const summarySheet = wb.addWorksheet('ملخص قياس الأثر', {
    views: [{ rightToLeft: true }],
  });
  summarySheet.columns = [
    { header: 'البند', key: 'label', width: 38 },
    { header: 'القيمة', key: 'value', width: 28 },
  ];
  summarySheet.addRows([
    { label: 'اسم البرنامج', value: settings.programName },
    { label: 'اسم المدرسة', value: settings.schoolName },
    { label: 'الصف الدراسي', value: settings.gradeLevel },
    { label: 'المعلمة المشرفة', value: settings.teacherDisplayName },
    { label: 'عدد الطالبات المشاركات', value: analytics.participatingStudentsCount },
    { label: 'متوسط الاختبار القبلي (%)', value: `${analytics.preTestAvg}%` },
    { label: 'متوسط الاختبار البعدي (%)', value: `${analytics.postTestAvg}%` },
    { label: 'مقدار التحسن بالنقاط', value: `${analytics.overallImpactPoints >= 0 ? '+' : ''}${analytics.overallImpactPoints}` },
    { label: 'نسبة التحسن النسبي (%)', value: `${analytics.overallImpactPercent >= 0 ? '+' : ''}${analytics.overallImpactPercent}%` },
    { label: 'متوسط الدرجات العام (%)', value: `${analytics.overallAverageScore}%` },
  ]);
  summarySheet.getRow(1).font = { bold: true };

  // Sheet 2: Students Results
  const studentsSheet = wb.addWorksheet('نتائج الطالبات والأثر', {
    views: [{ rightToLeft: true }],
  });
  studentsSheet.columns = [
    { header: 'الرمز', key: 'code', width: 14 },
    { header: 'اسم الطالبة', key: 'name', width: 28 },
    { header: 'الفصل', key: 'className', width: 20 },
    { header: 'القبلي (%)', key: 'pre', width: 14 },
    { header: 'الدورة الأولى (%)', key: 'c1', width: 16 },
    { header: 'الدورة الثانية (%)', key: 'c2', width: 16 },
    { header: 'البعدي (%)', key: 'post', width: 14 },
    { header: 'التحسن (نقاط)', key: 'delta', width: 16 },
    { header: 'نسبة التحسن (%)', key: 'deltaPct', width: 16 },
    { header: 'المتوسط العام (%)', key: 'overall', width: 16 },
  ];
  for (const row of analytics.studentRows) {
    studentsSheet.addRow({
      code: row.student.studentCode,
      name: row.student.name,
      className: row.className,
      pre: row.preScore !== null ? `${row.preScore}%` : 'لم يُجرَ',
      c1: row.cycle1Avg !== null ? `${row.cycle1Avg}%` : '—',
      c2: row.cycle2Avg !== null ? `${row.cycle2Avg}%` : '—',
      post: row.postScore !== null ? `${row.postScore}%` : 'لم يُجرَ',
      delta: row.deltaPoints !== null ? `${row.deltaPoints >= 0 ? '+' : ''}${row.deltaPoints}` : '—',
      deltaPct: row.deltaPercent !== null ? `${row.deltaPercent >= 0 ? '+' : ''}${row.deltaPercent}%` : '—',
      overall: `${row.overallAvg}%`,
    });
  }
  studentsSheet.getRow(1).font = { bold: true };

  // Sheet 3: Domains & Skills
  const skillsSheet = wb.addWorksheet('المجالات والمهارات', {
    views: [{ rightToLeft: true }],
  });
  skillsSheet.columns = [
    { header: 'المجال العلمي', key: 'domain', width: 30 },
    { header: 'المهارة الفرعية', key: 'skill', width: 36 },
    { header: 'نسبة الإتقان (%)', key: 'mastery', width: 18 },
    { header: 'إتقان الدورة 1 (%)', key: 'c1', width: 18 },
    { header: 'إتقان الدورة 2 (%)', key: 'c2', width: 18 },
    { header: 'التحسن بين الدورتين', key: 'delta', width: 20 },
  ];
  for (const sk of analytics.skillRows) {
    skillsSheet.addRow({
      domain: sk.domainName,
      skill: sk.skillName,
      mastery: `${sk.mastery}%`,
      c1: sk.cycle1Mastery !== null ? `${sk.cycle1Mastery}%` : '—',
      c2: sk.cycle2Mastery !== null ? `${sk.cycle2Mastery}%` : '—',
      delta: sk.improvementDelta !== null ? `${sk.improvementDelta >= 0 ? '+' : ''}${sk.improvementDelta}%` : '—',
    });
  }
  skillsSheet.getRow(1).font = { bold: true };

  const buf = await wb.xlsx.writeBuffer();
  triggerDownload(buf, `تقرير_نافس_العلوم_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function downloadStudentsTemplateExcel(): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('قائمة الطالبات', {
    views: [{ rightToLeft: true }],
  });
  ws.columns = [
    { header: 'اسم الطالبة', key: 'name', width: 32 },
    { header: 'رمز الطالبة', key: 'code', width: 18 },
    { header: 'الفصل', key: 'className', width: 24 },
  ];
  ws.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  triggerDownload(buf, 'نموذج_استيراد_الطالبات_نافس.xlsx');
}

export interface ImportedStudentRow {
  name: string;
  studentCode: string;
  className: string;
}

export async function parseStudentsFile(file: File): Promise<ImportedStudentRow[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return [];
    const results: ImportedStudentRow[] = [];
    for (let i = 0; i < lines.length; i++) {
      const cols = lines[i].split(/[,;]/).map((c) => c.replace(/^"|"$/g, '').trim());
      if (i === 0 && (cols[0].includes('اسم') || cols[0].toLowerCase().includes('name'))) {
        continue;
      }
      if (!cols[0]) continue;
      results.push({
        name: cols[0],
        studentCode: cols[1] || '',
        className: cols[2] || '',
      });
    }
    return results;
  }

  const buffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  const rows: ImportedStudentRow[] = [];
  ws.eachRow((row, rowNumber) => {
    const c1 = String(row.getCell(1).value ?? '').trim();
    const c2 = String(row.getCell(2).value ?? '').trim();
    const c3 = String(row.getCell(3).value ?? '').trim();
    if (rowNumber === 1 && (c1.includes('اسم') || c1.toLowerCase().includes('name'))) {
      return;
    }
    if (!c1) return;
    rows.push({
      name: c1,
      studentCode: c2,
      className: c3,
    });
  });
  return rows;
}
