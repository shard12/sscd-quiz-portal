import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  FileUp,
  BookMarked,
  Save,
  Send,
  RefreshCw,
  BookmarkPlus,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { PdfOcrImportPanel } from '@/features/questions/PdfOcrImportPanel';
import { generateAccessCode, toLocalDateTimeInput } from '@/lib/utils';

export function QuizWizardPage() {
  const { quizId } = useParams();
  const isEditing = Boolean(quizId);
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [bankQuestions, setBankQuestions] = useState([]);

  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);

  const nowDefault = new Date();
  const endDefault = new Date(Date.now() + 24 * 3600 * 1000);

  const [quizData, setQuizData] = useState({
    title: '',
    subject: 'SSCD',
    activity_title: 'SSCD Quiz Activity',
    description: '',
    instructions: '1. Read each question carefully.\n2. Answers auto-save automatically.\n3. Do not leave the exam tab.',
    access_code: generateAccessCode('SSCD'),
    duration_minutes: 30,
    passing_percentage: 40,
    negative_marking_enabled: false,
    default_negative_marks: 0.25,
    start_time: toLocalDateTimeInput(nowDefault.toISOString()),
    end_time: toLocalDateTimeInput(endDefault.toISOString()),
    randomize_questions: false,
    randomize_options: false,
    max_attempts: 1,
    results_released: false,
    answer_key_visible: false,
    leaderboard_visible: true,
    status: 'draft',
  });

  const [selectedSectionIds, setSelectedSectionIds] = useState([]);
  const [questions, setQuestions] = useState([]);

  useEffect(() => {
    Promise.all([api.getClassesAndSections(), api.getQuestionBank()]).then(([cs, bank]) => {
      setClasses(cs.classes);
      setSections(cs.sections);
      setBankQuestions(bank);
      if (!isEditing) {
        setSelectedSectionIds(cs.sections.map((s) => s.id));
      }
    });

    if (isEditing) {
      api.getQuizFull(quizId).then((full) => {
        if (!full) return;
        setQuizData({
          ...full.quiz,
          start_time: toLocalDateTimeInput(full.quiz.start_time),
          end_time: toLocalDateTimeInput(full.quiz.end_time),
        });
        setQuestions(full.questions || []);
        setSelectedSectionIds(full.section_ids || []);
      });
    }
  }, [quizId, isEditing]);

  const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0);

  const toggleSection = (secId) => {
    setSelectedSectionIds((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const addQuestion = (type = 'single_mcq') => {
    const opts =
      type === 'true_false'
        ? [
            { option_label: 'A', option_text: 'True', is_correct: true },
            { option_label: 'B', option_text: 'False', is_correct: false },
          ]
        : [
            { option_label: 'A', option_text: '', is_correct: true },
            { option_label: 'B', option_text: '', is_correct: false },
            { option_label: 'C', option_text: '', is_correct: false },
            { option_label: 'D', option_text: '', is_correct: false },
          ];
    setQuestions((prev) => [
      ...prev,
      {
        id: `draft_${Date.now()}_${prev.length}`,
        question_type: type,
        question_text: '',
        explanation: '',
        marks: 2,
        negative_marks: quizData.negative_marking_enabled ? Number(quizData.default_negative_marks) : 0,
        options: opts,
      },
    ]);
  };

  const updateQuestion = (idx, patch) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateOption = (qIdx, optIdx, patch) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        let nextOpts = q.options.map((o, j) => (j === optIdx ? { ...o, ...patch } : o));
        if (q.question_type !== 'multiple_mcq' && patch.is_correct === true) {
          nextOpts = nextOpts.map((o, j) => ({ ...o, is_correct: j === optIdx }));
        }
        return { ...q, options: nextOpts };
      })
    );
  };

  const moveQuestion = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setQuestions(copy);
  };

  const saveQuestionToBank = async (q) => {
    await api.saveBankQuestion(
      {
        subject: quizData.subject || 'SSCD',
        module: 'Quiz Export',
        topic: quizData.title || 'General',
        difficulty: 'medium',
        question_type: q.question_type,
        question_text: q.question_text,
        options: q.options,
        explanation: q.explanation,
        marks: q.marks,
      },
      user
    );
    toast({ title: 'Saved to Question Bank', variant: 'success' });
  };

  const validateForPublish = () => {
    const errors = [];
    if (!quizData.title.trim()) errors.push('Quiz title is required.');
    if (!quizData.start_time || !quizData.end_time) errors.push('Start and end date/time are required.');
    if (new Date(quizData.end_time) <= new Date(quizData.start_time)) {
      errors.push('End time must be after start time.');
    }
    if (selectedSectionIds.length === 0) errors.push('Select at least one target section.');
    if (questions.length === 0) errors.push('Add at least one question before publishing.');
    questions.forEach((q, idx) => {
      if (!q.question_text.trim()) errors.push(`Question ${idx + 1} is missing text.`);
      if (!q.options || q.options.length < 2) errors.push(`Question ${idx + 1} needs at least 2 options.`);
      if (q.options.some((o) => !o.option_text.trim())) errors.push(`Question ${idx + 1} has empty option text.`);
      if (!q.options.some((o) => o.is_correct)) errors.push(`Question ${idx + 1} has no correct answer marked.`);
    });
    return errors;
  };

  const handleSaveQuiz = async (targetStatus) => {
    if (targetStatus !== 'draft') {
      const errors = validateForPublish();
      if (errors.length > 0) {
        toast({ title: 'Quiz Validation Failed', description: errors[0], variant: 'error' });
        return;
      }
    } else if (!quizData.title.trim()) {
      toast({ title: 'Quiz title required to save draft', variant: 'warning' });
      return;
    }

    try {
      await api.saveQuiz(
        {
          quizData: { ...quizData, status: targetStatus },
          questionsData: questions,
          sectionIds: selectedSectionIds,
        },
        user
      );
      toast({
        title: targetStatus === 'draft' ? 'Quiz draft saved' : `Quiz published (${targetStatus})`,
        variant: 'success',
      });
      navigate('/admin/quizzes');
    } catch (err) {
      toast({ title: 'Save Error', description: err.message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/admin/quizzes')}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <div>
            <h2 className="text-2xl font-bold text-navy-900 dark:text-white">
              {isEditing ? 'Edit Quiz Configuration' : 'Create New Quiz'}
            </h2>
            <p className="text-xs text-slate-500">
              Total Questions: {questions.length} • Total Marks: {totalMarks} • Access Code:{' '}
              <code className="font-bold text-navy-800 dark:text-navy-200">{quizData.access_code}</code>
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => handleSaveQuiz('draft')}>
            <Save className="h-4 w-4" />
            Save Draft
          </Button>
          <Button size="sm" onClick={() => handleSaveQuiz('active')}>
            <Send className="h-4 w-4" />
            Publish Active Quiz
          </Button>
        </div>
      </div>

      {/* Stepper Tabs */}
      <div className="grid grid-cols-3 gap-2 rounded-xl border bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {[
          { num: 1, label: '1. Quiz Settings & Target Sections' },
          { num: 2, label: `2. Questions & PDF/OCR Import (${questions.length})` },
          { num: 3, label: '3. Validation & Publish' },
        ].map((t) => (
          <button
            key={t.num}
            type="button"
            onClick={() => setStep(t.num)}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
              step === t.num
                ? 'bg-navy-800 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* STEP 1: SETTINGS */}
      {step === 1 && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Examination Details & Timing</CardTitle>
              <CardDescription>Configure quiz metadata, schedule window, and marking rules</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label>Quiz Title *</Label>
                  <Input
                    value={quizData.title}
                    onChange={(e) => setQuizData({ ...quizData, title: e.target.value })}
                    placeholder="e.g. SSCD Unit Test 2 — Assemblers & Parsers"
                  />
                </div>
                <div>
                  <Label>Subject</Label>
                  <Input value={quizData.subject} onChange={(e) => setQuizData({ ...quizData, subject: e.target.value })} />
                </div>
                <div>
                  <Label>Unique Quiz Access Code</Label>
                  <div className="flex gap-2">
                    <Input
                      value={quizData.access_code}
                      onChange={(e) => setQuizData({ ...quizData, access_code: e.target.value.toUpperCase() })}
                      className="font-mono font-bold"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setQuizData({ ...quizData, access_code: generateAccessCode(quizData.subject) })}
                      title="Regenerate code"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>

              <div>
                <Label>Description</Label>
                <Input
                  value={quizData.description}
                  onChange={(e) => setQuizData({ ...quizData, description: e.target.value })}
                  placeholder="Modules covered..."
                />
              </div>

              <div>
                <Label>Candidate Instructions</Label>
                <Textarea
                  value={quizData.instructions}
                  onChange={(e) => setQuizData({ ...quizData, instructions: e.target.value })}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label>Duration (Minutes) *</Label>
                  <Input
                    type="number"
                    min="1"
                    value={quizData.duration_minutes}
                    onChange={(e) => setQuizData({ ...quizData, duration_minutes: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label>Start Date & Time *</Label>
                  <Input
                    type="datetime-local"
                    value={quizData.start_time}
                    onChange={(e) => setQuizData({ ...quizData, start_time: e.target.value })}
                  />
                </div>
                <div>
                  <Label>End Date & Time *</Label>
                  <Input
                    type="datetime-local"
                    value={quizData.end_time}
                    onChange={(e) => setQuizData({ ...quizData, end_time: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label>Passing Percentage (%)</Label>
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    value={quizData.passing_percentage}
                    onChange={(e) => setQuizData({ ...quizData, passing_percentage: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label>Maximum Attempts</Label>
                  <Input
                    type="number"
                    min="1"
                    max="10"
                    value={quizData.max_attempts}
                    onChange={(e) => setQuizData({ ...quizData, max_attempts: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label>Default Negative Marks</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.25"
                    disabled={!quizData.negative_marking_enabled}
                    value={quizData.default_negative_marks}
                    onChange={(e) => setQuizData({ ...quizData, default_negative_marks: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                {[
                  ['negative_marking_enabled', 'Enable Negative Marking'],
                  ['randomize_questions', 'Randomize Question Order'],
                  ['randomize_options', 'Randomize Option Order'],
                  ['results_released', 'Release Results Immediately'],
                  ['answer_key_visible', 'Show Answer Key After Release'],
                  ['leaderboard_visible', 'Enable Section/Overall Leaderboard'],
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={Boolean(quizData[key])}
                      onChange={(e) => setQuizData({ ...quizData, [key]: e.target.checked })}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Target Classes & Sections</CardTitle>
              <CardDescription>Select which student cohorts can enter this quiz</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {classes.map((cls) => {
                const clsSections = sections.filter((s) => s.class_id === cls.id);
                return (
                  <div key={cls.id} className="space-y-2 rounded-lg border p-3 dark:border-slate-800">
                    <p className="text-xs font-bold uppercase text-navy-800 dark:text-navy-200">{cls.name}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {clsSections.map((sec) => {
                        const checked = selectedSectionIds.includes(sec.id);
                        return (
                          <label
                            key={sec.id}
                            className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs font-medium ${
                              checked
                                ? 'border-navy-700 bg-navy-50 text-navy-900 dark:border-navy-500 dark:bg-navy-900/50 dark:text-white'
                                : 'border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSection(sec.id)}
                            />
                            {sec.code}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <Button className="w-full" onClick={() => setStep(2)}>
                Continue to Questions →
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* STEP 2: QUESTIONS & PDF/OCR IMPORT */}
      {step === 2 && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setOcrModalOpen(true)}>
                  <FileUp className="h-4 w-4" />
                  Import from PDF / Image (OCR)
                </Button>
                <Button size="sm" variant="outline" onClick={() => setBankModalOpen(true)}>
                  <BookMarked className="h-4 w-4" />
                  Add from Question Bank
                </Button>
                <Button size="sm" variant="outline" onClick={() => addQuestion('single_mcq')}>
                  <Plus className="h-4 w-4" />
                  Single MCQ
                </Button>
                <Button size="sm" variant="outline" onClick={() => addQuestion('multiple_mcq')}>
                  <Plus className="h-4 w-4" />
                  Multiple-Correct MCQ
                </Button>
                <Button size="sm" variant="outline" onClick={() => addQuestion('true_false')}>
                  <Plus className="h-4 w-4" />
                  True / False
                </Button>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setStep(3)}>
                Review & Publish →
              </Button>
            </CardContent>
          </Card>

          {questions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-slate-500">
                No questions added yet. Import from a PDF/image question paper, pick from the Question Bank, or add questions manually above.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {questions.map((q, qIdx) => (
                <Card key={q.id}>
                  <CardContent className="space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="navy">Question {qIdx + 1}</Badge>
                        <Select
                          value={q.question_type}
                          onChange={(e) => updateQuestion(qIdx, { question_type: e.target.value })}
                          className="h-8 w-40 text-xs"
                        >
                          <option value="single_mcq">Single-Correct MCQ</option>
                          <option value="multiple_mcq">Multiple-Correct MCQ</option>
                          <option value="true_false">True / False</option>
                        </Select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Label className="mb-0 text-[10px]">Marks:</Label>
                        <Input
                          type="number"
                          min="0.5"
                          step="0.5"
                          value={q.marks}
                          onChange={(e) => updateQuestion(qIdx, { marks: Number(e.target.value) })}
                          className="h-8 w-20 text-xs"
                        />
                        <Button size="icon" variant="ghost" onClick={() => moveQuestion(qIdx, -1)} title="Move up">
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => moveQuestion(qIdx, 1)} title="Move down">
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => saveQuestionToBank(q)} title="Save to Question Bank">
                          <BookmarkPlus className="h-4 w-4 text-navy-700" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-red-600"
                          onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    <Textarea
                      value={q.question_text}
                      onChange={(e) => updateQuestion(qIdx, { question_text: e.target.value })}
                      placeholder="Enter question stem..."
                      className="min-h-[65px]"
                    />

                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type={q.question_type === 'multiple_mcq' ? 'checkbox' : 'radio'}
                            name={`correct_${q.id}`}
                            checked={opt.is_correct}
                            onChange={(e) => updateOption(qIdx, optIdx, { is_correct: e.target.checked })}
                          />
                          <span className="w-6 text-xs font-bold">{opt.option_label}.</span>
                          <Input
                            value={opt.option_text}
                            onChange={(e) => updateOption(qIdx, optIdx, { option_text: e.target.value })}
                            placeholder={`Option ${opt.option_label}`}
                            className="h-9 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEP 3: VALIDATION & PUBLISH */}
      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Pre-Publish Validation Summary</CardTitle>
            <CardDescription>Verify quiz configuration before publishing to students</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {validateForPublish().length > 0 ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                <p className="font-bold">Please fix the following issues before publishing:</p>
                <ul className="mt-2 list-disc pl-5 space-y-1">
                  {validateForPublish().map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                All validation checks passed! Quiz is ready to schedule or publish immediately.
              </div>
            )}

            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border p-3 dark:border-slate-800">
                <p className="text-xs text-slate-500">Title</p>
                <p className="font-semibold">{quizData.title || '—'}</p>
              </div>
              <div className="rounded-lg border p-3 dark:border-slate-800">
                <p className="text-xs text-slate-500">Access Code</p>
                <p className="font-mono font-bold">{quizData.access_code}</p>
              </div>
              <div className="rounded-lg border p-3 dark:border-slate-800">
                <p className="text-xs text-slate-500">Questions / Marks</p>
                <p className="font-semibold">{questions.length} Qs / {totalMarks} Marks</p>
              </div>
              <div className="rounded-lg border p-3 dark:border-slate-800">
                <p className="text-xs text-slate-500">Assigned Sections</p>
                <p className="font-semibold">{selectedSectionIds.length} Section(s)</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button variant="outline" onClick={() => handleSaveQuiz('draft')}>Save as Draft</Button>
              <Button variant="secondary" onClick={() => handleSaveQuiz('scheduled')}>Save as Scheduled</Button>
              <Button variant="success" onClick={() => handleSaveQuiz('active')}>Publish Active Quiz Now</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* PDF / OCR Import Modal */}
      <Modal
        open={ocrModalOpen}
        onClose={() => setOcrModalOpen(false)}
        title="PDF & Image Question Paper Importer"
        subtitle="Extract questions via PDF.js or Tesseract.js OCR and verify every answer before importing"
        maxWidth="max-w-5xl"
      >
        <PdfOcrImportPanel
          onClose={() => setOcrModalOpen(false)}
          onImportQuestions={(verified) => {
            setQuestions((prev) => [...prev, ...verified]);
            setOcrModalOpen(false);
            toast({ title: `${verified.length} question(s) added to quiz`, variant: 'success' });
          }}
        />
      </Modal>

      {/* Question Bank Picker Modal */}
      <Modal
        open={bankModalOpen}
        onClose={() => setBankModalOpen(false)}
        title="Import from Reusable Question Bank"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-3">
          {bankQuestions.map((bq) => (
            <div key={bq.id} className="flex items-start justify-between gap-3 rounded-lg border p-3 dark:border-slate-800">
              <div className="space-y-1 text-xs">
                <div className="flex gap-1.5">
                  <Badge variant="navy">{bq.module}</Badge>
                  <Badge>{bq.difficulty}</Badge>
                  <Badge>{bq.marks} Marks</Badge>
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">{bq.question_text}</p>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setQuestions((prev) => [
                    ...prev,
                    {
                      id: `draft_bank_${Date.now()}_${prev.length}`,
                      question_type: bq.question_type,
                      question_text: bq.question_text,
                      explanation: bq.explanation || '',
                      marks: bq.marks,
                      negative_marks: bq.negative_marks || 0,
                      options: bq.options.map((o) => ({ ...o })),
                    },
                  ]);
                  toast({ title: 'Added question from bank', variant: 'success' });
                }}
              >
                Add
              </Button>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
