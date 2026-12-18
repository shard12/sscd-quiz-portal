import { useState } from 'react';
import {
  FileUp,
  Image as ImageIcon,
  FileText,
  AlertTriangle,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  BookmarkPlus,
} from 'lucide-react';
import { extractTextFromPDF, extractTextFromImage } from '@/utils/documentExtractor';
import { parseQuestionPaperText } from '@/utils/questionParser';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

export function PdfOcrImportPanel({ onImportQuestions, onClose }) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [progress, setProgress] = useState(null);
  const [rawText, setRawText] = useState('');
  const [pagePreviews, setPagePreviews] = useState([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [draftQuestions, setDraftQuestions] = useState([]);
  const [verifiedChecked, setVerifiedChecked] = useState(false);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    setProgress({ percent: 5, message: `Starting extraction for ${file.name}...` });

    try {
      let res;
      if (ext === 'pdf') {
        res = await extractTextFromPDF(file, (p) => setProgress(p));
      } else if (['jpg', 'jpeg', 'png'].includes(ext)) {
        res = await extractTextFromImage(file, (p) => setProgress(p));
      } else {
        throw new Error('Unsupported file type. Upload PDF, JPG, JPEG, or PNG.');
      }

      setRawText(res.text);
      setPagePreviews(res.pagePreviews || []);
      setActivePreviewIdx(0);
      const parsed = parseQuestionPaperText(res.text);
      setDraftQuestions(parsed);
      setVerifiedChecked(false);

      toast({
        title: `Extracted ${parsed.length} question(s)`,
        description: 'Review and verify every question and correct answer before adding to quiz.',
        variant: parsed.length > 0 ? 'success' : 'warning',
      });
    } catch (err) {
      toast({ title: 'Extraction Error', description: err.message, variant: 'error' });
    } finally {
      setProgress(null);
    }
  };

  const handleParseRawText = () => {
    const parsed = parseQuestionPaperText(rawText);
    setDraftQuestions(parsed);
    setVerifiedChecked(false);
    toast({
      title: `Parsed ${parsed.length} question(s)`,
      variant: parsed.length > 0 ? 'info' : 'warning',
    });
  };

  const updateDraft = (idx, patch) => {
    setDraftQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateOption = (qIdx, optIdx, patch) => {
    setDraftQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts = q.options.map((o, j) => (j === optIdx ? { ...o, ...patch } : o));
        return { ...q, options: nextOpts };
      })
    );
  };

  const addOption = (qIdx) => {
    setDraftQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextLabel = String.fromCharCode(65 + q.options.length);
        return {
          ...q,
          options: [...q.options, { option_label: nextLabel, option_text: '', is_correct: false }],
        };
      })
    );
  };

  const removeOption = (qIdx, optIdx) => {
    setDraftQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.options.length <= 2) return q;
        const nextOpts = q.options
          .filter((_, j) => j !== optIdx)
          .map((o, j) => ({ ...o, option_label: String.fromCharCode(65 + j) }));
        return { ...q, options: nextOpts };
      })
    );
  };

  const moveDraft = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= draftQuestions.length) return;
    const copy = [...draftQuestions];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setDraftQuestions(copy);
  };

  const addManualDraft = () => {
    setDraftQuestions((prev) => [
      ...prev,
      {
        id: `draft_${Date.now()}`,
        question_type: 'single_mcq',
        question_text: '',
        marks: 1,
        negative_marks: 0,
        explanation: '',
        options: [
          { option_label: 'A', option_text: '', is_correct: true },
          { option_label: 'B', option_text: '', is_correct: false },
          { option_label: 'C', option_text: '', is_correct: false },
          { option_label: 'D', option_text: '', is_correct: false },
        ],
      },
    ]);
  };

  const saveDraftToBank = async (q) => {
    await api.saveBankQuestion(
      {
        subject: 'SSCD',
        module: 'Imported',
        topic: 'PDF/OCR Import',
        difficulty: 'medium',
        question_type: q.question_type,
        question_text: q.question_text,
        options: q.options,
        marks: q.marks,
        source_type: 'ocr',
      },
      user
    );
    toast({ title: 'Saved question to reusable Question Bank', variant: 'success' });
  };

  const handleConfirmImport = () => {
    if (!verifiedChecked) {
      toast({ title: 'Verification required', description: 'Please confirm you reviewed the extracted questions and correct answers.', variant: 'warning' });
      return;
    }
    const invalid = draftQuestions.findIndex(
      (q) => !q.question_text.trim() || q.options.some((o) => !o.option_text.trim()) || !q.options.some((o) => o.is_correct)
    );
    if (invalid !== -1) {
      toast({
        title: `Question #${invalid + 1} incomplete`,
        description: 'Ensure question text, all option texts, and at least one correct answer are set.',
        variant: 'error',
      });
      return;
    }
    onImportQuestions(draftQuestions);
  };

  return (
    <div className="space-y-5">
      {/* Upload Dropzone */}
      <div className="rounded-xl border-2 border-dashed border-navy-300 bg-navy-50/40 p-5 dark:border-navy-700 dark:bg-navy-950/40">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-navy-800 p-2.5 text-white">
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-navy-900 dark:text-white">
                Upload Question Paper (PDF, JPG, JPEG, PNG)
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Multi-page PDF extraction via PDF.js + automatic Tesseract.js OCR for scanned papers & images
              </p>
            </div>
          </div>
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={handleFileUpload}
              className="hidden"
            />
            <span className="inline-flex h-9 items-center gap-2 rounded-lg bg-navy-800 px-4 text-xs font-semibold text-white hover:bg-navy-900">
              <ImageIcon className="h-4 w-4" />
              Choose File
            </span>
          </label>
        </div>

        {progress && (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-xs font-medium text-navy-800 dark:text-navy-200">
              <span>{progress.message}</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-navy-200 dark:bg-navy-900">
              <div className="h-full bg-navy-700 transition-all" style={{ width: `${progress.percent}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Original Document Preview & Raw Text */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="mb-0">Original Document Preview</Label>
            {pagePreviews.length > 1 && (
              <div className="flex items-center gap-1 text-xs">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={activePreviewIdx <= 0}
                  onClick={() => setActivePreviewIdx((i) => i - 1)}
                >
                  Prev Page
                </Button>
                <span className="px-1.5">
                  {activePreviewIdx + 1}/{pagePreviews.length}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={activePreviewIdx >= pagePreviews.length - 1}
                  onClick={() => setActivePreviewIdx((i) => i + 1)}
                >
                  Next Page
                </Button>
              </div>
            )}
          </div>
          <div className="flex h-64 items-center justify-center overflow-auto rounded-lg border bg-slate-100 p-2 dark:border-slate-800 dark:bg-slate-950">
            {pagePreviews[activePreviewIdx] ? (
              <img
                src={pagePreviews[activePreviewIdx].previewUrl}
                alt={`Uploaded page ${activePreviewIdx + 1}`}
                className="max-h-full object-contain"
              />
            ) : (
              <div className="text-center text-xs text-slate-400">
                <FileText className="mx-auto mb-1.5 h-8 w-8 opacity-50" />
                Upload a PDF or image to view the original document side-by-side
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="mb-0">Extracted / Editable Raw Text</Label>
            <Button size="sm" variant="outline" onClick={handleParseRawText} disabled={!rawText.trim()}>
              Re-Parse Questions
            </Button>
          </div>
          <Textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={'Paste or edit extracted question text here, e.g.:\n1. What does SYMTAB store?\nA) Opcodes\nB) Symbol addresses\nC) Macros\nD) Tokens\nAns: B'}
            className="h-64 font-mono text-xs"
          />
        </div>
      </div>

      {/* Verification Review List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-navy-900 dark:text-white">
              Extracted Questions Review ({draftQuestions.length})
            </h4>
            <Badge variant="warning">
              <AlertTriangle className="h-3 w-3" />
              Teacher Verification Required
            </Badge>
          </div>
          <Button size="sm" variant="outline" onClick={addManualDraft}>
            <Plus className="h-3.5 w-3.5" />
            Add Manual Question
          </Button>
        </div>

        <div className="max-h-[45vh] space-y-3 overflow-y-auto pr-1">
          {draftQuestions.map((q, qIdx) => (
            <div key={q.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="navy">Q{qIdx + 1}</Badge>
                  {!q.options.some((o) => o.is_correct) && (
                    <Badge variant="danger">Select Correct Answer</Badge>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={q.marks}
                    onChange={(e) => updateDraft(qIdx, { marks: Number(e.target.value) })}
                    className="h-8 w-20 text-xs"
                    title="Marks"
                  />
                  <Button size="icon" variant="ghost" onClick={() => moveDraft(qIdx, -1)} title="Move up">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => moveDraft(qIdx, 1)} title="Move down">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => saveDraftToBank(q)} title="Save to Question Bank">
                    <BookmarkPlus className="h-3.5 w-3.5 text-navy-700" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-red-600"
                    onClick={() => setDraftQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                    title="Delete question"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <Textarea
                value={q.question_text}
                onChange={(e) => updateDraft(qIdx, { question_text: e.target.value })}
                className="min-h-[60px] text-sm"
                placeholder="Question text..."
              />

              <div className="space-y-1.5">
                {q.options.map((opt, optIdx) => (
                  <div key={optIdx} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={opt.is_correct}
                      onChange={(e) => updateOption(qIdx, optIdx, { is_correct: e.target.checked })}
                      title="Mark as correct"
                    />
                    <span className="w-5 text-xs font-bold">{opt.option_label}.</span>
                    <Input
                      value={opt.option_text}
                      onChange={(e) => updateOption(qIdx, optIdx, { option_text: e.target.value })}
                      className="h-8 text-xs"
                      placeholder={`Option ${opt.option_label}`}
                    />
                    {q.options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeOption(qIdx, optIdx)}
                        className="text-xs text-red-500 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => addOption(qIdx)}
                  className="text-xs font-semibold text-navy-700 hover:underline dark:text-navy-300"
                >
                  + Add Option
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Explicit Teacher Verification Gate */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4 dark:border-slate-800">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={verifiedChecked}
            onChange={(e) => setVerifiedChecked(e.target.checked)}
          />
          I have verified all extracted questions, options, marks, and correct answers.
        </label>
        <div className="flex gap-2">
          {onClose && <Button variant="outline" onClick={onClose}>Cancel</Button>}
          <Button disabled={draftQuestions.length === 0} onClick={handleConfirmImport}>
            <CheckCircle2 className="h-4 w-4" />
            Add {draftQuestions.length} Verified Question(s) to Quiz
          </Button>
        </div>
      </div>
    </div>
  );
}
