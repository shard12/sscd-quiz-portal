import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { normalizeUSN } from '@/lib/utils';

export function downloadStudentCSVTemplate() {
  const headers = ['full_name', 'usn', 'class_name', 'section_name', 'email', 'registration_status'];
  const sampleRows = [
    ['Aarav Kulkarni', '3SG24CS001', 'CSE 5th Sem', 'CSE 5A', 'aarav.k@sharnbasvauniversity.edu.in', 'registered'],
    ['Bhavana Patil', '3SG24CS002', 'CSE 5th Sem', 'CSE 5B', 'bhavana.p@sharnbasvauniversity.edu.in', 'registered'],
  ];
  const csv = Papa.unparse({ fields: headers, data: sampleRows });
  triggerBlobDownload(csv, 'sscd_student_import_template.csv', 'text/csv;charset=utf-8;');
}

/**
 * Parse and validate student CSV rows against existing students, classes, and sections.
 */
export function parseAndValidateStudentCSV(fileOrText, { existingStudents = [], classes = [], sections = [] }) {
  return new Promise((resolve, reject) => {
    Papa.parse(fileOrText, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, '_'),
      complete: (res) => {
        const existingUsnSet = new Set(existingStudents.map((s) => normalizeUSN(s.usn)));
        const seenInFile = new Set();

        const validRecords = [];
        const invalidRecords = [];

        res.data.forEach((raw, idx) => {
          const rowNumber = idx + 2;
          const full_name = String(raw.full_name || raw.name || '').trim();
          const usn = normalizeUSN(raw.usn || '');
          const classInput = String(raw.class_name || raw.class || '').trim();
          const sectionInput = String(raw.section_name || raw.section || '').trim();
          const email = String(raw.email || '').trim();
          const registration_status = String(raw.registration_status || 'registered').trim().toLowerCase();

          const errors = [];
          if (!full_name) errors.push('Missing full_name');
          if (!usn || usn.length < 4) errors.push('Invalid or missing USN');
          if (usn && existingUsnSet.has(usn)) errors.push(`Duplicate USN (already in roster: ${usn})`);
          if (usn && seenInFile.has(usn)) errors.push(`Duplicate USN within CSV (${usn})`);

          const matchedClass = classes.find(
            (c) => c.name.toLowerCase() === classInput.toLowerCase()
          );
          if (!matchedClass) {
            errors.push(`Unknown class "${classInput}"`);
          }

          const matchedSection = sections.find(
            (s) =>
              (!matchedClass || s.class_id === matchedClass.id) &&
              (s.code.toLowerCase() === sectionInput.toLowerCase() ||
                s.name.toLowerCase() === sectionInput.toLowerCase())
          );
          if (!matchedSection) {
            errors.push(`Unknown section "${sectionInput}" for class "${classInput}"`);
          }

          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            errors.push('Invalid email format');
          }

          if (!['registered', 'pending', 'suspended'].includes(registration_status)) {
            errors.push(`Invalid status "${registration_status}"`);
          }

          if (usn) seenInFile.add(usn);

          if (errors.length > 0) {
            invalidRecords.push({
              rowNumber,
              full_name,
              usn,
              class_name: classInput,
              section_name: sectionInput,
              email,
              errors,
            });
          } else {
            validRecords.push({
              rowNumber,
              full_name,
              usn,
              class_id: matchedClass.id,
              class_name: matchedClass.name,
              section_id: matchedSection.id,
              section_name: matchedSection.code || matchedSection.name,
              email,
              registration_status,
            });
          }
        });

        resolve({
          totalRows: res.data.length,
          validRecords,
          invalidRecords,
        });
      },
      error: (err) => reject(err),
    });
  });
}

export function exportStudentsCSV(students, filename = 'sscd_students_export.csv') {
  const rows = students.map((s) => ({
    'Full Name': s.full_name,
    USN: s.usn,
    Class: s.class_name || '',
    Section: s.section_name || '',
    Email: s.email || '',
    Status: s.registration_status,
  }));
  const csv = Papa.unparse(rows);
  triggerBlobDownload(csv, filename, 'text/csv;charset=utf-8;');
}

export function exportResultsCSV(results, filename = 'sscd_quiz_results.csv') {
  const rows = results.map((r) => ({
    Rank: r.rank ?? '—',
    'Student Name': r.student_name,
    USN: r.usn,
    Class: r.class_name,
    Section: r.section_name,
    'Marks Obtained': r.marks_obtained,
    'Maximum Marks': r.max_marks,
    Percentage: `${r.percentage}%`,
    Correct: r.correct_count,
    Incorrect: r.incorrect_count,
    Unanswered: r.unanswered_count,
    'Submission Status': r.attempt_status || 'submitted',
    Result: r.passed ? 'PASS' : 'FAIL',
    'Reference No': r.reference_number,
  }));
  const csv = Papa.unparse(rows);
  triggerBlobDownload(csv, filename, 'text/csv;charset=utf-8;');
}

export function exportResultsExcel({ quiz, results, absentStudents = [], analytics }, filename = 'sscd_consolidated_results.xlsx') {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['Sharnbasva University — SSCD Quiz Activity'],
    ['Quiz Title', quiz.title],
    ['Subject', quiz.subject],
    ['Total Registered', analytics.totalRegistered],
    ['Attempted', analytics.attemptedCount],
    ['Absent', analytics.absentCount],
    ['Average Marks', analytics.averageMarks],
    ['Median Marks', analytics.medianMarks],
    ['Highest Marks', analytics.highestMarks],
    ['Lowest Marks', analytics.lowestMarks],
    ['Pass Percentage', `${analytics.passPercentage}%`],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  const resultRows = results.map((r) => ({
    Rank: r.rank ?? '',
    'Student Name': r.student_name,
    USN: r.usn,
    Class: r.class_name,
    Section: r.section_name,
    'Marks Obtained': r.marks_obtained,
    'Max Marks': r.max_marks,
    'Percentage (%)': r.percentage,
    Correct: r.correct_count,
    Incorrect: r.incorrect_count,
    Unanswered: r.unanswered_count,
    Status: r.attempt_status || 'submitted',
    Result: r.passed ? 'PASS' : 'FAIL',
    'Reference No': r.reference_number,
  }));
  const wsResults = XLSX.utils.json_to_sheet(resultRows);
  XLSX.utils.book_append_sheet(wb, wsResults, 'Results');

  if (absentStudents.length > 0) {
    const absentRows = absentStudents.map((s) => ({
      'Student Name': s.full_name,
      USN: s.usn,
      Class: s.class_name,
      Section: s.section_name,
      Status: 'ABSENT',
    }));
    const wsAbsent = XLSX.utils.json_to_sheet(absentRows);
    XLSX.utils.book_append_sheet(wb, wsAbsent, 'Absent Students');
  }

  XLSX.writeFile(wb, filename);
}

function triggerBlobDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
