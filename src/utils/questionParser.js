/**
 * Question Paper Text Parser (for PDF.js and Tesseract.js OCR output)
 * Extracts numbered MCQ / True-False questions and options cleanly,
 * preserving multi-line formatting without auto-publishing.
 */

const QUESTION_START_REGEX = /^(?:Q\.?\s*(\d+)|Question\s*(\d+)|(\d{1,3}))\s*[.):\-]\s+(.+)$/i;
const OPTION_LINE_REGEX = /^\(?([A-Fa-f])\)?[.):\-]\s+(.+)$/;
const INLINE_OPTIONS_REGEX = /(?:^|\s)\(?([A-Da-d])\)?[.)]\s+/g;
const ANSWER_LINE_REGEX = /^(?:Ans(?:wer)?|Correct(?:\s*Answer)?|Key)\s*[:\-]\s*([A-Fa-f](?:\s*,\s*[A-Fa-f])*|True|False)\b/i;

function splitInlineOptions(text) {
  const matches = [...text.matchAll(INLINE_OPTIONS_REGEX)];
  if (matches.length < 2) return null;

  const opts = [];
  for (let i = 0; i < matches.length; i += 1) {
    const startIdx = matches[i].index + matches[i][0].length;
    const endIdx = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const label = matches[i][1].toUpperCase();
    const body = text.slice(startIdx, endIdx).trim();
    if (body) {
      opts.push({ option_label: label, option_text: body, is_correct: false });
    }
  }
  return opts.length >= 2 ? opts : null;
}

/**
 * Parse extracted plain text from a question paper into draft question objects.
 * @param {string} rawText
 * @param {object} defaults
 * @returns {Array}
 */
export function parseQuestionPaperText(rawText, defaults = { defaultMarks: 1 }) {
  if (!rawText || typeof rawText !== 'string') return [];

  const normalizedLines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, ' ')
    .split('\n')
    .map((l) => l.trimEnd());

  const blocks = [];
  let current = null;

  for (const rawLine of normalizedLines) {
    const line = rawLine.trim();
    if (!line) {
      if (current && current.questionLines.length > 0 && current.options.length === 0) {
        current.questionLines.push('');
      }
      continue;
    }

    const qMatch = line.match(QUESTION_START_REGEX);
    if (qMatch) {
      if (current) blocks.push(current);
      const qNum = Number(qMatch[1] || qMatch[2] || qMatch[3]);
      current = {
        questionNumber: qNum,
        questionLines: [qMatch[4].trim()],
        options: [],
        answerHint: null,
        marks: defaults.defaultMarks || 1,
      };
      continue;
    }

    if (!current) continue;

    // Check answer line (e.g. "Ans: B" or "Answer: A, C")
    const ansMatch = line.match(ANSWER_LINE_REGEX);
    if (ansMatch) {
      current.answerHint = ansMatch[1].trim();
      continue;
    }

    // Check inline multiple options on one line (e.g. "a) Foo  b) Bar  c) Baz  d) Qux")
    const inlineOpts = splitInlineOptions(line);
    if (inlineOpts && inlineOpts.length >= 2) {
      current.options.push(...inlineOpts);
      continue;
    }

    // Check single option line (e.g. "A) Option text" or "(B) Option text")
    const optMatch = line.match(OPTION_LINE_REGEX);
    if (optMatch) {
      current.options.push({
        option_label: optMatch[1].toUpperCase(),
        option_text: optMatch[2].trim(),
        is_correct: false,
      });
      continue;
    }

    // Continuation line for either the last option or the question body
    if (current.options.length > 0) {
      const lastOpt = current.options[current.options.length - 1];
      lastOpt.option_text = `${lastOpt.option_text} ${line}`.trim();
    } else {
      current.questionLines.push(line);
    }
  }

  if (current) blocks.push(current);

  return blocks.map((blk, idx) => {
    const questionText = blk.questionLines.join('\n').trim();
    let options = blk.options;
    let questionType = 'single_mcq';

    // Detect True/False if no options or 2 True/False options
    if (options.length === 0 && /\btrue\s*(?:or|\/)\s*false\b/i.test(questionText)) {
      questionType = 'true_false';
      options = [
        { option_label: 'A', option_text: 'True', is_correct: false },
        { option_label: 'B', option_text: 'False', is_correct: false },
      ];
    } else if (options.length === 0) {
      // Provide editable blank 4 options so teacher can fill in manually
      options = [
        { option_label: 'A', option_text: '', is_correct: false },
        { option_label: 'B', option_text: '', is_correct: false },
        { option_label: 'C', option_text: '', is_correct: false },
        { option_label: 'D', option_text: '', is_correct: false },
      ];
    }

    // Apply extracted answer hint if present (teacher still reviews before saving)
    if (blk.answerHint) {
      const hintUpper = blk.answerHint.toUpperCase();
      if (hintUpper === 'TRUE' || hintUpper === 'FALSE') {
        options = options.map((o) => ({
          ...o,
          is_correct: o.option_text.toUpperCase() === hintUpper,
        }));
      } else {
        const labels = hintUpper.split(',').map((s) => s.trim()).filter(Boolean);
        if (labels.length > 1) questionType = 'multiple_mcq';
        options = options.map((o) => ({
          ...o,
          is_correct: labels.includes(o.option_label.toUpperCase()),
        }));
      }
    }

    const needsReview =
      options.some((o) => !o.option_text) ||
      !options.some((o) => o.is_correct);

    return {
      id: `draft_${Date.now()}_${idx}`,
      extracted_number: blk.questionNumber || idx + 1,
      question_type: questionType,
      question_text: questionText,
      marks: blk.marks,
      negative_marks: 0,
      explanation: '',
      options,
      needs_review: needsReview,
    };
  });
}
