-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Sample Seed Data (Classes, Sections, Students, Question Bank, Sample Quiz)
-- ============================================================================

-- Default Application Settings
INSERT INTO public.app_settings (key, value) VALUES
  ('institution', '{"name": "Sharnbasva University", "department": "Computer Science & Engineering", "defaultSubject": "SSCD", "activityTitle": "SSCD Quiz Activity", "allowStudentRegistrationLookup": true}'::jsonb),
  ('exam_security', '{"tabSwitchWarningThreshold": 3, "autoSubmitOnExpiry": true, "answerSaveGraceSeconds": 15}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Classes & Sections (CSE 5A - 5D)
WITH inserted_class AS (
  INSERT INTO public.classes (name, department, semester, academic_year)
  VALUES ('CSE 5th Sem', 'Computer Science & Engineering', 5, '2026-27')
  ON CONFLICT (name) DO UPDATE SET academic_year = EXCLUDED.academic_year
  RETURNING id
)
INSERT INTO public.sections (class_id, name, code, capacity)
SELECT inserted_class.id, s.name, s.code, 75
FROM inserted_class
CROSS JOIN (
  VALUES
    ('A', 'CSE 5A'),
    ('B', 'CSE 5B'),
    ('C', 'CSE 5C'),
    ('D', 'CSE 5D')
) AS s(name, code)
ON CONFLICT (code) DO NOTHING;

-- Sample Students (Realistic Sharnbasva University USNs across CSE 5A-5D)
WITH sec AS (
  SELECT id, class_id, code FROM public.sections WHERE code IN ('CSE 5A', 'CSE 5B', 'CSE 5C', 'CSE 5D')
)
INSERT INTO public.students (full_name, usn, email, class_id, section_id, registration_status)
SELECT v.full_name, v.usn, v.email, sec.class_id, sec.id, 'registered'
FROM (
  VALUES
    ('Aarav Kulkarni', '3SG24CS001', 'aarav.k@sharnbasvauniversity.edu.in', 'CSE 5A'),
    ('Bhavana Patil', '3SG24CS002', 'bhavana.p@sharnbasvauniversity.edu.in', 'CSE 5A'),
    ('Chetan Deshmukh', '3SG24CS003', 'chetan.d@sharnbasvauniversity.edu.in', 'CSE 5A'),
    ('Divya Biradar', '3SG24CS004', 'divya.b@sharnbasvauniversity.edu.in', 'CSE 5A'),
    ('Eshan Reddy', '3SG24CS005', 'eshan.r@sharnbasvauniversity.edu.in', 'CSE 5A'),
    ('Farhan Ahmed', '3SG24CS045', 'farhan.a@sharnbasvauniversity.edu.in', 'CSE 5B'),
    ('Gauri Joshi', '3SG24CS046', 'gauri.j@sharnbasvauniversity.edu.in', 'CSE 5B'),
    ('Harshvardhan Rao', '3SG24CS047', 'harsh.r@sharnbasvauniversity.edu.in', 'CSE 5B'),
    ('Ishita Sharma', '3SG24CS085', 'ishita.s@sharnbasvauniversity.edu.in', 'CSE 5C'),
    ('Jayanth Gowda', '3SG24CS086', 'jayanth.g@sharnbasvauniversity.edu.in', 'CSE 5C'),
    ('Kavya Hegde', '3SG24CS125', 'kavya.h@sharnbasvauniversity.edu.in', 'CSE 5D'),
    ('Lokesh Naik', '3SG24CS126', 'lokesh.n@sharnbasvauniversity.edu.in', 'CSE 5D')
) AS v(full_name, usn, email, sec_code)
JOIN sec ON sec.code = v.sec_code
ON CONFLICT DO NOTHING;

-- Sample SSCD Question Bank
INSERT INTO public.question_bank (subject, module, topic, difficulty, question_type, question_text, options_json, explanation, marks)
VALUES
  (
    'SSCD',
    'Module 1',
    'System Software Basics',
    'easy',
    'single_mcq',
    'Which phase of a compiler converts a stream of characters into meaningful tokens?',
    '[{"label":"A","text":"Syntax Analyzer","is_correct":false},{"label":"B","text":"Lexical Analyzer","is_correct":true},{"label":"C","text":"Semantic Analyzer","is_correct":false},{"label":"D","text":"Code Generator","is_correct":false}]'::jsonb,
    'The lexical analyzer (scanner) reads source characters and groups them into lexemes/tokens.',
    2
  ),
  (
    'SSCD',
    'Module 2',
    'Assemblers & Macros',
    'medium',
    'single_mcq',
    'In a two-pass assembler, what is the primary purpose of Pass 1?',
    '[{"label":"A","text":"Generate object code","is_correct":false},{"label":"B","text":"Assign addresses and build the Symbol Table (SYMTAB)","is_correct":true},{"label":"C","text":"Perform register allocation","is_correct":false},{"label":"D","text":"Resolve external dynamic libraries","is_correct":false}]'::jsonb,
    'Pass 1 tracks the location counter (LOCCTR) and records symbol addresses in SYMTAB.',
    2
  ),
  (
    'SSCD',
    'Module 3',
    'Loaders & Linkers',
    'medium',
    'single_mcq',
    'Which loader scheme allows a program to be loaded at any memory location using modification records?',
    '[{"label":"A","text":"Absolute Loader","is_correct":false},{"label":"B","text":"Bootstrap Loader","is_correct":false},{"label":"C","text":"Relocating Loader","is_correct":true},{"label":"D","text":"Compile-and-Go Loader","is_correct":false}]'::jsonb,
    'Relocating loaders adjust address-sensitive instructions using relocation bits or Modification (M) records.',
    2
  ),
  (
    'SSCD',
    'Module 4',
    'Lex & Yacc / Parsing',
    'hard',
    'single_mcq',
    'Yacc (Yet Another Compiler-Compiler) generates which class of bottom-up parsers?',
    '[{"label":"A","text":"LL(1)","is_correct":false},{"label":"B","text":"LALR(1)","is_correct":true},{"label":"C","text":"Recursive Descent","is_correct":false},{"label":"D","text":"CYK Parser","is_correct":false}]'::jsonb,
    'Yacc constructs LALR(1) shift-reduce parsing tables from BNF grammar specifications.',
    2
  );
