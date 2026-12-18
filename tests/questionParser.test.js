import { describe, it, expect } from 'vitest';
import { parseQuestionPaperText } from '@/utils/questionParser';

describe('Question Paper Text Parser (PDF / OCR)', () => {
  it('extracts multi-line questions, options, and answer hints', () => {
    const raw = `
1. Which phase of a compiler builds the Symbol Table?
A) Lexical Analyzer
B) Syntax Analyzer
C) Code Optimizer
D) Linker
Ans: A

2. Yacc generates which type of parser?
(a) LL(1)  (b) LALR(1)  (c) CYK  (d) Recursive Descent
Answer: B

Q3. State True or False: Two-pass assemblers resolve forward references.
`;
    const parsed = parseQuestionPaperText(raw, { defaultMarks: 2 });
    expect(parsed).toHaveLength(3);

    expect(parsed[0].question_text).toContain('Symbol Table');
    expect(parsed[0].options).toHaveLength(4);
    expect(parsed[0].options[0].is_correct).toBe(true);
    expect(parsed[0].marks).toBe(2);

    expect(parsed[1].options).toHaveLength(4);
    expect(parsed[1].options[1].option_text).toBe('LALR(1)');
    expect(parsed[1].options[1].is_correct).toBe(true);

    expect(parsed[2].question_type).toBe('true_false');
    expect(parsed[2].options).toHaveLength(2);
    expect(parsed[2].needs_review).toBe(true);
  });
});
