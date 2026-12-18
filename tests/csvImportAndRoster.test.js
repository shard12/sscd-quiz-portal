import { describe, it, expect } from 'vitest';
import { parseAndValidateStudentCSV } from '@/utils/csvAndExcel';

describe('CSV Student Import & Duplicate USN Validation', () => {
  const classes = [{ id: 'cls_1', name: 'CSE 5th Sem' }];
  const sections = [
    { id: 'sec_a', class_id: 'cls_1', name: 'A', code: 'CSE 5A' },
    { id: 'sec_b', class_id: 'cls_1', name: 'B', code: 'CSE 5B' },
  ];
  const existingStudents = [
    { id: 'stu_1', full_name: 'Existing Student', usn: '3SG24CS001' },
  ];

  it('detects duplicate USNs (existing & in-file) and invalid rows while accepting valid records', async () => {
    const csvText = [
      'full_name,usn,class_name,section_name,email,registration_status',
      'New Student One,3SG24CS010,CSE 5th Sem,CSE 5A,one@sharnbasvauniversity.edu.in,registered',
      'Dup Existing,3sg24cs001,CSE 5th Sem,CSE 5A,dup1@sharnbasvauniversity.edu.in,registered',
      'Dup In File,3SG24CS010,CSE 5th Sem,CSE 5B,dup2@sharnbasvauniversity.edu.in,registered',
      'Bad Section,3SG24CS011,CSE 5th Sem,CSE 9Z,bad@sharnbasvauniversity.edu.in,registered',
    ].join('\n');

    const res = await parseAndValidateStudentCSV(csvText, {
      existingStudents,
      classes,
      sections,
    });

    expect(res.totalRows).toBe(4);
    expect(res.validRecords).toHaveLength(1);
    expect(res.validRecords[0].usn).toBe('3SG24CS010');
    expect(res.invalidRecords).toHaveLength(3);
    expect(res.invalidRecords[0].errors.join(' ')).toContain('Duplicate USN');
    expect(res.invalidRecords[1].errors.join(' ')).toContain('Duplicate USN within CSV');
    expect(res.invalidRecords[2].errors.join(' ')).toContain('Unknown section');
  });
});
