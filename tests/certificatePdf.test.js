import { describe, it, expect, vi, beforeEach } from 'vitest';

const textCalls = [];
const saveMock = vi.fn();

vi.mock('jspdf', () => {
  return {
    jsPDF: vi.fn().mockImplementation(() => ({
      internal: {
        pageSize: {
          getWidth: () => 297,
          getHeight: () => 210,
        },
        getNumberOfPages: () => 1,
      },
      setFillColor: vi.fn(),
      setDrawColor: vi.fn(),
      setLineWidth: vi.fn(),
      setFont: vi.fn(),
      setFontSize: vi.fn(),
      setTextColor: vi.fn(),
      rect: vi.fn(),
      roundedRect: vi.fn(),
      line: vi.fn(),
      circle: vi.fn(),
      addImage: vi.fn(),
      text: (...args) => textCalls.push(args[0]),
      save: saveMock,
      setPage: vi.fn(),
    })),
  };
});

import { generateStudentCertificatePDF } from '@/utils/pdfExport';

describe('Student Certificate PDF Generator', () => {
  beforeEach(() => {
    textCalls.length = 0;
    saveMock.mockClear();
    globalThis.Image = class {
      set src(_val) {
        setTimeout(() => this.onerror?.(), 0);
      }
    };
  });

  it('generates a separate certificate containing activity name and marks only', async () => {
    await generateStudentCertificatePDF({
      student: {
        full_name: 'Aarav Kulkarni',
        usn: '3SG24CS001',
      },
      quiz: {
        title: 'SSCD Quiz 1 — System Software',
        activity_title: 'SSCD Quiz Activity',
      },
      result: {
        marks_obtained: 8,
        max_marks: 8,
        reference_number: 'SU-20261218-0001',
      },
    });

    const allText = textCalls.join(' | ');
    expect(allText).toContain('SSCD QUIZ ACTIVITY');
    expect(allText).toContain('Aarav Kulkarni');
    expect(allText).toContain('3SG24CS001');
    expect(allText).toContain('8 / 8');
    expect(allText).not.toContain('Incorrect');
    expect(allText).not.toContain('Unanswered');
    expect(saveMock).toHaveBeenCalledWith('3SG24CS001_SSCD_Quiz_Activity_Certificate.pdf');
  });
});
