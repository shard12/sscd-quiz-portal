import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateTime, formatDurationSeconds } from '@/lib/utils';

const NAVY = [13, 27, 56];
const NAVY_LIGHT = [39, 70, 133];
const GOLD = [201, 147, 22];

/**
 * Loads any browser-supported image asset (JPG, PNG, WEBP, SVG) and converts it
 * to a PNG data URL with its natural dimensions so jsPDF preserves aspect ratio.
 */
async function loadImageAsset(assetPath, { fillWhiteBg = false } = {}) {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 2500);
      img.onload = () => {
        clearTimeout(timer);
        const w = img.naturalWidth || 320;
        const h = img.naturalHeight || 160;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        if (fillWhiteBg) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: w,
          height: h,
        });
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = assetPath;
    });
  } catch {
    return null;
  }
}

function drawUniversityHeader(doc, emblemAsset, subtitle) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 32, pageWidth, 1.5, 'F');

  if (emblemAsset?.dataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.circle(23, 16, 12, 'F');
    doc.addImage(emblemAsset.dataUrl, 'PNG', 12, 5, 22, 22);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('SHARNBASVA UNIVERSITY', emblemAsset ? 39 : 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(220, 229, 242);
  doc.text(subtitle || 'SSCD Quiz Activity — Official Examination Record', emblemAsset ? 39 : 14, 21);

  doc.setFontSize(8);
  doc.text(`Generated: ${formatDateTime(new Date().toISOString())}`, pageWidth - 14, 26, { align: 'right' });
}

function addPageNumbers(doc) {
  const pageCount = doc.internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Sharnbasva University • SSCD Quiz Portal • https://suk.edu.in/`,
      14,
      pageHeight - 8
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

/**
 * Separate Student Achievement Certificate PDF
 * Uses the 2nd uploaded university banner logo at the top and displays
 * ONLY the Activity Name, Student Name/USN, and Marks Obtained.
 */
export async function generateStudentCertificatePDF({ student, quiz, result }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm

  // Load the 2nd uploaded Sharnbasva University banner logo on white background
  const bannerAsset = await loadImageAsset('/assets/sharnbasva-banner.webp', { fillWhiteBg: true });

  // Clean ivory/white certificate canvas
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  // Double classic academic border (Navy outer, Gold inner)
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(2.2);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.9);
  doc.rect(14, 14, pageWidth - 28, pageHeight - 28);

  // Corner accent brackets
  doc.setFillColor(...NAVY);
  doc.rect(10, 10, 6, 6, 'F');
  doc.rect(pageWidth - 16, 10, 6, 6, 'F');
  doc.rect(10, pageHeight - 16, 6, 6, 'F');
  doc.rect(pageWidth - 16, pageHeight - 16, 6, 6, 'F');

  // 2nd Uploaded University Banner Logo centered at top
  let cursorY = 22;
  if (bannerAsset?.dataUrl) {
    const maxBannerW = 220;
    const maxBannerH = 38;
    const aspect = bannerAsset.width / bannerAsset.height;
    let drawW = maxBannerW;
    let drawH = drawW / aspect;
    if (drawH > maxBannerH) {
      drawH = maxBannerH;
      drawW = drawH * aspect;
    }
    const drawX = (pageWidth - drawW) / 2;
    doc.addImage(bannerAsset.dataUrl, 'PNG', drawX, cursorY, drawW, drawH);
    cursorY += drawH + 8;
  } else {
    doc.setFont('times', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(...NAVY);
    doc.text('SHARNBASVA UNIVERSITY', pageWidth / 2, cursorY + 12, { align: 'center' });
    cursorY += 24;
  }

  // Gold divider
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.7);
  doc.line(48, cursorY, pageWidth - 48, cursorY);
  cursorY += 13;

  // Certificate Title
  doc.setFont('times', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(...NAVY);
  doc.text('CERTIFICATE OF PARTICIPATION & MERIT', pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 11;

  // Activity Name (prominently displayed)
  const activityName = quiz.activity_title || quiz.title || 'SSCD Quiz Activity';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...GOLD);
  doc.text(activityName.toUpperCase(), pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 13;

  // Salutation
  doc.setFont('times', 'italic');
  doc.setFontSize(13);
  doc.setTextColor(71, 85, 105);
  doc.text('This is to certify that', pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 12;

  // Student Name & USN
  doc.setFont('times', 'bold');
  doc.setFontSize(23);
  doc.setTextColor(...NAVY);
  doc.text(student.full_name, pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(`USN: ${student.usn}`, pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 11;

  // Body line referencing Activity Name
  doc.setFont('times', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `has successfully participated in the ${activityName} (${quiz.title})`,
    pageWidth / 2,
    cursorY,
    { align: 'center' }
  );
  cursorY += 12;

  // Highlighted Marks Box (ONLY Marks & Activity focus)
  const boxW = 126;
  const boxH = 22;
  const boxX = (pageWidth - boxW) / 2;
  doc.setFillColor(240, 244, 249);
  doc.setDrawColor(...NAVY_LIGHT);
  doc.setLineWidth(0.6);
  doc.roundedRect(boxX, cursorY, boxW, boxH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('MARKS OBTAINED', pageWidth / 2, cursorY + 7, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...NAVY);
  doc.text(
    `${result.marks_obtained} / ${result.max_marks}`,
    pageWidth / 2,
    cursorY + 16.5,
    { align: 'center' }
  );

  // Signature & Verification Footer
  const footerY = pageHeight - 25;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.4);
  doc.line(30, footerY - 6, 86, footerY - 6);
  doc.line(pageWidth - 86, footerY - 6, pageWidth - 30, footerY - 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Course Coordinator', 58, footerY, { align: 'center' });
  doc.text('Controller of Examinations / HOD', pageWidth - 58, footerY, { align: 'center' });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Certificate Ref: ${result.reference_number}  •  Sharnbasva University (https://suk.edu.in/)`,
    pageWidth / 2,
    footerY,
    { align: 'center' }
  );

  doc.save(`${student.usn}_${(activityName || 'SSCD_Activity').replace(/\s+/g, '_')}_Certificate.pdf`);
}

/**
 * Individual Student Result PDF (Detailed Score Card)
 */
export async function generateStudentResultPDF({
  student,
  quiz,
  attempt,
  result,
  reviewQuestions = [],
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const emblemAsset = await loadImageAsset('/assets/sharnbasva-emblem.jpg');
  const pageWidth = doc.internal.pageSize.getWidth();

  drawUniversityHeader(doc, emblemAsset, `${quiz.activity_title || 'SSCD Quiz Activity'} — Individual Score Card`);

  // Title banner
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(quiz.title, 14, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Subject: ${quiz.subject || 'SSCD'}   |   Reference No: ${result.reference_number}`, 14, 50);

  // Student Details Table
  autoTable(doc, {
    startY: 55,
    theme: 'grid',
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: 30 },
    head: [['Candidate Information', 'Examination Details']],
    body: [
      [`Name: ${student.full_name}`, `Exam Date: ${formatDateTime(attempt.started_at)}`],
      [`USN: ${student.usn}`, `Submitted At: ${formatDateTime(attempt.submitted_at)}`],
      [`Class: ${student.class_name}`, `Duration Taken: ${formatDurationSeconds(attempt.time_taken_seconds)}`],
      [`Section: ${student.section_name}`, `Rank: ${result.rank ? `#${result.rank}` : '—'} (Section Rank: ${result.section_rank ? `#${result.section_rank}` : '—'})`],
    ],
  });

  // Score Summary Box
  const afterInfoY = doc.lastAutoTable.finalY + 8;
  autoTable(doc, {
    startY: afterInfoY,
    theme: 'striped',
    headStyles: { fillColor: NAVY_LIGHT, textColor: 255, fontStyle: 'bold', fontSize: 9 },
    bodyStyles: { fontSize: 9.5, halign: 'center' },
    head: [['Marks Obtained', 'Max Marks', 'Percentage', 'Correct', 'Incorrect', 'Unanswered', 'Result Status']],
    body: [[
      String(result.marks_obtained),
      String(result.max_marks),
      `${result.percentage}%`,
      String(result.correct_count),
      String(result.incorrect_count),
      String(result.unanswered_count),
      result.passed ? 'PASS' : 'FAIL',
    ]],
  });

  // Optional Question-wise Feedback if Answer Key is Enabled
  if (quiz.answer_key_visible && reviewQuestions.length > 0) {
    const reviewY = doc.lastAutoTable.finalY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...NAVY);
    doc.text('Question-wise Answer Key & Response Review', 14, reviewY);

    autoTable(doc, {
      startY: reviewY + 4,
      theme: 'grid',
      headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8, textColor: 30, cellPadding: 2.5 },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 85 },
        2: { cellWidth: 35 },
        3: { cellWidth: 35 },
        4: { cellWidth: 18, halign: 'center' },
      },
      head: [['#', 'Question', 'Your Answer', 'Correct Answer', 'Outcome']],
      body: reviewQuestions.map((q, idx) => [
        String(idx + 1),
        q.question_text,
        q.selected_labels?.length ? q.selected_labels.join(', ') : 'Unanswered',
        q.correct_labels?.join(', ') || '—',
        q.is_correct ? 'Correct' : q.selected_labels?.length ? 'Incorrect' : 'Skipped',
      ]),
    });
  }

  // Verification Footer Box
  const finalY = Math.min(doc.lastAutoTable.finalY + 14, doc.internal.pageSize.getHeight() - 25);
  doc.setDrawColor(203, 213, 225);
  doc.line(14, finalY, pageWidth - 14, finalY);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `This computer-generated score card is verified by the SSCD Quiz Portal. Ref: ${result.reference_number}`,
    14,
    finalY + 6
  );

  addPageNumbers(doc);
  doc.save(`${student.usn}_${quiz.subject || 'SSCD'}_Result.pdf`);
}

/**
 * Consolidated Teacher Result PDF
 */
export async function generateConsolidatedReportPDF({
  quiz,
  results,
  absentStudents = [],
  analytics,
  filterLabel = 'All Assigned Sections',
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const emblemAsset = await loadImageAsset('/assets/sharnbasva-emblem.jpg');

  drawUniversityHeader(doc, emblemAsset, `${quiz.activity_title || 'SSCD Quiz Activity'} — Consolidated Result Report`);

  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`${quiz.title} (${quiz.subject || 'SSCD'})`, 14, 43);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Scope: ${filterLabel}   |   Exam Window: ${formatDateTime(quiz.start_time)} – ${formatDateTime(quiz.end_time)}   |   Max Marks: ${quiz.total_marks}`,
    14,
    49
  );

  // KPI Summary Table
  autoTable(doc, {
    startY: 53,
    theme: 'grid',
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5, halign: 'center' },
    bodyStyles: { fontSize: 9, halign: 'center', fontStyle: 'bold' },
    head: [['Registered', 'Attempted', 'Absent', 'Average Marks', 'Median Marks', 'Highest', 'Lowest', 'Pass %']],
    body: [[
      String(analytics.totalRegistered),
      String(analytics.attemptedCount),
      String(analytics.absentCount),
      String(analytics.averageMarks),
      String(analytics.medianMarks),
      String(analytics.highestMarks),
      String(analytics.lowestMarks),
      `${analytics.passPercentage}%`,
    ]],
  });

  // Section-wise Summary
  if (analytics.sectionStats?.length > 0) {
    const secY = doc.lastAutoTable.finalY + 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...NAVY);
    doc.text('Section-wise Performance Summary', 14, secY);

    autoTable(doc, {
      startY: secY + 3,
      theme: 'striped',
      headStyles: { fillColor: NAVY_LIGHT, textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      head: [['Section', 'Registered', 'Attempted', 'Absent', 'Average Marks', 'Highest Marks', 'Pass %']],
      body: analytics.sectionStats.map((s) => [
        s.section,
        String(s.registered),
        String(s.attempted),
        String(s.absent),
        String(s.avgMarks),
        String(s.highestMarks),
        `${s.passPct}%`,
      ]),
    });
  }

  // Complete Ranked Student Result Table (repeated headers on every page)
  const tblY = doc.lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  doc.text('Complete Student Results & Rankings', 14, tblY);

  autoTable(doc, {
    startY: tblY + 3,
    theme: 'grid',
    showHead: 'everyPage',
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: 25 },
    head: [[
      'Rank', 'Student Name', 'USN', 'Section', 'Marks', 'Max', '%', 'Correct', 'Wrong', 'Skipped', 'Status', 'Result'
    ]],
    body: results.map((r) => [
      r.rank ? `#${r.rank}` : '—',
      r.student_name,
      r.usn,
      r.section_name,
      String(r.marks_obtained),
      String(r.max_marks),
      `${r.percentage}%`,
      String(r.correct_count),
      String(r.incorrect_count),
      String(r.unanswered_count),
      r.attempt_status || 'submitted',
      r.passed ? 'PASS' : 'FAIL',
    ]),
  });

  if (absentStudents.length > 0) {
    const absY = doc.lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...NAVY);
    doc.text(`Absent Students (${absentStudents.length})`, 14, absY);

    autoTable(doc, {
      startY: absY + 3,
      theme: 'striped',
      showHead: 'everyPage',
      headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      head: [['Student Name', 'USN', 'Class', 'Section', 'Status']],
      body: absentStudents.map((s) => [
        s.full_name,
        s.usn,
        s.class_name,
        s.section_name,
        'ABSENT',
      ]),
    });
  }

  addPageNumbers(doc);
  doc.save(`${quiz.subject || 'SSCD'}_${quiz.title.replace(/\s+/g, '_')}_Consolidated_Report.pdf`);
}
