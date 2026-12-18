import { evaluateAttempt, assignDeterministicRanks } from '@/utils/evaluation';

const now = Date.now();
const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();
const hoursFromNow = (h) => new Date(now + h * 3600 * 1000).toISOString();

export function createInitialSandboxData() {
  const profiles = [
    {
      id: 'prof_admin_1',
      full_name: 'Dr. Veeresh Kulkarni',
      email: 'admin@sharnbasvauniversity.edu.in',
      role: 'admin',
      department: 'Computer Science & Engineering',
      employee_id: 'SU-ADM-001',
      is_active: true,
      created_at: hoursAgo(720),
    },
    {
      id: 'prof_teacher_1',
      full_name: 'Prof. Ananya Deshmukh',
      email: 'teacher@sharnbasvauniversity.edu.in',
      role: 'teacher',
      department: 'Computer Science & Engineering',
      employee_id: 'SU-CSE-104',
      is_active: true,
      created_at: hoursAgo(600),
    },
    {
      id: 'prof_teacher_2',
      full_name: 'Prof. Raghavendra Patil',
      email: 'raghav.patil@sharnbasvauniversity.edu.in',
      role: 'teacher',
      department: 'Computer Science & Engineering',
      employee_id: 'SU-CSE-112',
      is_active: true,
      created_at: hoursAgo(450),
    },
  ];

  const classes = [
    {
      id: 'cls_cse_5',
      name: 'CSE 5th Sem',
      department: 'Computer Science & Engineering',
      semester: 5,
      academic_year: '2026-27',
      is_active: true,
      created_at: hoursAgo(700),
    },
  ];

  const sections = [
    { id: 'sec_5a', class_id: 'cls_cse_5', name: 'A', code: 'CSE 5A', capacity: 75, is_active: true },
    { id: 'sec_5b', class_id: 'cls_cse_5', name: 'B', code: 'CSE 5B', capacity: 75, is_active: true },
    { id: 'sec_5c', class_id: 'cls_cse_5', name: 'C', code: 'CSE 5C', capacity: 75, is_active: true },
    { id: 'sec_5d', class_id: 'cls_cse_5', name: 'D', code: 'CSE 5D', capacity: 75, is_active: true },
  ];

  const rawStudents = [
    ['stu_01', 'Aarav Kulkarni', '3SG24CS001', 'sec_5a'],
    ['stu_02', 'Bhavana Patil', '3SG24CS002', 'sec_5a'],
    ['stu_03', 'Chetan Deshmukh', '3SG24CS003', 'sec_5a'],
    ['stu_04', 'Divya Biradar', '3SG24CS004', 'sec_5a'],
    ['stu_05', 'Eshan Reddy', '3SG24CS005', 'sec_5a'],
    ['stu_06', 'Fatima Begum', '3SG24CS006', 'sec_5a'],
    ['stu_07', 'Ganesh Shetty', '3SG24CS045', 'sec_5b'],
    ['stu_08', 'Harshita Rao', '3SG24CS046', 'sec_5b'],
    ['stu_09', 'Imran Khan', '3SG24CS047', 'sec_5b'],
    ['stu_10', 'Janhavi Joshi', '3SG24CS048', 'sec_5b'],
    ['stu_11', 'Karthikeya Nair', '3SG24CS049', 'sec_5b'],
    ['stu_12', 'Lavanya Gowda', '3SG24CS050', 'sec_5b'],
    ['stu_13', 'Manoj Sharma', '3SG24CS085', 'sec_5c'],
    ['stu_14', 'Nandini Verma', '3SG24CS086', 'sec_5c'],
    ['stu_15', 'Omkar Deshpande', '3SG24CS087', 'sec_5c'],
    ['stu_16', 'Pooja Hiremath', '3SG24CS088', 'sec_5c'],
    ['stu_17', 'Qasim Ali', '3SG24CS089', 'sec_5c'],
    ['stu_18', 'Rhea Choudhary', '3SG24CS090', 'sec_5c'],
    ['stu_19', 'Siddharth Hegde', '3SG24CS125', 'sec_5d'],
    ['stu_20', 'Tanvi Naik', '3SG24CS126', 'sec_5d'],
    ['stu_21', 'Uday Kumar', '3SG24CS127', 'sec_5d'],
    ['stu_22', 'Vaishnavi Korwar', '3SG24CS128', 'sec_5d'],
    ['stu_23', 'Yashwant Mali', '3SG24CS129', 'sec_5d'],
    ['stu_24', 'Zoya Ansari', '3SG24CS130', 'sec_5d'],
  ];

  const students = rawStudents.map(([id, full_name, usn, section_id]) => ({
    id,
    full_name,
    usn,
    email: `${usn.toLowerCase()}@sharnbasvauniversity.edu.in`,
    class_id: 'cls_cse_5',
    section_id,
    registration_status: 'registered',
    created_at: hoursAgo(500),
  }));

  const question_bank = [
    {
      id: 'qb_1',
      subject: 'SSCD',
      module: 'Module 1',
      topic: 'SIC Architecture & System Software',
      difficulty: 'easy',
      question_type: 'single_mcq',
      question_text: 'What is the word size and memory capacity of the standard SIC (Simplified Instructional Computer) architecture?',
      options: [
        { option_label: 'A', option_text: '24-bit word, 32 KB memory', is_correct: true },
        { option_label: 'B', option_text: '16-bit word, 64 KB memory', is_correct: false },
        { option_label: 'C', option_text: '32-bit word, 1 MB memory', is_correct: false },
        { option_label: 'D', option_text: '8-bit word, 16 KB memory', is_correct: false },
      ],
      explanation: 'Standard SIC uses 3-byte (24-bit) words and 15-bit addressing (32,768 bytes = 32 KB).',
      marks: 2,
      negative_marks: 0.5,
      source_type: 'manual',
      created_at: hoursAgo(400),
    },
    {
      id: 'qb_2',
      subject: 'SSCD',
      module: 'Module 2',
      topic: 'Two-Pass Assemblers',
      difficulty: 'medium',
      question_type: 'single_mcq',
      question_text: 'Which data structure is primarily populated during Pass 1 of a two-pass assembler to resolve forward references?',
      options: [
        { option_label: 'A', option_text: 'OPTAB (Operation Code Table)', is_correct: false },
        { option_label: 'B', option_text: 'SYMTAB (Symbol Table)', is_correct: true },
        { option_label: 'C', option_text: 'DEFTAB (Definition Table)', is_correct: false },
        { option_label: 'D', option_text: 'NAMTAB (Name Table)', is_correct: false },
      ],
      explanation: 'Pass 1 records every label and its assigned location counter address into SYMTAB.',
      marks: 2,
      negative_marks: 0.5,
      source_type: 'manual',
      created_at: hoursAgo(390),
    },
    {
      id: 'qb_3',
      subject: 'SSCD',
      module: 'Module 3',
      topic: 'Loaders & Linkers',
      difficulty: 'medium',
      question_type: 'single_mcq',
      question_text: 'In an object program, which record type specifies addresses that must be adjusted when relocating the program?',
      options: [
        { option_label: 'A', option_text: 'Header (H) record', is_correct: false },
        { option_label: 'B', option_text: 'Text (T) record', is_correct: false },
        { option_label: 'C', option_text: 'Modification (M) record', is_correct: true },
        { option_label: 'D', option_text: 'End (E) record', is_correct: false },
      ],
      explanation: 'Modification records list starting addresses and lengths of fields needing relocation adjustment.',
      marks: 2,
      negative_marks: 0.5,
      source_type: 'manual',
      created_at: hoursAgo(380),
    },
    {
      id: 'qb_4',
      subject: 'SSCD',
      module: 'Module 4',
      topic: 'Lexical Analysis & Lex',
      difficulty: 'easy',
      question_type: 'single_mcq',
      question_text: 'In a Lex specification file, which delimiter separates the definitions, rules, and user subroutines sections?',
      options: [
        { option_label: 'A', option_text: '$$', is_correct: false },
        { option_label: 'B', option_text: '%%', is_correct: true },
        { option_label: 'C', option_text: '##', is_correct: false },
        { option_label: 'D', option_text: '::', is_correct: false },
      ],
      explanation: 'Lex programs are structured into three sections separated by %% markers.',
      marks: 2,
      negative_marks: 0.5,
      source_type: 'manual',
      created_at: hoursAgo(370),
    },
    {
      id: 'qb_5',
      subject: 'SSCD',
      module: 'Module 5',
      topic: 'Yacc & Bottom-Up Parsing',
      difficulty: 'hard',
      question_type: 'multiple_mcq',
      question_text: 'Which of the following conflicts can occur in an LR / LALR shift-reduce parser generated by Yacc? (Select all that apply)',
      options: [
        { option_label: 'A', option_text: 'Shift-Reduce conflict', is_correct: true },
        { option_label: 'B', option_text: 'Reduce-Reduce conflict', is_correct: true },
        { option_label: 'C', option_text: 'Shift-Shift conflict', is_correct: false },
        { option_label: 'D', option_text: 'Lexical-Semantic conflict', is_correct: false },
      ],
      explanation: 'Shift-reduce parsers experience Shift-Reduce and Reduce-Reduce conflicts (never Shift-Shift).',
      marks: 2,
      negative_marks: 0.5,
      source_type: 'manual',
      created_at: hoursAgo(360),
    },
    {
      id: 'qb_6',
      subject: 'SSCD',
      module: 'Module 2',
      topic: 'Macro Processors',
      difficulty: 'easy',
      question_type: 'true_false',
      question_text: 'A one-pass macro processor allows a macro body to invoke another macro that is defined later in the source program, provided it is defined before expansion.',
      options: [
        { option_label: 'A', option_text: 'True', is_correct: true },
        { option_label: 'B', option_text: 'False', is_correct: false },
      ],
      explanation: 'Macro expansion happens when the outer macro is invoked, by which time the inner macro is already defined.',
      marks: 1,
      negative_marks: 0,
      source_type: 'manual',
      created_at: hoursAgo(350),
    },
  ];

  // Active Quiz (Ready for live attempt right now!)
  const quizActive = {
    id: 'quiz_sscd_live',
    title: 'SSCD Quiz 2 — Assemblers, Lex & Yacc',
    subject: 'SSCD',
    activity_title: 'SSCD Quiz Activity',
    description: 'Live timed assessment covering Two-Pass Assemblers, Relocating Loaders, Lex, and Yacc.',
    instructions: '1. Answer all questions within the allotted time.\n2. Answers auto-save automatically to the server.\n3. Avoid switching browser tabs during the examination.\n4. Quiz auto-submits when the timer reaches 00:00.',
    access_code: 'SSCD-LIVE5',
    duration_minutes: 25,
    total_marks: 9,
    passing_percentage: 40,
    negative_marking_enabled: true,
    default_negative_marks: 0.5,
    start_time: hoursAgo(2),
    end_time: hoursFromNow(12),
    status: 'active',
    paused_at: null,
    total_paused_seconds: 0,
    randomize_questions: false,
    randomize_options: false,
    max_attempts: 1,
    results_released: false,
    answer_key_visible: false,
    leaderboard_visible: true,
    created_by: 'prof_teacher_1',
    created_at: hoursAgo(48),
  };

  // Completed Quiz (with released results & rich analytics)
  const quizCompleted = {
    id: 'quiz_sscd_m1',
    title: 'SSCD Quiz 1 — System Software & SIC Architecture',
    subject: 'SSCD',
    activity_title: 'SSCD Quiz Activity',
    description: 'Module 1 internal quiz on System Software, SIC/SIC-XE addressing modes, and instruction formats.',
    instructions: 'Read each question carefully. No negative marking for Quiz 1.',
    access_code: 'SSCD-MOD01',
    duration_minutes: 20,
    total_marks: 8,
    passing_percentage: 40,
    negative_marking_enabled: false,
    default_negative_marks: 0,
    start_time: hoursAgo(72),
    end_time: hoursAgo(48),
    status: 'completed',
    paused_at: null,
    total_paused_seconds: 0,
    randomize_questions: false,
    randomize_options: false,
    max_attempts: 1,
    results_released: true,
    answer_key_visible: true,
    leaderboard_visible: true,
    created_by: 'prof_teacher_1',
    created_at: hoursAgo(96),
  };

  // Scheduled Upcoming Quiz
  const quizScheduled = {
    id: 'quiz_sscd_m3',
    title: 'SSCD Quiz 3 — Compiler Phases & Code Optimization',
    subject: 'SSCD',
    activity_title: 'SSCD Quiz Activity',
    description: 'Upcoming assessment on Syntax Directed Translation, Intermediate Code Generation, and Optimization.',
    instructions: 'Calculator is not required. Ensure stable internet connectivity before starting.',
    access_code: 'SSCD-COMP3',
    duration_minutes: 30,
    total_marks: 10,
    passing_percentage: 40,
    negative_marking_enabled: false,
    default_negative_marks: 0,
    start_time: hoursFromNow(24),
    end_time: hoursFromNow(48),
    status: 'scheduled',
    paused_at: null,
    total_paused_seconds: 0,
    randomize_questions: true,
    randomize_options: true,
    max_attempts: 1,
    results_released: false,
    answer_key_visible: false,
    leaderboard_visible: false,
    created_by: 'prof_teacher_2',
    created_at: hoursAgo(10),
  };

  const quizzes = [quizActive, quizCompleted, quizScheduled];

  const quiz_assignments = [];
  for (const q of quizzes) {
    for (const sec of sections) {
      quiz_assignments.push({
        id: `qa_${q.id}_${sec.id}`,
        quiz_id: q.id,
        class_id: 'cls_cse_5',
        section_id: sec.id,
      });
    }
  }

  // Questions for quizActive
  const activeQuestions = [
    {
      id: 'q_live_1',
      quiz_id: quizActive.id,
      question_type: 'single_mcq',
      question_text: 'In a two-pass assembler, what is the primary purpose of Pass 1?',
      explanation: 'Pass 1 assigns memory addresses via LOCCTR and stores labels into SYMTAB.',
      marks: 2,
      negative_marks: 0.5,
      order_index: 0,
      options: [
        { id: 'opt_l1_a', option_label: 'A', option_text: 'Generate final object program records', is_correct: false, order_index: 0 },
        { id: 'opt_l1_b', option_label: 'B', option_text: 'Assign addresses to statements and build SYMTAB', is_correct: true, order_index: 1 },
        { id: 'opt_l1_c', option_label: 'C', option_text: 'Perform peephole optimization', is_correct: false, order_index: 2 },
        { id: 'opt_l1_d', option_label: 'D', option_text: 'Link external library routines', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_live_2',
      quiz_id: quizActive.id,
      question_type: 'single_mcq',
      question_text: 'Which loader type resolves external symbols across multiple independently assembled control sections?',
      explanation: 'A Linking Loader performs relocation and links external symbols (EXTDEF/EXTREF).',
      marks: 2,
      negative_marks: 0.5,
      order_index: 1,
      options: [
        { id: 'opt_l2_a', option_label: 'A', option_text: 'Bootstrap Loader', is_correct: false, order_index: 0 },
        { id: 'opt_l2_b', option_label: 'B', option_text: 'Absolute Loader', is_correct: false, order_index: 1 },
        { id: 'opt_l2_c', option_label: 'C', option_text: 'Linking Loader', is_correct: true, order_index: 2 },
        { id: 'opt_l2_d', option_label: 'D', option_text: 'Static Dump Loader', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_live_3',
      quiz_id: quizActive.id,
      question_type: 'single_mcq',
      question_text: 'Which function in Lex is invoked automatically when the end of input is reached?',
      explanation: 'yywrap() returns 1 to stop scanning or 0 if another input file is opened.',
      marks: 2,
      negative_marks: 0.5,
      order_index: 2,
      options: [
        { id: 'opt_l3_a', option_label: 'A', option_text: 'yylex()', is_correct: false, order_index: 0 },
        { id: 'opt_l3_b', option_label: 'B', option_text: 'yyparse()', is_correct: false, order_index: 1 },
        { id: 'opt_l3_c', option_label: 'C', option_text: 'yywrap()', is_correct: true, order_index: 2 },
        { id: 'opt_l3_d', option_label: 'D', option_text: 'yyerror()', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_live_4',
      quiz_id: quizActive.id,
      question_type: 'multiple_mcq',
      question_text: 'Which of the following are valid conflicts in a Yacc LALR(1) grammar? (Select all that apply)',
      explanation: 'LR parsers can encounter Shift-Reduce and Reduce-Reduce conflicts.',
      marks: 2,
      negative_marks: 0.5,
      order_index: 3,
      options: [
        { id: 'opt_l4_a', option_label: 'A', option_text: 'Shift-Reduce conflict', is_correct: true, order_index: 0 },
        { id: 'opt_l4_b', option_label: 'B', option_text: 'Reduce-Reduce conflict', is_correct: true, order_index: 1 },
        { id: 'opt_l4_c', option_label: 'C', option_text: 'Shift-Shift conflict', is_correct: false, order_index: 2 },
        { id: 'opt_l4_d', option_label: 'D', option_text: 'Token-Overflow conflict', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_live_5',
      quiz_id: quizActive.id,
      question_type: 'true_false',
      question_text: 'In SIC/XE, Format 4 instructions use 20 bits for the address field and set the extended (e) flag bit to 1.',
      explanation: 'Format 4 is 4 bytes long with e = 1 and a 20-bit direct address field.',
      marks: 1,
      negative_marks: 0.25,
      order_index: 4,
      options: [
        { id: 'opt_l5_a', option_label: 'A', option_text: 'True', is_correct: true, order_index: 0 },
        { id: 'opt_l5_b', option_label: 'B', option_text: 'False', is_correct: false, order_index: 1 },
      ],
    },
  ];

  // Questions for quizCompleted
  const completedQuestions = [
    {
      id: 'q_m1_1',
      quiz_id: quizCompleted.id,
      question_type: 'single_mcq',
      question_text: 'Which register in SIC is used as the accumulator for arithmetic operations?',
      explanation: 'Register A (number 0) is the Accumulator in SIC.',
      marks: 2,
      negative_marks: 0,
      order_index: 0,
      options: [
        { id: 'opt_m1_1a', option_label: 'A', option_text: 'Register X', is_correct: false, order_index: 0 },
        { id: 'opt_m1_1b', option_label: 'B', option_text: 'Register A', is_correct: true, order_index: 1 },
        { id: 'opt_m1_1c', option_label: 'C', option_text: 'Register L', is_correct: false, order_index: 2 },
        { id: 'opt_m1_1d', option_label: 'D', option_text: 'Register SW', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_m1_2',
      quiz_id: quizCompleted.id,
      question_type: 'single_mcq',
      question_text: 'What is the size of a SIC/XE Format 2 instruction?',
      explanation: 'Format 2 instructions (register-to-register) are 2 bytes long.',
      marks: 2,
      negative_marks: 0,
      order_index: 1,
      options: [
        { id: 'opt_m1_2a', option_label: 'A', option_text: '1 byte', is_correct: false, order_index: 0 },
        { id: 'opt_m1_2b', option_label: 'B', option_text: '2 bytes', is_correct: true, order_index: 1 },
        { id: 'opt_m1_2c', option_label: 'C', option_text: '3 bytes', is_correct: false, order_index: 2 },
        { id: 'opt_m1_2d', option_label: 'D', option_text: '4 bytes', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_m1_3',
      quiz_id: quizCompleted.id,
      question_type: 'single_mcq',
      question_text: 'Which addressing mode in SIC/XE is indicated when n=0 and i=1?',
      explanation: 'n=0, i=1 specifies Immediate addressing; the target address is the operand itself.',
      marks: 2,
      negative_marks: 0,
      order_index: 2,
      options: [
        { id: 'opt_m1_3a', option_label: 'A', option_text: 'Indirect addressing', is_correct: false, order_index: 0 },
        { id: 'opt_m1_3b', option_label: 'B', option_text: 'Immediate addressing', is_correct: true, order_index: 1 },
        { id: 'opt_m1_3c', option_label: 'C', option_text: 'Simple addressing', is_correct: false, order_index: 2 },
        { id: 'opt_m1_3d', option_label: 'D', option_text: 'Indexed addressing', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_m1_4',
      quiz_id: quizCompleted.id,
      question_type: 'single_mcq',
      question_text: 'Which assembler directive reserves words of memory without initializing values?',
      explanation: 'RESW reserves the specified number of 3-byte words.',
      marks: 2,
      negative_marks: 0,
      order_index: 3,
      options: [
        { id: 'opt_m1_4a', option_label: 'A', option_text: 'WORD', is_correct: false, order_index: 0 },
        { id: 'opt_m1_4b', option_label: 'B', option_text: 'RESW', is_correct: true, order_index: 1 },
        { id: 'opt_m1_4c', option_label: 'C', option_text: 'BYTE', is_correct: false, order_index: 2 },
        { id: 'opt_m1_4d', option_label: 'D', option_text: 'START', is_correct: false, order_index: 3 },
      ],
    },
  ];

  const scheduledQuestions = [
    {
      id: 'q_m3_1',
      quiz_id: quizScheduled.id,
      question_type: 'single_mcq',
      question_text: 'Which intermediate code representation uses at most three operands per instruction?',
      explanation: 'Three-Address Code (TAC) represents expressions with at most one operator and three addresses.',
      marks: 5,
      negative_marks: 0,
      order_index: 0,
      options: [
        { id: 'opt_m3_1a', option_label: 'A', option_text: 'Three-Address Code', is_correct: true, order_index: 0 },
        { id: 'opt_m3_1b', option_label: 'B', option_text: 'Abstract Syntax Tree', is_correct: false, order_index: 1 },
        { id: 'opt_m3_1c', option_label: 'C', option_text: 'Parse Tree', is_correct: false, order_index: 2 },
        { id: 'opt_m3_1d', option_label: 'D', option_text: 'Control Flow Graph', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q_m3_2',
      quiz_id: quizScheduled.id,
      question_type: 'single_mcq',
      question_text: 'Constant folding and dead-code elimination are examples of which compiler phase?',
      explanation: 'Both are machine-independent code optimization techniques.',
      marks: 5,
      negative_marks: 0,
      order_index: 1,
      options: [
        { id: 'opt_m3_2a', option_label: 'A', option_text: 'Lexical Analysis', is_correct: false, order_index: 0 },
        { id: 'opt_m3_2b', option_label: 'B', option_text: 'Code Optimization', is_correct: true, order_index: 1 },
        { id: 'opt_m3_2c', option_label: 'C', option_text: 'Syntax Analysis', is_correct: false, order_index: 2 },
        { id: 'opt_m3_2d', option_label: 'D', option_text: 'Linking', is_correct: false, order_index: 3 },
      ],
    },
  ];

  const questions = [...activeQuestions, ...completedQuestions, ...scheduledQuestions];

  // Pre-populate realistic attempts & results for Quiz 1 (completed) for 18 of 24 students (6 absent)
  const quiz_attempts = [];
  const student_answers = [];
  let rawResultRows = [];

  const attemptPatterns = [
    [1, 1, 1, 1], // 8/8
    [1, 1, 1, 1], // 8/8
    [1, 1, 0, 1], // 6/8
    [1, 1, 1, 0], // 6/8
    [1, 0, 1, 1], // 6/8
    [1, 1, 0, 0], // 4/8
    [0, 1, 0, 1], // 4/8
    [1, 0, 0, 0], // 2/8 (fail)
    [0, 0, 1, 0], // 2/8 (fail)
  ];

  students.slice(0, 18).forEach((stu, idx) => {
    const attemptId = `att_m1_${stu.id}`;
    const timeTaken = 320 + ((idx * 47) % 680);
    const startedAt = hoursAgo(65 - idx * 0.2);
    const submittedAt = new Date(new Date(startedAt).getTime() + timeTaken * 1000).toISOString();

    quiz_attempts.push({
      id: attemptId,
      quiz_id: quizCompleted.id,
      student_id: stu.id,
      attempt_number: 1,
      session_token: `tok_${attemptId}`,
      status: idx % 7 === 0 ? 'auto_submitted' : 'submitted',
      started_at: startedAt,
      expires_at: new Date(new Date(startedAt).getTime() + 20 * 60000).toISOString(),
      last_activity_at: submittedAt,
      submitted_at: submittedAt,
      time_taken_seconds: timeTaken,
      question_order: completedQuestions.map((q) => q.id),
      tab_switch_count: idx % 5 === 0 ? 1 : 0,
    });

    const pattern = attemptPatterns[idx % attemptPatterns.length];
    const attAnswers = completedQuestions.map((q, qIdx) => {
      const wantCorrect = pattern[qIdx] === 1;
      const chosenOpt = wantCorrect
        ? q.options.find((o) => o.is_correct)
        : q.options.find((o) => !o.is_correct);
      const ans = {
        id: `ans_${attemptId}_${q.id}`,
        attempt_id: attemptId,
        question_id: q.id,
        selected_option_ids: chosenOpt ? [chosenOpt.id] : [],
        is_marked_for_review: false,
        is_visited: true,
        client_seq: 1,
        answered_at: submittedAt,
      };
      student_answers.push(ans);
      return ans;
    });

    const evalRes = evaluateAttempt(quizCompleted, completedQuestions, attAnswers);
    rawResultRows.push({
      id: `res_${attemptId}`,
      attempt_id: attemptId,
      quiz_id: quizCompleted.id,
      student_id: stu.id,
      section_id: stu.section_id,
      time_taken_seconds: timeTaken,
      submitted_at: submittedAt,
      reference_number: `SU-20261215-${String(idx + 1).padStart(4, '0')}`,
      ...evalRes,
      is_released: true,
      evaluated_at: submittedAt,
      evaluation_version: 1,
    });
  });

  // Also add 2 live in-progress attempts & 2 submitted attempts on Quiz 2 for Live Monitoring demo
  const liveDemoStudents = [
    { stu: students[2], status: 'submitted', correctPattern: [1, 1, 1, 1, 1], timeTaken: 480 },
    { stu: students[7], status: 'submitted', correctPattern: [1, 0, 1, 1, 1], timeTaken: 610 },
    { stu: students[13], status: 'in_progress', correctPattern: [1, 1, null, null, null], timeTaken: 0 },
    { stu: students[19], status: 'in_progress', correctPattern: [1, null, null, null, null], timeTaken: 0 },
  ];

  const liveResultsRaw = [];
  liveDemoStudents.forEach(({ stu, status, correctPattern, timeTaken }, idx) => {
    const attemptId = `att_live_${stu.id}`;
    const startedAt = hoursAgo(0.4);
    const submittedAt = status === 'submitted' ? hoursAgo(0.15) : null;
    quiz_attempts.push({
      id: attemptId,
      quiz_id: quizActive.id,
      student_id: stu.id,
      attempt_number: 1,
      session_token: `tok_${attemptId}`,
      status,
      started_at: startedAt,
      expires_at: hoursFromNow(0.4),
      last_activity_at: hoursAgo(0.05),
      submitted_at: submittedAt,
      time_taken_seconds: timeTaken,
      question_order: activeQuestions.map((q) => q.id),
      tab_switch_count: idx === 2 ? 2 : 0,
    });

    const attAnswers = [];
    activeQuestions.forEach((q, qIdx) => {
      const flag = correctPattern[qIdx];
      if (flag === null) return;
      const chosen = flag === 1
        ? q.options.filter((o) => o.is_correct).map((o) => o.id)
        : [q.options.find((o) => !o.is_correct).id];
      const ans = {
        id: `ans_${attemptId}_${q.id}`,
        attempt_id: attemptId,
        question_id: q.id,
        selected_option_ids: chosen,
        is_marked_for_review: false,
        is_visited: true,
        client_seq: 1,
        answered_at: hoursAgo(0.2),
      };
      student_answers.push(ans);
      attAnswers.push(ans);
    });

    if (status === 'submitted') {
      const evalRes = evaluateAttempt(quizActive, activeQuestions, attAnswers);
      liveResultsRaw.push({
        id: `res_${attemptId}`,
        attempt_id: attemptId,
        quiz_id: quizActive.id,
        student_id: stu.id,
        section_id: stu.section_id,
        time_taken_seconds: timeTaken,
        submitted_at: submittedAt,
        reference_number: `SU-20261218-L00${idx + 1}`,
        ...evalRes,
        is_released: false,
        evaluated_at: submittedAt,
        evaluation_version: 1,
      });
    }
  });

  const results = [
    ...assignDeterministicRanks(rawResultRows),
    ...assignDeterministicRanks(liveResultsRaw),
  ];

  const announcements = [
    {
      id: 'ann_1',
      title: 'SSCD Quiz 2 Now Open (CSE 5A – 5D)',
      message: 'Use access code SSCD-LIVE5 to attempt SSCD Quiz 2. Please verify your USN and section before entering.',
      priority: 'urgent',
      target_class_id: 'cls_cse_5',
      target_section_id: null,
      quiz_id: quizActive.id,
      is_published: true,
      created_by: 'prof_teacher_1',
      created_at: hoursAgo(2),
    },
    {
      id: 'ann_2',
      title: 'SSCD Quiz 1 Results & Score Cards Released',
      message: 'Individual score cards and answer key reviews are now available for download from the Student Portal.',
      priority: 'important',
      target_class_id: 'cls_cse_5',
      target_section_id: null,
      quiz_id: quizCompleted.id,
      is_published: true,
      created_by: 'prof_teacher_1',
      created_at: hoursAgo(40),
    },
  ];

  const audit_logs = [
    {
      id: 'aud_1',
      actor_id: 'prof_admin_1',
      actor_name: 'Dr. Veeresh Kulkarni',
      actor_role: 'admin',
      action: 'CLASSES_SECTIONS_INITIALIZED',
      entity_type: 'class',
      entity_id: 'cls_cse_5',
      details: { sections: ['CSE 5A', 'CSE 5B', 'CSE 5C', 'CSE 5D'] },
      created_at: hoursAgo(700),
    },
    {
      id: 'aud_2',
      actor_id: 'prof_teacher_1',
      actor_name: 'Prof. Ananya Deshmukh',
      actor_role: 'teacher',
      action: 'RESULTS_RELEASED',
      entity_type: 'quiz',
      entity_id: quizCompleted.id,
      details: { quiz_title: quizCompleted.title, answer_key_visible: true },
      created_at: hoursAgo(40),
    },
    {
      id: 'aud_3',
      actor_id: 'prof_teacher_1',
      actor_name: 'Prof. Ananya Deshmukh',
      actor_role: 'teacher',
      action: 'QUIZ_PUBLISHED',
      entity_type: 'quiz',
      entity_id: quizActive.id,
      details: { access_code: quizActive.access_code },
      created_at: hoursAgo(2),
    },
  ];

  const app_settings = {
    institutionName: 'Sharnbasva University',
    department: 'Computer Science & Engineering',
    defaultSubject: 'SSCD',
    activityTitle: 'SSCD Quiz Activity',
    tabSwitchWarningThreshold: 3,
    allowTabSwitchLogging: true,
    defaultPassingPercentage: 40,
  };

  return {
    profiles,
    classes,
    sections,
    students,
    quizzes,
    questions,
    question_bank,
    quiz_assignments,
    quiz_attempts,
    student_answers,
    results,
    announcements,
    audit_logs,
    app_settings,
  };
}
