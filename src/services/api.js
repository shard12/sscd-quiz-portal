import { supabase, isSupabaseConfigured, isSandboxAllowed } from '@/lib/supabase';
import { generateId, generateAccessCode, normalizeUSN } from '@/lib/utils';
import {
  evaluateAttempt,
  assignDeterministicRanks,
  selectBestResultsPerStudent,
  arraysEqualSorted,
} from '@/utils/evaluation';
import { createInitialSandboxData } from '@/services/seedData';

const STORAGE_KEY = 'sscd_quiz_portal_sandbox_v1';

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  const initial = createInitialSandboxData();
  saveStore(initial);
  return initial;
}

function saveStore(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

function logAudit(store, actor, action, entity_type, entity_id, details = {}) {
  store.audit_logs.unshift({
    id: generateId('aud'),
    actor_id: actor?.id || null,
    actor_name: actor?.full_name || 'System',
    actor_role: actor?.role || 'system',
    action,
    entity_type,
    entity_id,
    details,
    created_at: new Date().toISOString(),
  });
}

function enrichStudent(store, stu) {
  const cls = store.classes.find((c) => c.id === stu.class_id);
  const sec = store.sections.find((s) => s.id === stu.section_id);
  return {
    ...stu,
    class_name: cls?.name || '—',
    section_name: sec?.code || sec?.name || '—',
  };
}

function recomputeQuizRanks(store, quizId) {
  const quizResults = store.results
    .filter((r) => r.quiz_id === quizId)
    .map((r) => {
      const stu = store.students.find((s) => s.id === r.student_id);
      const att = store.quiz_attempts.find((a) => a.id === r.attempt_id);
      return {
        ...r,
        section_id: stu?.section_id || 'default',
        time_taken_seconds: att?.time_taken_seconds ?? 999999,
        submitted_at: att?.submitted_at || r.evaluated_at,
      };
    });
  // Rank strictly on each student's best score; never delete/overwrite non-best attempts
  const rankedBest = selectBestResultsPerStudent(quizResults);
  const rankMap = new Map(rankedBest.map((r) => [r.id, { rank: r.rank, section_rank: r.section_rank }]));
  store.results = store.results.map((r) => {
    if (r.quiz_id !== quizId) return r;
    if (rankMap.has(r.id)) return { ...r, ...rankMap.get(r.id) };
    return { ...r, rank: null, section_rank: null };
  });
}

/**
 * Unified API Service Layer
 * Supports Live Supabase when configured and Local Sandbox Mode otherwise.
 */
export const api = {
  isSandbox: !isSupabaseConfigured && isSandboxAllowed,

  resetSandbox() {
    const fresh = createInitialSandboxData();
    saveStore(fresh);
    return fresh;
  },

  // -------------------- AUTHENTICATION --------------------
  async loginStaff({ identifier, email, password, expectedRole }) {
    const loginId = String(identifier || email || '').trim();
    if (!loginId) throw new Error('Employee ID is required.');

    if (isSupabaseConfigured && supabase) {
      let authEmail = loginId;

      // Resolve Employee ID (or legacy email) to internal Supabase auth email
      const { data: resolved, error: resolveErr } = await supabase.rpc(
        'resolve_staff_login_email',
        { p_identifier: loginId }
      );
      if (!resolveErr && resolved) {
        if (!resolved.ok) {
          throw new Error(resolved.error || 'Staff account not found for this Employee ID.');
        }
        authEmail = resolved.auth_email;
      } else if (!loginId.includes('@')) {
        throw new Error(
          `Employee ID login requires migration 008 to be run in Supabase (${resolveErr?.message || 'RPC unavailable'}).`
        );
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password,
      });
      if (error) throw new Error(error.message);
      const { data: profile, error: profErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .maybeSingle();
      if (profErr) {
        throw new Error(
          `Unable to load staff profile (${profErr.code || 'RLS_ERROR'}): ${profErr.message}`
        );
      }
      if (!profile) {
        throw new Error(
          'Staff profile not found. Verify that public.profiles contains a row for your Auth user ID and RLS allows SELECT (id = auth.uid()).'
        );
      }
      if (!profile.is_active) throw new Error('Account is deactivated.');
      if (expectedRole && profile.role !== expectedRole && profile.role !== 'admin') {
        throw new Error(`Access denied for role "${profile.role}".`);
      }
      return profile;
    }

    const store = loadStore();
    const cleanId = loginId.toLowerCase();
    const profile = store.profiles.find(
      (p) =>
        (p.employee_id && p.employee_id.trim().toLowerCase() === cleanId) ||
        (p.email && p.email.toLowerCase() === cleanId)
    );
    if (!profile) {
      throw new Error('Staff account not found. Try Employee ID SU-CSE-104 (teacher) or SU-ADM-001 (admin).');
    }
    if (!profile.is_active) throw new Error('This staff account is suspended.');
    if (!password || String(password).length < 4) {
      throw new Error('Please enter a valid password (min 4 characters in sandbox).');
    }
    if (expectedRole === 'admin' && profile.role !== 'admin') {
      throw new Error('Administrator privileges required for Admin login.');
    }
    logAudit(store, profile, 'STAFF_LOGIN', 'profile', profile.id, { employee_id: profile.employee_id });
    saveStore(store);
    return profile;
  },

  async changeStaffPassword(newPassword) {
    if (!newPassword || String(newPassword).length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  },

  async logoutStaff() {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
  },

  // -------------------- SETTINGS & AUDIT --------------------
  async getAppSettings() {
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.from('app_settings').select('*');
      const inst = data?.find((d) => d.key === 'institution')?.value || {};
      const sec = data?.find((d) => d.key === 'exam_security')?.value || {};
      return {
        institutionName: inst.name || 'Sharnbasva University',
        department: inst.department || 'Computer Science & Engineering',
        defaultSubject: inst.defaultSubject || 'SSCD',
        activityTitle: inst.activityTitle || 'SSCD Quiz Activity',
        tabSwitchWarningThreshold: sec.tabSwitchWarningThreshold ?? 3,
        allowTabSwitchLogging: true,
        defaultPassingPercentage: 40,
      };
    }
    return loadStore().app_settings;
  },

  async updateAppSettings(settings, actor) {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('app_settings').upsert([
        {
          key: 'institution',
          value: {
            name: settings.institutionName,
            department: settings.department,
            defaultSubject: settings.defaultSubject,
            activityTitle: settings.activityTitle,
          },
          updated_by: actor?.id || null,
        },
        {
          key: 'exam_security',
          value: {
            tabSwitchWarningThreshold: settings.tabSwitchWarningThreshold,
          },
          updated_by: actor?.id || null,
        },
      ]);
      return this.getAppSettings();
    }
    const store = loadStore();
    store.app_settings = { ...store.app_settings, ...settings };
    logAudit(store, actor, 'SETTINGS_UPDATED', 'app_settings', 'global', settings);
    saveStore(store);
    return store.app_settings;
  },

  async getAuditLogs() {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return data || [];
    }
    return loadStore().audit_logs;
  },

  // -------------------- STAFF / TEACHERS (ADMIN) --------------------
  async getStaffProfiles() {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    }
    return loadStore().profiles;
  },

  async upsertStaffProfile(payload, actor) {
    const cleanEmpId = String(payload.employee_id || '').trim().toUpperCase();
    const cleanName = String(payload.full_name || '').trim();
    if (!cleanName || !cleanEmpId) {
      throw new Error('Full Name and Employee ID are required.');
    }

    if (isSupabaseConfigured && supabase) {
      if (payload.id) {
        const { error } = await supabase
          .from('profiles')
          .update({
            full_name: cleanName,
            role: payload.role === 'admin' ? 'admin' : 'teacher',
            department: payload.department || 'Computer Science & Engineering',
            employee_id: cleanEmpId,
            is_active: Boolean(payload.is_active),
          })
          .eq('id', payload.id);
        if (error) throw new Error(error.message);
      } else {
        const initialPassword = String(payload.password || '').trim();
        if (initialPassword.length < 6) {
          throw new Error('Initial password must be at least 6 characters.');
        }

        // Explicitly retrieve and verify the active admin JWT before invoking the Edge Function
        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (sessionErr) {
          throw new Error(`Session check failed: ${sessionErr.message}`);
        }
        let accessToken = sessionData?.session?.access_token;
        if (!accessToken) {
          const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
          if (refreshErr || !refreshed?.session?.access_token) {
            throw new Error('Your admin session has expired. Please sign out and sign in again.');
          }
          accessToken = refreshed.session.access_token;
        }

        const { data, error } = await supabase.functions.invoke('bulk-create-teacher', {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          body: {
            full_name: cleanName,
            employee_id: cleanEmpId,
            password: initialPassword,
            department: payload.department || 'Computer Science & Engineering',
            role: payload.role === 'admin' ? 'admin' : 'teacher',
            is_active: payload.is_active !== false,
          },
        });
        if (error) {
          let detailMessage = error.message;
          let stage = '';
          let statusCode = '';
          try {
            if (error.context && typeof error.context.json === 'function') {
              statusCode = error.context.status ? `HTTP ${error.context.status}` : '';
              const errBody = await error.context.json();
              if (errBody?.error) detailMessage = errBody.error;
              if (errBody?.stage) stage = ` [${errBody.stage}]`;
            }
          } catch {
            // Keep original error message if response body is not JSON
          }
          const prefix = statusCode ? `${statusCode}${stage}: ` : '';
          throw new Error(`${prefix}${detailMessage}`);
        }
        if (!data?.ok) {
          const stage = data?.stage ? ` [${data.stage}]` : '';
          throw new Error(`${data?.error || 'Failed to create staff account.'}${stage}`);
        }
      }
      return this.getStaffProfiles();
    }

    const store = loadStore();
    const dupEmp = store.profiles.find(
      (p) =>
        p.id !== payload.id &&
        p.employee_id &&
        p.employee_id.trim().toUpperCase() === cleanEmpId
    );
    if (dupEmp) {
      throw new Error(`Duplicate Employee ID: "${cleanEmpId}" is already assigned to ${dupEmp.full_name}.`);
    }

    if (payload.id) {
      store.profiles = store.profiles.map((p) =>
        p.id === payload.id
          ? {
              ...p,
              full_name: cleanName,
              employee_id: cleanEmpId,
              role: payload.role === 'admin' ? 'admin' : 'teacher',
              department: payload.department || p.department,
              is_active: Boolean(payload.is_active),
            }
          : p
      );
      logAudit(store, actor, 'STAFF_UPDATED', 'profile', payload.id, { employee_id: cleanEmpId, role: payload.role });
    } else {
      const internalEmail = `${cleanEmpId.toLowerCase().replace(/[^a-z0-9_-]/g, '')}@staff.sscd.local`;
      const created = {
        id: generateId('prof'),
        full_name: cleanName,
        employee_id: cleanEmpId,
        email: internalEmail,
        role: payload.role === 'admin' ? 'admin' : 'teacher',
        department: payload.department || 'Computer Science & Engineering',
        is_active: payload.is_active !== false,
        created_at: new Date().toISOString(),
      };
      store.profiles.unshift(created);
      logAudit(store, actor, 'STAFF_CREATED', 'profile', created.id, { employee_id: cleanEmpId, role: created.role });
    }
    saveStore(store);
    return store.profiles;
  },

  async deleteStaffProfile(id, actor) {
    if (isSupabaseConfigured && supabase) {
      if (id === actor?.id) throw new Error('You cannot delete your own active admin account.');
      const { error } = await supabase.from('profiles').update({ is_active: false }).eq('id', id);
      if (error) throw new Error(error.message);
      return this.getStaffProfiles();
    }
    const store = loadStore();
    const target = store.profiles.find((p) => p.id === id);
    if (target?.id === actor?.id) throw new Error('You cannot delete your own active admin account.');
    store.profiles = store.profiles.filter((p) => p.id !== id);
    logAudit(store, actor, 'TEACHER_DELETED', 'profile', id, { email: target?.email });
    saveStore(store);
    return store.profiles;
  },

  // -------------------- CLASSES & SECTIONS --------------------
  async getClassesAndSections({ includeInactive = false } = {}) {
    if (isSupabaseConfigured && supabase) {
      let clsQuery = supabase.from('classes').select('*').order('name');
      let secQuery = supabase.from('sections').select('*').order('code');
      if (!includeInactive) {
        clsQuery = clsQuery.eq('is_active', true);
        secQuery = secQuery.eq('is_active', true);
      }
      const [
        { data: classes, error: clsErr },
        { data: sections, error: secErr },
      ] = await Promise.all([clsQuery, secQuery]);

      if (clsErr) {
        throw new Error(`Failed to load classes (${clsErr.code || 'DB_ERROR'}): ${clsErr.message}`);
      }
      if (secErr) {
        throw new Error(`Failed to load sections (${secErr.code || 'DB_ERROR'}): ${secErr.message}`);
      }
      return { classes: classes || [], sections: sections || [] };
    }
    const store = loadStore();
    return {
      classes: includeInactive ? store.classes : store.classes.filter((c) => c.is_active !== false),
      sections: includeInactive ? store.sections : store.sections.filter((s) => s.is_active !== false),
    };
  },

  async saveClass(payload, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = payload.id
        ? await supabase.from('classes').update(payload).eq('id', payload.id)
        : await supabase.from('classes').insert(payload);
      if (error) throw new Error(error.message);
      return this.getClassesAndSections();
    }
    const store = loadStore();
    if (payload.id) {
      store.classes = store.classes.map((c) => (c.id === payload.id ? { ...c, ...payload } : c));
      logAudit(store, actor, 'CLASS_UPDATED', 'class', payload.id, { name: payload.name });
    } else {
      const dup = store.classes.some((c) => c.name.toLowerCase() === payload.name.trim().toLowerCase());
      if (dup) throw new Error('Class with this name already exists.');
      const cls = { id: generateId('cls'), is_active: true, created_at: new Date().toISOString(), ...payload };
      store.classes.push(cls);
      logAudit(store, actor, 'CLASS_CREATED', 'class', cls.id, { name: cls.name });
    }
    saveStore(store);
    return { classes: store.classes, sections: store.sections };
  },

  async deleteClass(id, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('classes').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return this.getClassesAndSections();
    }
    const store = loadStore();
    const hasStudents = store.students.some((s) => s.class_id === id);
    if (hasStudents) throw new Error('Cannot delete class while students are enrolled. Reassign students first.');
    store.classes = store.classes.filter((c) => c.id !== id);
    store.sections = store.sections.filter((s) => s.class_id !== id);
    logAudit(store, actor, 'CLASS_DELETED', 'class', id);
    saveStore(store);
    return { classes: store.classes, sections: store.sections };
  },

  async saveSection(payload, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = payload.id
        ? await supabase.from('sections').update(payload).eq('id', payload.id)
        : await supabase.from('sections').insert(payload);
      if (error) throw new Error(error.message);
      return this.getClassesAndSections();
    }
    const store = loadStore();
    if (payload.id) {
      store.sections = store.sections.map((s) => (s.id === payload.id ? { ...s, ...payload } : s));
      logAudit(store, actor, 'SECTION_UPDATED', 'section', payload.id, { code: payload.code });
    } else {
      const dup = store.sections.some((s) => s.code.toLowerCase() === payload.code.trim().toLowerCase());
      if (dup) throw new Error(`Section code "${payload.code}" already exists.`);
      const sec = { id: generateId('sec'), is_active: true, ...payload };
      store.sections.push(sec);
      logAudit(store, actor, 'SECTION_CREATED', 'section', sec.id, { code: sec.code });
    }
    saveStore(store);
    return { classes: store.classes, sections: store.sections };
  },

  async deleteSection(id, targetSectionIdOrActor = null, maybeActor = null) {
    // Support both deleteSection(id, actor) and deleteSection(id, targetSectionId, actor)
    const isObjectActor =
      targetSectionIdOrActor && typeof targetSectionIdOrActor === 'object';
    const targetSectionId = isObjectActor ? null : (targetSectionIdOrActor || null);
    const actor = isObjectActor ? targetSectionIdOrActor : maybeActor;

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('admin_delete_section_with_reassignment', {
        p_section_id: id,
        p_target_section_id: targetSectionId,
      });
      if (error) {
        throw new Error(error.message || 'Failed to delete section.');
      }
      if (!data?.ok) {
        throw new Error(data?.error || 'Could not delete section.');
      }
      const [cs, stuList] = await Promise.all([
        this.getClassesAndSections(),
        this.getStudents(),
      ]);
      return {
        classes: cs.classes,
        sections: cs.sections,
        students: stuList,
        summary: data,
      };
    }

    const store = loadStore();
    const sourceSection = store.sections.find((s) => s.id === id);
    if (!sourceSection) throw new Error('Section not found.');

    const affectedStudents = store.students.filter((s) => s.section_id === id);
    let targetSection = null;

    if (affectedStudents.length > 0) {
      if (!targetSectionId) {
        throw new Error(
          `Cannot delete section ${sourceSection.code}: ${affectedStudents.length} student(s) are still assigned. Please select a target section to reassign them first.`
        );
      }
      if (targetSectionId === id) {
        throw new Error('Target section must be different from the section being deleted.');
      }
      targetSection = store.sections.find((s) => s.id === targetSectionId);
      if (!targetSection) {
        throw new Error('Selected target section does not exist.');
      }

      // Atomically reassign all affected students (never delete students)
      store.students = store.students.map((s) =>
        s.section_id === id
          ? { ...s, section_id: targetSection.id, class_id: targetSection.class_id }
          : s
      );
    }

    // Remove quiz assignments referencing the deleted section (matches ON DELETE CASCADE)
    store.quiz_assignments = store.quiz_assignments.filter((qa) => qa.section_id !== id);
    store.sections = store.sections.filter((s) => s.id !== id);

    logAudit(
      store,
      actor,
      affectedStudents.length > 0 ? 'SECTION_DELETED_WITH_REASSIGNMENT' : 'SECTION_DELETED',
      'section',
      id,
      {
        deleted_section_code: sourceSection.code,
        reassigned_student_count: affectedStudents.length,
        target_section_code: targetSection?.code || null,
      }
    );
    saveStore(store);

    return {
      classes: store.classes,
      sections: store.sections,
      students: store.students.map((s) => enrichStudent(store, s)),
      summary: {
        ok: true,
        deleted_section_id: id,
        deleted_section_code: sourceSection.code,
        reassigned_count: affectedStudents.length,
        target_section_code: targetSection?.code || null,
      },
    };
  },

  // -------------------- STUDENTS (ACTIVE & ARCHIVED / REMOVED) --------------------
  async getStudents({ includeArchived = false, onlyArchived = false } = {}) {
    if (isSupabaseConfigured && supabase) {
      let query = supabase
        .from('students')
        .select('*, classes(name), sections(name, code)')
        .order('usn');
      if (onlyArchived) {
        query = query.not('archived_at', 'is', null);
      } else if (!includeArchived) {
        query = query.is('archived_at', null);
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data || []).map((s) => ({
        ...s,
        is_archived: Boolean(s.archived_at),
        class_name: s.classes?.name || '—',
        section_name: s.sections?.code || s.sections?.name || '—',
      }));
    }
    const store = loadStore();
    return store.students
      .filter((s) => {
        if (onlyArchived) return Boolean(s.archived_at);
        if (!includeArchived) return !s.archived_at;
        return true;
      })
      .map((s) => ({
        ...enrichStudent(store, s),
        is_archived: Boolean(s.archived_at),
      }));
  },

  async archiveStudent(studentId, reason = '', actor = null) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('admin_archive_student', {
        p_student_id: studentId,
        p_reason: reason || null,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Could not remove student.');
      return this.getStudents();
    }
    const store = loadStore();
    const stu = store.students.find((s) => s.id === studentId);
    if (!stu) throw new Error('Student not found.');
    stu.archived_at = new Date().toISOString();
    stu.archived_reason = reason?.trim() || null;
    stu.archived_by = actor?.id || null;
    logAudit(store, actor, 'STUDENT_ARCHIVED', 'student', studentId, {
      usn: stu.usn,
      full_name: stu.full_name,
      reason: stu.archived_reason,
    });
    saveStore(store);
    return this.getStudents();
  },

  async restoreStudent(studentId, targetSectionId = null, actor = null) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('admin_restore_student', {
        p_student_id: studentId,
        p_target_section_id: targetSectionId || null,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Could not restore student.');
      return this.getStudents({ onlyArchived: true });
    }
    const store = loadStore();
    const stu = store.students.find((s) => s.id === studentId);
    if (!stu) throw new Error('Student not found.');
    if (!stu.archived_at) throw new Error('Student is already active.');

    const destSectionId = targetSectionId || stu.section_id;
    const destSection = store.sections.find((s) => s.id === destSectionId);
    if (!destSection) throw new Error('Original section no longer exists. Please select a valid section.');

    const dupActive = store.students.find(
      (s) => s.id !== stu.id && !s.archived_at && normalizeUSN(s.usn) === normalizeUSN(stu.usn)
    );
    if (dupActive) throw new Error(`An active student with USN ${stu.usn} already exists.`);

    stu.archived_at = null;
    stu.archived_reason = null;
    stu.archived_by = null;
    stu.section_id = destSection.id;
    stu.class_id = destSection.class_id;
    stu.registration_status = 'registered';
    logAudit(store, actor, 'STUDENT_RESTORED', 'student', studentId, {
      usn: stu.usn,
      section_code: destSection.code,
    });
    saveStore(store);
    return this.getStudents({ onlyArchived: true });
  },

  async saveStudent(payload, actor) {
    const cleanUsn = normalizeUSN(payload.usn);
    if (isSupabaseConfigured && supabase) {
      const row = {
        full_name: payload.full_name.trim(),
        usn: cleanUsn,
        email: payload.email || null,
        class_id: payload.class_id,
        section_id: payload.section_id,
        registration_status: payload.registration_status || 'registered',
      };
      const { error } = payload.id
        ? await supabase.from('students').update(row).eq('id', payload.id)
        : await supabase.from('students').insert(row);
      if (error) throw new Error(error.message);
      return this.getStudents();
    }

    const store = loadStore();
    const dup = store.students.find(
      (s) => normalizeUSN(s.usn) === cleanUsn && s.id !== payload.id
    );
    if (dup) throw new Error(`Duplicate USN detected: ${cleanUsn} is already registered to ${dup.full_name}.`);

    if (payload.id) {
      store.students = store.students.map((s) =>
        s.id === payload.id ? { ...s, ...payload, usn: cleanUsn } : s
      );
      logAudit(store, actor, 'STUDENT_UPDATED', 'student', payload.id, { usn: cleanUsn });
    } else {
      const stu = {
        id: generateId('stu'),
        full_name: payload.full_name.trim(),
        usn: cleanUsn,
        email: payload.email?.trim() || '',
        class_id: payload.class_id,
        section_id: payload.section_id,
        registration_status: payload.registration_status || 'registered',
        created_at: new Date().toISOString(),
      };
      store.students.push(stu);
      logAudit(store, actor, 'STUDENT_ADDED', 'student', stu.id, { usn: cleanUsn });
    }
    saveStore(store);
    return store.students.map((s) => enrichStudent(store, s));
  },

  async bulkImportStudents(validRecords, actor) {
    if (isSupabaseConfigured && supabase) {
      const rows = validRecords.map((r) => ({
        full_name: r.full_name,
        usn: normalizeUSN(r.usn),
        class_id: r.class_id,
        section_id: r.section_id,
        email: r.email || null,
        registration_status: r.registration_status || 'registered',
      }));
      const { error } = await supabase.from('students').insert(rows);
      if (error) throw new Error(error.message);
      return this.getStudents();
    }

    const store = loadStore();
    const existingSet = new Set(store.students.map((s) => normalizeUSN(s.usn)));
    let added = 0;
    for (const r of validRecords) {
      const usn = normalizeUSN(r.usn);
      if (existingSet.has(usn)) continue;
      existingSet.add(usn);
      store.students.push({
        id: generateId('stu'),
        full_name: r.full_name,
        usn,
        email: r.email || '',
        class_id: r.class_id,
        section_id: r.section_id,
        registration_status: r.registration_status || 'registered',
        created_at: new Date().toISOString(),
      });
      added += 1;
    }
    logAudit(store, actor, 'STUDENTS_BULK_IMPORTED', 'student', 'bulk', { imported_count: added });
    saveStore(store);
    return store.students.map((s) => enrichStudent(store, s));
  },

  async deleteStudent(id, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('students').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return this.getStudents();
    }
    const store = loadStore();
    const target = store.students.find((s) => s.id === id);
    store.students = store.students.filter((s) => s.id !== id);
    logAudit(store, actor, 'STUDENT_DELETED', 'student', id, { usn: target?.usn });
    saveStore(store);
    return store.students.map((s) => enrichStudent(store, s));
  },

  // -------------------- QUESTION BANK --------------------
  async getQuestionBank() {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('question_bank').select('*').order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map((q) => ({ ...q, options: q.options_json || [] }));
    }
    return loadStore().question_bank;
  },

  async saveBankQuestion(item, actor) {
    if (isSupabaseConfigured && supabase) {
      const row = {
        subject: item.subject || 'SSCD',
        module: item.module || 'Module 1',
        topic: item.topic || 'General',
        difficulty: item.difficulty || 'medium',
        question_type: item.question_type || 'single_mcq',
        question_text: item.question_text,
        options_json: item.options || [],
        explanation: item.explanation || '',
        marks: Number(item.marks) || 1,
        negative_marks: Number(item.negative_marks) || 0,
        source_type: item.source_type || 'manual',
        created_by: actor?.id || null,
      };
      const { error } = item.id
        ? await supabase.from('question_bank').update(row).eq('id', item.id)
        : await supabase.from('question_bank').insert(row);
      if (error) throw new Error(error.message);
      return this.getQuestionBank();
    }
    const store = loadStore();
    if (item.id) {
      store.question_bank = store.question_bank.map((q) => (q.id === item.id ? { ...q, ...item } : q));
      logAudit(store, actor, 'QUESTION_BANK_UPDATED', 'question_bank', item.id);
    } else {
      const created = {
        id: generateId('qb'),
        subject: item.subject || 'SSCD',
        module: item.module || 'Module 1',
        topic: item.topic || 'General',
        difficulty: item.difficulty || 'medium',
        question_type: item.question_type || 'single_mcq',
        question_text: item.question_text,
        options: item.options || [],
        explanation: item.explanation || '',
        marks: Number(item.marks) || 1,
        negative_marks: Number(item.negative_marks) || 0,
        source_type: item.source_type || 'manual',
        created_at: new Date().toISOString(),
      };
      store.question_bank.unshift(created);
      logAudit(store, actor, 'QUESTION_BANK_ADDED', 'question_bank', created.id);
    }
    saveStore(store);
    return store.question_bank;
  },

  async deleteBankQuestion(id, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('question_bank').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return this.getQuestionBank();
    }
    const store = loadStore();
    store.question_bank = store.question_bank.filter((q) => q.id !== id);
    logAudit(store, actor, 'QUESTION_BANK_DELETED', 'question_bank', id);
    saveStore(store);
    return store.question_bank;
  },

  // -------------------- QUIZZES & QUESTIONS --------------------
  async getQuizzes() {
    if (isSupabaseConfigured && supabase) {
      const [{ data: quizzes, error }, { data: qCounts }, { data: assigns }, { data: attempts }] = await Promise.all([
        supabase.from('quizzes').select('*').order('created_at', { ascending: false }),
        supabase.from('questions').select('quiz_id'),
        supabase.from('quiz_assignments').select('quiz_id, section_id'),
        supabase.from('quiz_attempts').select('quiz_id, status'),
      ]);
      if (error) throw new Error(error.message);
      return (quizzes || []).map((q) => {
        const qAtts = (attempts || []).filter((a) => a.quiz_id === q.id);
        return {
          ...q,
          question_count: (qCounts || []).filter((x) => x.quiz_id === q.id).length,
          section_ids: (assigns || []).filter((a) => a.quiz_id === q.id).map((a) => a.section_id),
          attempt_count: qAtts.length,
          submitted_count: qAtts.filter((a) => a.status !== 'in_progress').length,
        };
      });
    }
    const store = loadStore();
    return store.quizzes.map((q) => {
      const qQuestions = store.questions.filter((item) => item.quiz_id === q.id);
      const qAssignments = store.quiz_assignments.filter((a) => a.quiz_id === q.id);
      const qAttempts = store.quiz_attempts.filter((a) => a.quiz_id === q.id);
      return {
        ...q,
        question_count: qQuestions.length,
        section_ids: qAssignments.map((a) => a.section_id),
        attempt_count: qAttempts.length,
        submitted_count: qAttempts.filter((a) => a.status !== 'in_progress').length,
      };
    });
  },

  async getQuizFull(quizId) {
    if (isSupabaseConfigured && supabase) {
      const [{ data: quiz, error }, { data: questions }, { data: assignments }, { data: studentAssigns }] = await Promise.all([
        supabase.from('quizzes').select('*').eq('id', quizId).single(),
        supabase.from('questions').select('*, question_options(*)').eq('quiz_id', quizId).order('order_index'),
        supabase.from('quiz_assignments').select('section_id').eq('quiz_id', quizId),
        supabase.from('quiz_student_assignments').select('student_id').eq('quiz_id', quizId),
      ]);
      if (error || !quiz) return null;
      return {
        quiz,
        questions: (questions || []).map((q) => ({
          ...q,
          options: (q.question_options || []).sort((a, b) => a.order_index - b.order_index),
        })),
        section_ids: (assignments || []).map((a) => a.section_id),
        student_ids: (studentAssigns || []).map((a) => a.student_id),
      };
    }
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) return null;
    const questions = store.questions
      .filter((q) => q.quiz_id === quizId)
      .sort((a, b) => a.order_index - b.order_index);
    const assignments = store.quiz_assignments.filter((a) => a.quiz_id === quizId);
    const studentAssigns = (store.quiz_student_assignments || []).filter((a) => a.quiz_id === quizId);
    return {
      quiz,
      questions,
      section_ids: assignments.map((a) => a.section_id),
      student_ids: studentAssigns.map((a) => a.student_id),
    };
  },

  async getQuizPublicSummary(accessCode) {
    const cleanCode = String(accessCode || '').trim().toUpperCase();
    if (!cleanCode) throw new Error('Quiz access code is required.');
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_quiz_public_summary', {
        p_access_code: cleanCode,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Quiz not found or not published.');
      return data.quiz;
    }
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.access_code.toUpperCase() === cleanCode);
    if (!quiz || quiz.status === 'draft') {
      throw new Error('Quiz not found or not yet published.');
    }
    const question_count = store.questions.filter((q) => q.quiz_id === quiz.id).length;
    return {
      id: quiz.id,
      title: quiz.title,
      subject: quiz.subject,
      activity_title: quiz.activity_title,
      description: quiz.description,
      duration_minutes: quiz.duration_minutes,
      total_marks: quiz.total_marks,
      question_count,
      start_time: quiz.start_time,
      end_time: quiz.end_time,
      status: quiz.status,
      max_attempts: quiz.max_attempts,
    };
  },

  async saveQuiz({ quizData, questionsData, sectionIds, studentIds = [] }, actor) {
    const totalMarks = (questionsData || []).reduce((sum, q) => sum + (Number(q.marks) || 1), 0);
    if (isSupabaseConfigured && supabase) {
      const row = {
        title: quizData.title.trim(),
        subject: quizData.subject?.trim() || 'SSCD',
        activity_title: quizData.activity_title?.trim() || 'SSCD Quiz Activity',
        description: quizData.description || '',
        instructions: quizData.instructions || '',
        access_code: (quizData.access_code || generateAccessCode(quizData.subject)).toUpperCase(),
        duration_minutes: Number(quizData.duration_minutes) || 30,
        total_marks: Math.round(totalMarks * 100) / 100,
        passing_percentage: Number(quizData.passing_percentage ?? 40),
        negative_marking_enabled: Boolean(quizData.negative_marking_enabled),
        default_negative_marks: Number(quizData.default_negative_marks || 0),
        start_time: new Date(quizData.start_time).toISOString(),
        end_time: new Date(quizData.end_time).toISOString(),
        status: quizData.status || 'draft',
        randomize_questions: Boolean(quizData.randomize_questions),
        randomize_options: Boolean(quizData.randomize_options),
        max_attempts: Number(quizData.max_attempts) || 1,
        results_released: Boolean(quizData.results_released),
        answer_key_visible: Boolean(quizData.answer_key_visible),
        leaderboard_visible: Boolean(quizData.leaderboard_visible),
        created_by: quizData.created_by || actor?.id || null,
      };
      const { data: savedQuiz, error: qErr } = quizData.id
        ? await supabase.from('quizzes').update(row).eq('id', quizData.id).select().single()
        : await supabase.from('quizzes').insert(row).select().single();
      if (qErr) throw new Error(qErr.message);

      const quizId = savedQuiz.id;
      const { error: delAssignErr } = await supabase.from('quiz_assignments').delete().eq('quiz_id', quizId);
      if (delAssignErr) throw new Error(delAssignErr.message);
      if (sectionIds?.length) {
        const { data: secRows, error: secErr } = await supabase.from('sections').select('id, class_id').in('id', sectionIds);
        if (secErr) throw new Error(secErr.message);
        if (secRows?.length) {
          const { error: insAssignErr } = await supabase.from('quiz_assignments').insert(
            secRows.map((s) => ({ quiz_id: quizId, class_id: s.class_id, section_id: s.id }))
          );
          if (insAssignErr) throw new Error(insAssignErr.message);
        }
      }

      const { error: delStuAssignErr } = await supabase.from('quiz_student_assignments').delete().eq('quiz_id', quizId);
      if (delStuAssignErr) throw new Error(delStuAssignErr.message);
      if (studentIds?.length) {
        const { error: insStuAssignErr } = await supabase.from('quiz_student_assignments').insert(
          studentIds.map((student_id) => ({ quiz_id: quizId, student_id }))
        );
        if (insStuAssignErr) throw new Error(insStuAssignErr.message);
      }

      const { error: delQErr } = await supabase.from('questions').delete().eq('quiz_id', quizId);
      if (delQErr) throw new Error(delQErr.message);
      for (let idx = 0; idx < (questionsData || []).length; idx += 1) {
        const q = questionsData[idx];
        const { data: insertedQ, error: insErr } = await supabase
          .from('questions')
          .insert({
            quiz_id: quizId,
            question_type: q.question_type || 'single_mcq',
            question_text: q.question_text.trim(),
            explanation: q.explanation || '',
            marks: Number(q.marks) || 1,
            negative_marks: Number(q.negative_marks) || 0,
            order_index: idx,
          })
          .select()
          .single();
        if (insErr) throw new Error(insErr.message);

        if (q.options?.length) {
          const { error: optErr } = await supabase.from('question_options').insert(
            q.options.map((o, oIdx) => ({
              question_id: insertedQ.id,
              option_label: o.option_label || String.fromCharCode(65 + oIdx),
              option_text: o.option_text.trim(),
              is_correct: Boolean(o.is_correct),
              order_index: oIdx,
            }))
          );
          if (optErr) throw new Error(optErr.message);
        }
      }
      return savedQuiz;
    }

    const store = loadStore();
    const isUpdate = Boolean(quizData.id);
    const quizId = quizData.id || generateId('quiz');

    const normalizedQuiz = {
      id: quizId,
      title: quizData.title.trim(),
      subject: quizData.subject?.trim() || 'SSCD',
      activity_title: quizData.activity_title?.trim() || 'SSCD Quiz Activity',
      description: quizData.description || '',
      instructions: quizData.instructions || '',
      access_code: (quizData.access_code || generateAccessCode(quizData.subject)).toUpperCase(),
      duration_minutes: Number(quizData.duration_minutes) || 30,
      total_marks: Math.round(totalMarks * 100) / 100,
      passing_percentage: Number(quizData.passing_percentage ?? 40),
      negative_marking_enabled: Boolean(quizData.negative_marking_enabled),
      default_negative_marks: Number(quizData.default_negative_marks || 0),
      start_time: new Date(quizData.start_time).toISOString(),
      end_time: new Date(quizData.end_time).toISOString(),
      status: quizData.status || 'draft',
      paused_at: quizData.paused_at || null,
      total_paused_seconds: quizData.total_paused_seconds || 0,
      randomize_questions: Boolean(quizData.randomize_questions),
      randomize_options: Boolean(quizData.randomize_options),
      max_attempts: Number(quizData.max_attempts) || 1,
      results_released: Boolean(quizData.results_released),
      answer_key_visible: Boolean(quizData.answer_key_visible),
      leaderboard_visible: Boolean(quizData.leaderboard_visible),
      created_by: quizData.created_by || actor?.id || null,
      created_at: quizData.created_at || new Date().toISOString(),
    };

    // Ensure unique access code
    const dupCode = store.quizzes.some(
      (q) => q.access_code.toUpperCase() === normalizedQuiz.access_code && q.id !== quizId
    );
    if (dupCode) {
      throw new Error(`Access code "${normalizedQuiz.access_code}" is already in use by another quiz.`);
    }

    if (isUpdate) {
      store.quizzes = store.quizzes.map((q) => (q.id === quizId ? normalizedQuiz : q));
    } else {
      store.quizzes.unshift(normalizedQuiz);
    }

    // Replace quiz assignments
    store.quiz_assignments = store.quiz_assignments.filter((a) => a.quiz_id !== quizId);
    for (const secId of sectionIds || []) {
      const sec = store.sections.find((s) => s.id === secId);
      if (sec) {
        store.quiz_assignments.push({
          id: generateId('qa'),
          quiz_id: quizId,
          class_id: sec.class_id,
          section_id: sec.id,
        });
      }
    }

    store.quiz_student_assignments = (store.quiz_student_assignments || []).filter(
      (a) => a.quiz_id !== quizId
    );
    for (const student_id of studentIds || []) {
      store.quiz_student_assignments.push({
        id: generateId('qsa'),
        quiz_id: quizId,
        student_id,
      });
    }

    // Replace questions preserving option IDs if present
    store.questions = store.questions.filter((q) => q.quiz_id !== quizId);
    (questionsData || []).forEach((q, idx) => {
      const qId = q.id && !String(q.id).startsWith('draft_') ? q.id : generateId('q');
      store.questions.push({
        id: qId,
        quiz_id: quizId,
        question_type: q.question_type || 'single_mcq',
        question_text: q.question_text.trim(),
        explanation: q.explanation || '',
        marks: Number(q.marks) || 1,
        negative_marks: Number(q.negative_marks) || 0,
        order_index: idx,
        options: (q.options || []).map((o, oIdx) => ({
          id: o.id || generateId('opt'),
          option_label: o.option_label || String.fromCharCode(65 + oIdx),
          option_text: o.option_text.trim(),
          is_correct: Boolean(o.is_correct),
          order_index: oIdx,
        })),
      });
    });

    logAudit(store, actor, isUpdate ? 'QUIZ_UPDATED' : 'QUIZ_CREATED', 'quiz', quizId, {
      title: normalizedQuiz.title,
      status: normalizedQuiz.status,
      questions: questionsData?.length || 0,
    });
    saveStore(store);
    return normalizedQuiz;
  },

  async duplicateQuiz(quizId, actor) {
    if (isSupabaseConfigured && supabase) {
      const full = await this.getQuizFull(quizId);
      if (!full) throw new Error('Quiz not found.');
      return this.saveQuiz(
        {
          quizData: {
            ...full.quiz,
            id: undefined,
            title: `${full.quiz.title} (Copy)`,
            access_code: generateAccessCode(full.quiz.subject),
            status: 'draft',
            results_released: false,
            answer_key_visible: false,
          },
          questionsData: full.questions,
          sectionIds: full.section_ids,
        },
        actor
      );
    }
    const store = loadStore();
    const orig = store.quizzes.find((q) => q.id === quizId);
    if (!orig) throw new Error('Quiz not found.');
    const newId = generateId('quiz');
    const copy = {
      ...orig,
      id: newId,
      title: `${orig.title} (Copy)`,
      access_code: generateAccessCode(orig.subject),
      status: 'draft',
      results_released: false,
      answer_key_visible: false,
      paused_at: null,
      total_paused_seconds: 0,
      created_at: new Date().toISOString(),
    };
    store.quizzes.unshift(copy);

    const origQuestions = store.questions.filter((q) => q.quiz_id === quizId);
    for (const q of origQuestions) {
      const newQId = generateId('q');
      store.questions.push({
        ...q,
        id: newQId,
        quiz_id: newId,
        options: q.options.map((o) => ({ ...o, id: generateId('opt') })),
      });
    }

    const origAssign = store.quiz_assignments.filter((a) => a.quiz_id === quizId);
    for (const a of origAssign) {
      store.quiz_assignments.push({ ...a, id: generateId('qa'), quiz_id: newId });
    }

    logAudit(store, actor, 'QUIZ_DUPLICATED', 'quiz', newId, { source_quiz_id: quizId });
    saveStore(store);
    return copy;
  },

  async deleteQuiz(quizId, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('quizzes').delete().eq('id', quizId);
      if (error) throw new Error(error.message);
      return;
    }
    const store = loadStore();
    const target = store.quizzes.find((q) => q.id === quizId);
    store.quizzes = store.quizzes.filter((q) => q.id !== quizId);
    store.questions = store.questions.filter((q) => q.quiz_id !== quizId);
    store.quiz_assignments = store.quiz_assignments.filter((a) => a.quiz_id !== quizId);
    store.quiz_attempts = store.quiz_attempts.filter((a) => a.quiz_id !== quizId);
    store.results = store.results.filter((r) => r.quiz_id !== quizId);
    logAudit(store, actor, 'QUIZ_DELETED', 'quiz', quizId, { title: target?.title });
    saveStore(store);
  },

  async updateQuizStatus(quizId, nextStatus, actor) {
    if (isSupabaseConfigured && supabase) {
      const { data: current } = await supabase.from('quizzes').select('status').eq('id', quizId).single();
      if (nextStatus === 'paused' && current?.status === 'active') {
        const { data, error } = await supabase.rpc('teacher_toggle_quiz_pause', { p_quiz_id: quizId, p_pause: true });
        if (error || !data?.ok) throw new Error(error?.message || data?.error || 'Pause failed');
      } else if (nextStatus === 'active' && current?.status === 'paused') {
        const { data, error } = await supabase.rpc('teacher_toggle_quiz_pause', { p_quiz_id: quizId, p_pause: false });
        if (error || !data?.ok) throw new Error(error?.message || data?.error || 'Resume failed');
      } else {
        const { error } = await supabase.from('quizzes').update({ status: nextStatus }).eq('id', quizId);
        if (error) throw new Error(error.message);
      }
      const { data: updated } = await supabase.from('quizzes').select('*').eq('id', quizId).single();
      return updated;
    }
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('Quiz not found.');

    if (nextStatus === 'paused' && quiz.status === 'active') {
      quiz.status = 'paused';
      quiz.paused_at = new Date().toISOString();
      logAudit(store, actor, 'QUIZ_PAUSED', 'quiz', quizId, { title: quiz.title });
    } else if (nextStatus === 'active' && quiz.status === 'paused') {
      const pausedMs = quiz.paused_at ? Date.now() - new Date(quiz.paused_at).getTime() : 0;
      const pausedSec = Math.max(0, Math.round(pausedMs / 1000));
      quiz.status = 'active';
      quiz.paused_at = null;
      quiz.total_paused_seconds = (quiz.total_paused_seconds || 0) + pausedSec;
      quiz.end_time = new Date(new Date(quiz.end_time).getTime() + pausedMs).toISOString();
      store.quiz_attempts = store.quiz_attempts.map((att) =>
        att.quiz_id === quizId && att.status === 'in_progress'
          ? { ...att, expires_at: new Date(new Date(att.expires_at).getTime() + pausedMs).toISOString() }
          : att
      );
      logAudit(store, actor, 'QUIZ_RESUMED', 'quiz', quizId, { paused_seconds: pausedSec });
    } else {
      if (nextStatus === 'active' || nextStatus === 'scheduled') {
        const qCount = store.questions.filter((q) => q.quiz_id === quizId).length;
        const aCount = store.quiz_assignments.filter((a) => a.quiz_id === quizId).length;
        if (qCount === 0) throw new Error('Cannot publish a quiz with 0 questions.');
        if (aCount === 0) throw new Error('Assign at least one section before publishing.');
      }
      quiz.status = nextStatus;
      logAudit(store, actor, 'QUIZ_STATUS_CHANGED', 'quiz', quizId, { status: nextStatus });
    }
    saveStore(store);
    return quiz;
  },

  // -------------------- MONITORING & RESULTS --------------------
  async getQuizMonitoring(quizId) {
    if (isSupabaseConfigured && supabase) {
      const [{ data: quiz, error }, { data: assigns }, { data: attempts }] = await Promise.all([
        supabase.from('quizzes').select('*').eq('id', quizId).single(),
        supabase.from('quiz_assignments').select('section_id').eq('quiz_id', quizId),
        supabase.from('quiz_attempts').select('*').eq('quiz_id', quizId),
      ]);
      if (error || !quiz) throw new Error('Quiz not found.');

      const secIds = (assigns || []).map((a) => a.section_id);
      let assignedStudents = [];
      if (secIds.length > 0) {
        const { data: stus } = await supabase
          .from('students')
          .select('*, classes(name), sections(name, code)')
          .in('section_id', secIds)
          .order('usn');
        assignedStudents = (stus || []).map((s) => ({
          ...s,
          class_name: s.classes?.name || '—',
          section_name: s.sections?.code || s.sections?.name || '—',
        }));
      }

      const rows = assignedStudents.map((stu) => {
        const stuAttempts = (attempts || []).filter((a) => a.student_id === stu.id);
        const latest = stuAttempts[stuAttempts.length - 1] || null;
        let status = 'not_started';
        if (latest) {
          status = latest.status;
        } else if (quiz.status === 'completed' || new Date() > new Date(quiz.end_time)) {
          status = 'absent';
        }
        return { student: stu, attempt: latest, participation_status: status };
      });
      return { quiz, rows, totalAssigned: assignedStudents.length };
    }
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('Quiz not found.');

    const assignedSectionIds = new Set(
      store.quiz_assignments.filter((a) => a.quiz_id === quizId).map((a) => a.section_id)
    );
    const assignedStudents = store.students
      .filter((s) => assignedSectionIds.has(s.section_id))
      .map((s) => enrichStudent(store, s));

    const attempts = store.quiz_attempts.filter((a) => a.quiz_id === quizId);

    const rows = assignedStudents.map((stu) => {
      const stuAttempts = attempts.filter((a) => a.student_id === stu.id);
      const latest = stuAttempts[stuAttempts.length - 1] || null;
      let status = 'not_started';
      if (latest) {
        status = latest.status;
      } else if (quiz.status === 'completed' || new Date() > new Date(quiz.end_time)) {
        status = 'absent';
      }
      return {
        student: stu,
        attempt: latest,
        participation_status: status,
      };
    });

    return { quiz, rows, totalAssigned: assignedStudents.length };
  },

  async getQuizResultsAndAnalytics(quizId) {
    if (isSupabaseConfigured && supabase) {
      const [{ data: quiz, error }, { data: assigns }, { data: questions }, { data: attempts }, { data: results }] =
        await Promise.all([
          supabase.from('quizzes').select('*').eq('id', quizId).single(),
          supabase.from('quiz_assignments').select('section_id').eq('quiz_id', quizId),
          supabase.from('questions').select('*, question_options(*)').eq('quiz_id', quizId).order('order_index'),
          supabase.from('quiz_attempts').select('*').eq('quiz_id', quizId),
          supabase.from('results').select('*').eq('quiz_id', quizId).order('rank'),
        ]);
      if (error || !quiz) throw new Error('Quiz not found.');

      const secIds = (assigns || []).map((a) => a.section_id);
      let assignedStudents = [];
      if (secIds.length > 0) {
        const { data: stus } = await supabase
          .from('students')
          .select('*, classes(name), sections(name, code)')
          .in('section_id', secIds)
          .order('usn');
        assignedStudents = (stus || []).map((s) => ({
          ...s,
          class_name: s.classes?.name || '—',
          section_name: s.sections?.code || s.sections?.name || '—',
        }));
      }

      const attIds = (attempts || []).map((a) => a.id);
      let answers = [];
      if (attIds.length > 0) {
        const { data: ansData } = await supabase.from('student_answers').select('*').in('attempt_id', attIds);
        answers = ansData || [];
      }

      const rawEnrichedResults = (results || []).map((r) => {
        const stu = assignedStudents.find((s) => s.id === r.student_id) || {};
        const att = (attempts || []).find((a) => a.id === r.attempt_id);
        return {
          ...r,
          student_name: stu.full_name || 'Unknown',
          usn: stu.usn || '—',
          class_name: stu.class_name || '—',
          section_id: stu.section_id,
          section_name: stu.section_name || '—',
          is_archived: Boolean(stu.archived_at),
          attempt_status: att?.status || 'submitted',
          time_taken_seconds: att?.time_taken_seconds || 0,
          submitted_at: att?.submitted_at || r.evaluated_at,
        };
      });

      const enrichedResults = selectBestResultsPerStudent(rawEnrichedResults);
      const attemptedIds = new Set([
        ...enrichedResults.map((r) => r.student_id),
        ...(attempts || []).map((a) => a.student_id),
      ]);
      const absentStudents = assignedStudents.filter((s) => !s.archived_at && !attemptedIds.has(s.id));

      return {
        quiz,
        questions: (questions || []).map((q) => ({
          ...q,
          options: (q.question_options || []).sort((a, b) => a.order_index - b.order_index),
        })),
        results: enrichedResults,
        absentStudents,
        assignedStudents,
        attempts: attempts || [],
        answers,
      };
    }
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('Quiz not found.');

    const assignedSectionIds = new Set(
      store.quiz_assignments.filter((a) => a.quiz_id === quizId).map((a) => a.section_id)
    );
    const assignedStudents = store.students
      .filter((s) => assignedSectionIds.has(s.section_id))
      .map((s) => enrichStudent(store, s));

    const questions = store.questions
      .filter((q) => q.quiz_id === quizId)
      .sort((a, b) => a.order_index - b.order_index);
    const attempts = store.quiz_attempts.filter((a) => a.quiz_id === quizId);
    const attemptIds = new Set(attempts.map((a) => a.id));
    const answers = store.student_answers.filter((a) => attemptIds.has(a.attempt_id));

    const rawResults = store.results
      .filter((r) => r.quiz_id === quizId)
      .map((r) => {
        const stu = assignedStudents.find((s) => s.id === r.student_id) ||
          enrichStudent(store, store.students.find((s) => s.id === r.student_id) || {});
        const att = attempts.find((a) => a.id === r.attempt_id);
        return {
          ...r,
          student_name: stu.full_name || 'Unknown',
          usn: stu.usn || '—',
          class_name: stu.class_name || '—',
          section_id: stu.section_id,
          section_name: stu.section_name || '—',
          is_archived: Boolean(stu.archived_at),
          attempt_status: att?.status || 'submitted',
          time_taken_seconds: att?.time_taken_seconds || 0,
          submitted_at: att?.submitted_at || r.evaluated_at,
        };
      });

    const results = selectBestResultsPerStudent(rawResults);
    const attemptedStudentIds = new Set([
      ...results.map((r) => r.student_id),
      ...attempts.map((a) => a.student_id),
    ]);
    const absentStudents = assignedStudents.filter((s) => !s.archived_at && !attemptedStudentIds.has(s.id));

    return {
      quiz,
      questions,
      results,
      absentStudents,
      assignedStudents,
      attempts,
      answers,
    };
  },

  async reevaluateAndReleaseQuizResults(quizId, { releaseResults, releaseAnswerKey, leaderboardVisible }, actor) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('teacher_evaluate_and_release_results', {
        p_quiz_id: quizId,
        p_release_results: Boolean(releaseResults),
        p_release_answer_key: Boolean(releaseAnswerKey),
        p_leaderboard_visible: typeof leaderboardVisible === 'boolean' ? leaderboardVisible : null,
      });
      if (error || !data?.ok) throw new Error(error?.message || data?.error || 'Re-evaluation failed.');
      const { data: quiz } = await supabase.from('quizzes').select('*').eq('id', quizId).single();
      return quiz;
    }
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('Quiz not found.');

    const questions = store.questions
      .filter((q) => q.quiz_id === quizId)
      .sort((a, b) => a.order_index - b.order_index);
    const finalizedAttempts = store.quiz_attempts.filter(
      (a) => a.quiz_id === quizId && (a.status === 'submitted' || a.status === 'auto_submitted')
    );

    for (const att of finalizedAttempts) {
      const attAnswers = store.student_answers.filter((a) => a.attempt_id === att.id);
      const evalRes = evaluateAttempt(quiz, questions, attAnswers);
      const existing = store.results.find((r) => r.attempt_id === att.id);
      if (existing) {
        Object.assign(existing, evalRes, {
          is_released: releaseResults,
          re_evaluated_at: new Date().toISOString(),
          evaluation_version: (existing.evaluation_version || 1) + 1,
        });
      } else {
        store.results.push({
          id: generateId('res'),
          attempt_id: att.id,
          quiz_id: quizId,
          student_id: att.student_id,
          reference_number: `SU-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${att.id.slice(-6).toUpperCase()}`,
          ...evalRes,
          is_released: releaseResults,
          evaluated_at: new Date().toISOString(),
          evaluation_version: 1,
        });
      }
    }

    recomputeQuizRanks(store, quizId);

    quiz.results_released = Boolean(releaseResults);
    quiz.answer_key_visible = Boolean(releaseAnswerKey);
    if (typeof leaderboardVisible === 'boolean') {
      quiz.leaderboard_visible = leaderboardVisible;
    }

    store.results = store.results.map((r) =>
      r.quiz_id === quizId ? { ...r, is_released: Boolean(releaseResults) } : r
    );

    logAudit(store, actor, 'RESULTS_REEVALUATED_AND_RELEASED', 'quiz', quizId, {
      attempts_evaluated: finalizedAttempts.length,
      results_released: releaseResults,
      answer_key_visible: releaseAnswerKey,
    });
    saveStore(store);
    return quiz;
  },

  // -------------------- ANNOUNCEMENTS --------------------
  async getAnnouncements() {
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.from('announcements').select('*').order('created_at', { ascending: false });
      return data || [];
    }
    return loadStore().announcements;
  },

  async createAnnouncement(payload, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('announcements').insert({
        title: payload.title.trim(),
        message: payload.message.trim(),
        priority: payload.priority || 'normal',
        target_class_id: payload.target_class_id || null,
        target_section_id: payload.target_section_id || null,
        quiz_id: payload.quiz_id || null,
        is_published: true,
        created_by: actor?.id || null,
      });
      if (error) throw new Error(error.message);
      return this.getAnnouncements();
    }
    const store = loadStore();
    const ann = {
      id: generateId('ann'),
      title: payload.title.trim(),
      message: payload.message.trim(),
      priority: payload.priority || 'normal',
      target_class_id: payload.target_class_id || null,
      target_section_id: payload.target_section_id || null,
      quiz_id: payload.quiz_id || null,
      is_published: true,
      created_by: actor?.id || null,
      created_at: new Date().toISOString(),
    };
    store.announcements.unshift(ann);
    logAudit(store, actor, 'ANNOUNCEMENT_PUBLISHED', 'announcement', ann.id, { title: ann.title });
    saveStore(store);
    return store.announcements;
  },

  async deleteAnnouncement(id, actor) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('announcements').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return this.getAnnouncements();
    }
    const store = loadStore();
    store.announcements = store.announcements.filter((a) => a.id !== id);
    logAudit(store, actor, 'ANNOUNCEMENT_DELETED', 'announcement', id);
    saveStore(store);
    return store.announcements;
  },

  // -------------------- DASHBOARD OVERVIEW --------------------
  async getAdminDashboardStats() {
    if (isSupabaseConfigured && supabase) {
      const [
        { data: students },
        { data: classes },
        { data: sections },
        { data: quizzes },
        { data: attempts },
        { data: results },
        { data: auditLogs },
      ] = await Promise.all([
        supabase.from('students').select('id, section_id, archived_at'),
        supabase.from('classes').select('id'),
        supabase.from('sections').select('id, code'),
        supabase.from('quizzes').select('id, status'),
        supabase.from('quiz_attempts').select('id, student_id, status'),
        supabase.from('results').select('quiz_id, student_id, marks_obtained, percentage'),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(10),
      ]);

      const stuList = (students || []).filter((s) => !s.archived_at);
      const totalArchivedStudents = (students || []).filter((s) => Boolean(s.archived_at)).length;
      const activeIds = new Set(stuList.map((s) => s.id));
      const qList = quizzes || [];
      const attList = (attempts || []).filter((a) => activeIds.has(a.student_id));
      const activeRawResults = (results || []).filter((r) => activeIds.has(r.student_id));
      const bestByQuizStudent = new Map();
      for (const r of activeRawResults) {
        const key = `${r.quiz_id}|${r.student_id}`;
        const prev = bestByQuizStudent.get(key);
        if (!prev || Number(r.marks_obtained) > Number(prev.marks_obtained)) {
          bestByQuizStudent.set(key, r);
        }
      }
      const resList = [...bestByQuizStudent.values()];

      const submittedAttempts = attList.filter((a) => a.status === 'submitted' || a.status === 'auto_submitted');
      const pendingAttempts = attList.filter((a) => a.status === 'in_progress').length;
      const studentsAttempted = new Set(submittedAttempts.map((a) => a.student_id)).size;
      const participationPct = stuList.length > 0
        ? Math.round((studentsAttempted / stuList.length) * 1000) / 10
        : 0;

      const avgMarks = resList.length
        ? Math.round((resList.reduce((a, b) => a + Number(b.marks_obtained), 0) / resList.length) * 100) / 100
        : 0;
      const highestMarks = resList.length ? Math.max(...resList.map((r) => Number(r.marks_obtained))) : 0;
      const avgPercentage = resList.length
        ? Math.round((resList.reduce((a, b) => a + Number(b.percentage), 0) / resList.length) * 100) / 100
        : 0;

      const sectionOverview = (sections || []).map((sec) => {
        const secStus = stuList.filter((s) => s.section_id === sec.id);
        const stuIds = new Set(secStus.map((s) => s.id));
        const secRes = resList.filter((r) => stuIds.has(r.student_id));
        const secAvgPct = secRes.length
          ? Math.round((secRes.reduce((a, b) => a + Number(b.percentage), 0) / secRes.length) * 10) / 10
          : 0;
        return { section: sec.code, students: secStus.length, attempts: secRes.length, avgPct: secAvgPct };
      });

      return {
        totalStudents: stuList.length,
        totalArchivedStudents,
        totalClasses: (classes || []).length,
        totalSections: (sections || []).length,
        totalQuizzes: qList.length,
        activeQuizzes: qList.filter((q) => q.status === 'active').length,
        completedQuizzes: qList.filter((q) => q.status === 'completed').length,
        studentsAttempted,
        pendingAttempts,
        participationPct,
        studentsAbsent: Math.max(0, stuList.length - studentsAttempted),
        avgMarks,
        highestMarks,
        avgPercentage,
        sectionOverview,
        recentActivity: auditLogs || [],
      };
    }
    const store = loadStore();
    const activeStudents = store.students.filter((s) => !s.archived_at);
    const totalArchivedStudents = store.students.filter((s) => Boolean(s.archived_at)).length;
    const activeIds = new Set(activeStudents.map((s) => s.id));
    const totalStudents = activeStudents.length;
    const totalClasses = store.classes.length;
    const totalSections = store.sections.length;
    const totalQuizzes = store.quizzes.length;
    const activeQuizzes = store.quizzes.filter((q) => q.status === 'active').length;
    const completedQuizzes = store.quizzes.filter((q) => q.status === 'completed').length;

    const activeAttempts = store.quiz_attempts.filter((a) => activeIds.has(a.student_id));
    const activeRawResults = store.results.filter((r) => activeIds.has(r.student_id));
    const bestByQuizStudent = new Map();
    for (const r of activeRawResults) {
      const key = `${r.quiz_id}|${r.student_id}`;
      const prev = bestByQuizStudent.get(key);
      if (!prev || Number(r.marks_obtained) > Number(prev.marks_obtained)) {
        bestByQuizStudent.set(key, r);
      }
    }
    const activeResults = [...bestByQuizStudent.values()];
    const submittedAttempts = activeAttempts.filter(
      (a) => a.status === 'submitted' || a.status === 'auto_submitted'
    );
    const pendingAttempts = activeAttempts.filter((a) => a.status === 'in_progress').length;
    const studentsAttempted = new Set(submittedAttempts.map((a) => a.student_id)).size;
    const studentsAbsent = Math.max(0, totalStudents - studentsAttempted);
    const participationPct = totalStudents > 0
      ? Math.round((studentsAttempted / totalStudents) * 1000) / 10
      : 0;

    const pctList = activeResults.map((r) => Number(r.percentage));
    const avgMarks = activeResults.length
      ? Math.round((activeResults.reduce((a, b) => a + Number(b.marks_obtained), 0) / activeResults.length) * 100) / 100
      : 0;
    const highestMarks = activeResults.length
      ? Math.max(...activeResults.map((r) => Number(r.marks_obtained)))
      : 0;
    const avgPercentage = pctList.length
      ? Math.round((pctList.reduce((a, b) => a + b, 0) / pctList.length) * 100) / 100
      : 0;

    // Section-wise student distribution & average score (active students only)
    const sectionOverview = store.sections.map((sec) => {
      const secStudents = activeStudents.filter((s) => s.section_id === sec.id);
      const stuIds = new Set(secStudents.map((s) => s.id));
      const secResults = activeResults.filter((r) => stuIds.has(r.student_id));
      const secAvgPct = secResults.length
        ? Math.round((secResults.reduce((a, b) => a + Number(b.percentage), 0) / secResults.length) * 10) / 10
        : 0;
      return {
        section: sec.code,
        students: secStudents.length,
        attempts: secResults.length,
        avgPct: secAvgPct,
      };
    });

    return {
      totalStudents,
      totalArchivedStudents,
      totalClasses,
      totalSections,
      totalQuizzes,
      activeQuizzes,
      completedQuizzes,
      studentsAttempted,
      pendingAttempts,
      participationPct,
      studentsAbsent,
      avgMarks,
      highestMarks,
      avgPercentage,
      sectionOverview,
      recentActivity: store.audit_logs.slice(0, 10),
    };
  },

  // -------------------- STUDENT AUTHENTICATION --------------------
  async activateStudentAccount({ fullName, usn, classId, sectionId, email, password }) {
    if (!fullName?.trim() || !usn?.trim() || !classId || !sectionId || !email?.trim() || !password) {
      throw new Error('All fields (Name, USN, Class, Section, Email, Password) are required.');
    }
    if (String(password).length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    if (isSupabaseConfigured && supabase) {
      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { full_name: fullName.trim(), usn: normalizeUSN(usn), role: 'student' } },
      });
      if (signUpErr) throw new Error(signUpErr.message);
      if (!signUpData?.session) {
        // Email confirmation may be enabled in Supabase Auth settings
        return {
          ok: true,
          needsEmailConfirmation: true,
          message: 'Check your email to confirm your account, then sign in to complete activation.',
        };
      }
      const { data: linkRes, error: linkErr } = await supabase.rpc('student_link_auth_user', {
        p_full_name: fullName.trim(),
        p_usn: normalizeUSN(usn),
        p_class_id: classId,
        p_section_id: sectionId,
      });
      if (linkErr || !linkRes?.ok) {
        await supabase.auth.signOut();
        throw new Error(linkErr?.message || linkRes?.error || 'Could not link account to student roster.');
      }
      return this.getStudentPortalData({
        usn: linkRes.student.usn,
        fullName: linkRes.student.full_name,
        classId: linkRes.student.class_id,
        sectionId: linkRes.student.section_id,
      });
    }

    // Local Sandbox Mode
    const store = loadStore();
    const stu = store.students.find((s) => normalizeUSN(s.usn) === normalizeUSN(usn));
    if (!stu) throw new Error('USN not found in the university student roster.');
    if (stu.archived_at) throw new Error('This student record has been removed from the active roster.');
    if (stu.full_name.trim().toLowerCase() !== fullName.trim().toLowerCase()) {
      throw new Error('Full name does not match the registered student record.');
    }
    if (stu.class_id !== classId || stu.section_id !== sectionId) {
      throw new Error('Class or section does not match your roster record.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const emailTaken = store.students.some(
      (s) => s.id !== stu.id && s.auth_email && s.auth_email.toLowerCase() === cleanEmail
    );
    if (emailTaken) throw new Error('This email is already linked to another student account.');

    stu.email = stu.email || cleanEmail;
    stu.auth_email = cleanEmail;
    stu.auth_password = password;
    stu.user_id = stu.user_id || generateId('usr');
    logAudit(store, { id: stu.user_id, full_name: stu.full_name, role: 'student' }, 'STUDENT_ACCOUNT_ACTIVATED', 'student', stu.id, { usn: stu.usn });
    saveStore(store);

    return this.getStudentPortalData({
      usn: stu.usn,
      fullName: stu.full_name,
      classId: stu.class_id,
      sectionId: stu.section_id,
    });
  },

  async loginStudentAccount({ email, password }) {
    if (!email?.trim() || !password) {
      throw new Error('Email and password are required.');
    }
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw new Error(error.message);
      const { data: stu, error: stuErr } = await supabase
        .from('students')
        .select('*')
        .eq('user_id', data.user.id)
        .maybeSingle();
      if (stuErr) throw new Error(stuErr.message);
      if (!stu) {
        await supabase.auth.signOut();
        throw new Error('No student roster record is linked to this email yet. Please use "Activate Account" first.');
      }
      if (stu.archived_at) {
        await supabase.auth.signOut();
        throw new Error('This student account has been removed from the active roster.');
      }
      return this.getStudentPortalData({
        usn: stu.usn,
        fullName: stu.full_name,
        classId: stu.class_id,
        sectionId: stu.section_id,
      });
    }

    const store = loadStore();
    const cleanEmail = email.trim().toLowerCase();
    const stu = store.students.find(
      (s) => (s.auth_email || s.email || '').toLowerCase() === cleanEmail && s.auth_password === password
    );
    if (!stu) throw new Error('Invalid email or password. If this is your first visit, click "Activate Account".');
    if (stu.archived_at) throw new Error('This student account has been removed from the active roster.');

    return this.getStudentPortalData({
      usn: stu.usn,
      fullName: stu.full_name,
      classId: stu.class_id,
      sectionId: stu.section_id,
    });
  },

  async resetStudentPassword({ email }) {
    if (!email?.trim()) throw new Error('Please enter your registered email address.');
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/student`,
      });
      if (error) throw new Error(error.message);
      return { ok: true, message: 'Password reset link sent to your email address.' };
    }
    return {
      ok: true,
      message: 'In Local Sandbox Mode, email delivery is simulated. Contact your coordinator to reset sandbox credentials.',
    };
  },

  async logoutStudentAccount() {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
  },

  // -------------------- STUDENT PORTAL & EXAM ENGINE --------------------
  async getStudentPortalData({ usn, fullName, classId, sectionId }) {
    if (!fullName?.trim() || !usn?.trim() || !classId || !sectionId) {
      throw new Error('Full name, USN, Class, and Section are all required for student verification.');
    }
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_student_portal_data', {
        p_usn: usn,
        p_full_name: fullName,
        p_class_id: classId,
        p_section_id: sectionId,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Student validation failed.');
      return data;
    }

    const store = loadStore();
    const cleanUsn = normalizeUSN(usn);
    const stu = store.students.find((s) => normalizeUSN(s.usn) === cleanUsn);
    if (!stu) throw new Error('USN not found in the university student roster.');
    if (stu.archived_at) {
      throw new Error('This student account has been archived/removed from the active roster.');
    }
    if (stu.registration_status !== 'registered') {
      throw new Error(`Student registration status is "${stu.registration_status}". Contact your faculty coordinator.`);
    }
    if (classId && stu.class_id !== classId) {
      throw new Error('Selected class does not match your registered roster record.');
    }
    if (sectionId && stu.section_id !== sectionId) {
      throw new Error('Selected section does not match your registered roster record.');
    }
    if (fullName && fullName.trim().toLowerCase() !== stu.full_name.trim().toLowerCase()) {
      throw new Error('Full name does not match the registered name for this USN.');
    }

    const enrichedStudent = enrichStudent(store, stu);
    const assignedQuizIds = new Set([
      ...store.quiz_assignments.filter((qa) => qa.section_id === stu.section_id).map((qa) => qa.quiz_id),
      ...(store.quiz_student_assignments || []).filter((qa) => qa.student_id === stu.id).map((qa) => qa.quiz_id),
    ]);

    const quizzes = store.quizzes
      .filter((q) => assignedQuizIds.has(q.id) && ['scheduled', 'active', 'paused', 'completed'].includes(q.status))
      .map((q) => ({
        id: q.id,
        title: q.title,
        subject: q.subject,
        activity_title: q.activity_title,
        description: q.description,
        instructions: q.instructions,
        access_code: q.access_code,
        duration_minutes: q.duration_minutes,
        total_marks: q.total_marks,
        passing_percentage: q.passing_percentage,
        start_time: q.start_time,
        end_time: q.end_time,
        status: q.status,
        max_attempts: q.max_attempts,
        results_released: q.results_released,
        answer_key_visible: q.answer_key_visible,
        leaderboard_visible: q.leaderboard_visible,
        negative_marking_enabled: q.negative_marking_enabled,
      }));

    const attempts = store.quiz_attempts
      .filter((a) => a.student_id === stu.id)
      .map((a) => {
        const quiz = store.quizzes.find((q) => q.id === a.quiz_id);
        const res = store.results.find((r) => r.attempt_id === a.id);
        const isReleased = Boolean(res && (res.is_released || quiz?.results_released));
        return {
          attempt_id: a.id,
          quiz_id: a.quiz_id,
          quiz_title: quiz?.title || 'Quiz',
          subject: quiz?.subject || 'SSCD',
          activity_title: quiz?.activity_title || 'SSCD Quiz Activity',
          attempt_number: a.attempt_number,
          status: a.status,
          started_at: a.started_at,
          submitted_at: a.submitted_at,
          time_taken_seconds: a.time_taken_seconds,
          result: isReleased
            ? {
                ...res,
                answer_key_visible: Boolean(quiz?.answer_key_visible),
              }
            : null,
        };
      })
      .sort((a, b) => new Date(b.started_at) - new Date(a.started_at));

    const announcements = store.announcements.filter(
      (ann) =>
        ann.is_published &&
        (!ann.target_class_id || ann.target_class_id === stu.class_id) &&
        (!ann.target_section_id || ann.target_section_id === stu.section_id)
    );

    return {
      ok: true,
      student: enrichedStudent,
      quizzes,
      attempts,
      announcements,
    };
  },

  async studentJoinQuiz({ fullName, usn, classId, sectionId, accessCode }) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('student_join_quiz', {
        p_full_name: fullName,
        p_usn: usn,
        p_class_id: classId,
        p_section_id: sectionId,
        p_access_code: accessCode,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Unable to enter quiz.');
      return data;
    }

    const store = loadStore();
    const stu = store.students.find((s) => normalizeUSN(s.usn) === normalizeUSN(usn));
    if (!stu) throw new Error('USN is not registered in the student roster.');
    if (stu.archived_at) throw new Error('Your student record has been removed from the active roster.');
    if (stu.full_name.trim().toLowerCase() !== String(fullName || '').trim().toLowerCase()) {
      throw new Error('Full name does not match the registered student record.');
    }
    if (stu.class_id !== classId || stu.section_id !== sectionId) {
      throw new Error('Selected class or section does not match your roster record.');
    }
    if (stu.registration_status !== 'registered') {
      throw new Error('Your registration status is not active.');
    }

    const quiz = store.quizzes.find(
      (q) => q.access_code.toUpperCase() === String(accessCode || '').trim().toUpperCase()
    );
    if (!quiz) throw new Error('Invalid quiz access code.');

    const assigned =
      store.quiz_assignments.some((qa) => qa.quiz_id === quiz.id && qa.section_id === stu.section_id) ||
      (store.quiz_student_assignments || []).some((qa) => qa.quiz_id === quiz.id && qa.student_id === stu.id);
    if (!assigned) throw new Error('This quiz is not assigned to your section or student account.');

    const activeGrants = (store.quiz_retest_grants || []).filter(
      (g) => g.quiz_id === quiz.id && g.student_id === stu.id && g.status === 'active'
    );
    const extraAttempts = activeGrants.reduce((sum, g) => sum + (Number(g.extra_attempts) || 0), 0);
    const maxExtDeadline = activeGrants.reduce((maxMs, g) => {
      if (!g.extended_deadline) return maxMs;
      const t = new Date(g.extended_deadline).getTime();
      return t > maxMs ? t : maxMs;
    }, new Date(quiz.end_time).getTime());

    if (quiz.status === 'paused') throw new Error('This examination is currently paused by the instructor.');
    if (quiz.status !== 'active' && extraAttempts === 0) {
      throw new Error(`Quiz is not active (current status: ${quiz.status}).`);
    }
    if (new Date() < new Date(quiz.start_time) && extraAttempts === 0) {
      throw new Error('Quiz has not started yet.');
    }
    if (Date.now() > maxExtDeadline) {
      throw new Error('Quiz window has ended.');
    }

    let attempt = store.quiz_attempts.find(
      (a) => a.quiz_id === quiz.id && a.student_id === stu.id && a.status === 'in_progress'
    );

    const quizQuestions = store.questions
      .filter((q) => q.quiz_id === quiz.id)
      .sort((a, b) => a.order_index - b.order_index);

    if (!attempt) {
      const priorCount = store.quiz_attempts.filter(
        (a) => a.quiz_id === quiz.id && a.student_id === stu.id
      ).length;
      const totalAllowed = Number(quiz.max_attempts || 1) + extraAttempts;
      if (priorCount >= totalAllowed) {
        throw new Error(`Maximum allowed attempts (${totalAllowed}) already completed. You may submit a Retest Request.`);
      }

      let orderIds = quizQuestions.map((q) => q.id);
      if (quiz.randomize_questions) {
        orderIds = [...orderIds].sort(() => Math.random() - 0.5);
      }

      const nowMs = Date.now();
      const durationEnd = nowMs + quiz.duration_minutes * 60 * 1000;
      const windowEnd = maxExtDeadline;

      attempt = {
        id: generateId('att'),
        quiz_id: quiz.id,
        student_id: stu.id,
        attempt_number: priorCount + 1,
        session_token: generateId('tok'),
        status: 'in_progress',
        started_at: new Date(nowMs).toISOString(),
        expires_at: new Date(Math.min(durationEnd, windowEnd)).toISOString(),
        last_activity_at: new Date(nowMs).toISOString(),
        submitted_at: null,
        time_taken_seconds: 0,
        question_order: orderIds,
        tab_switch_count: 0,
      };
      store.quiz_attempts.push(attempt);
      saveStore(store);
    }

    // CRITICAL SECURITY: Strip is_correct & explanation before sending questions to student!
    const sanitizedQuestions = quizQuestions.map((q) => {
      let opts = q.options.map((o) => ({
        id: o.id,
        option_label: o.option_label,
        option_text: o.option_text,
        order_index: o.order_index,
      }));
      if (quiz.randomize_options) {
        opts = [...opts].sort(() => Math.random() - 0.5);
      }
      return {
        id: q.id,
        question_type: q.question_type,
        question_text: q.question_text,
        marks: q.marks,
        negative_marks: q.negative_marks,
        order_index: q.order_index,
        options: opts,
      };
    });

    const savedAnswers = store.student_answers.filter((a) => a.attempt_id === attempt.id);

    return {
      ok: true,
      server_time: new Date().toISOString(),
      student: enrichStudent(store, stu),
      quiz: {
        id: quiz.id,
        title: quiz.title,
        subject: quiz.subject,
        activity_title: quiz.activity_title,
        instructions: quiz.instructions,
        duration_minutes: quiz.duration_minutes,
        total_marks: quiz.total_marks,
        negative_marking_enabled: quiz.negative_marking_enabled,
        status: quiz.status,
      },
      attempt: {
        id: attempt.id,
        session_token: attempt.session_token,
        attempt_number: attempt.attempt_number,
        started_at: attempt.started_at,
        expires_at: attempt.expires_at,
        question_order: attempt.question_order,
        tab_switch_count: attempt.tab_switch_count,
      },
      questions: sanitizedQuestions,
      saved_answers: savedAnswers,
    };
  },

  async studentSaveAnswer({ attemptId, sessionToken, questionId, selectedOptionIds, isMarkedForReview, clientSeq }) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('student_save_answer', {
        p_attempt_id: attemptId,
        p_session_token: sessionToken,
        p_question_id: questionId,
        p_selected_option_ids: selectedOptionIds || [],
        p_is_marked_for_review: Boolean(isMarkedForReview),
        p_client_seq: clientSeq || 1,
      });
      if (error) throw new Error(error.message);
      return data;
    }

    const store = loadStore();
    const attempt = store.quiz_attempts.find(
      (a) => a.id === attemptId && a.session_token === sessionToken
    );
    if (!attempt) return { ok: false, error: 'Invalid attempt session.' };
    if (attempt.status !== 'in_progress') {
      return { ok: false, error: 'Attempt already finalized.', status: attempt.status };
    }

    const quiz = store.quizzes.find((q) => q.id === attempt.quiz_id);
    if (quiz?.status === 'paused') {
      return { ok: false, paused: true, error: 'Examination is paused by instructor.' };
    }

    // 15s grace for network latency
    if (Date.now() > new Date(attempt.expires_at).getTime() + 15000) {
      return { ok: false, expired: true, error: 'Examination timer expired.' };
    }

    const existing = store.student_answers.find(
      (a) => a.attempt_id === attemptId && a.question_id === questionId
    );
    if (existing) {
      if ((clientSeq || 1) >= (existing.client_seq || 1)) {
        existing.selected_option_ids = selectedOptionIds || [];
        existing.client_seq = clientSeq || 1;
      }
      existing.is_marked_for_review = Boolean(isMarkedForReview);
      existing.is_visited = true;
      existing.answered_at = new Date().toISOString();
    } else {
      store.student_answers.push({
        id: generateId('ans'),
        attempt_id: attemptId,
        question_id: questionId,
        selected_option_ids: selectedOptionIds || [],
        is_marked_for_review: Boolean(isMarkedForReview),
        is_visited: true,
        client_seq: clientSeq || 1,
        answered_at: new Date().toISOString(),
      });
    }

    attempt.last_activity_at = new Date().toISOString();
    saveStore(store);
    return {
      ok: true,
      saved_at: new Date().toISOString(),
      quiz_status: quiz?.status,
      expires_at: attempt.expires_at,
    };
  },

  async studentRecordTabSwitch({ attemptId, sessionToken }) {
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.rpc('student_record_tab_switch', {
        p_attempt_id: attemptId,
        p_session_token: sessionToken,
      });
      return data;
    }
    const store = loadStore();
    const attempt = store.quiz_attempts.find(
      (a) => a.id === attemptId && a.session_token === sessionToken && a.status === 'in_progress'
    );
    if (!attempt) return { ok: false };
    attempt.tab_switch_count = (attempt.tab_switch_count || 0) + 1;
    attempt.last_activity_at = new Date().toISOString();
    saveStore(store);
    return { ok: true, tab_switch_count: attempt.tab_switch_count };
  },

  async studentCheckExamState({ attemptId, sessionToken }) {
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.rpc('student_check_exam_state', {
        p_attempt_id: attemptId,
        p_session_token: sessionToken,
      });
      return data || { ok: false };
    }
    const store = loadStore();
    const attempt = store.quiz_attempts.find(
      (a) => a.id === attemptId && a.session_token === sessionToken
    );
    if (!attempt) return { ok: false };
    const quiz = store.quizzes.find((q) => q.id === attempt.quiz_id);
    return {
      ok: true,
      server_time: new Date().toISOString(),
      expires_at: attempt.expires_at,
      quiz_status: quiz?.status,
      attempt_status: attempt.status,
    };
  },

  async studentSubmitAttempt({ attemptId, sessionToken, isAuto = false }) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('student_submit_attempt', {
        p_attempt_id: attemptId,
        p_session_token: sessionToken,
        p_is_auto: Boolean(isAuto),
      });
      if (error) throw new Error(error.message);
      return data;
    }

    const store = loadStore();
    const attempt = store.quiz_attempts.find(
      (a) => a.id === attemptId && a.session_token === sessionToken
    );
    if (!attempt) throw new Error('Invalid attempt session.');

    const quiz = store.quizzes.find((q) => q.id === attempt.quiz_id);

    // Idempotent check
    if (attempt.status === 'submitted' || attempt.status === 'auto_submitted') {
      const existingRes = store.results.find((r) => r.attempt_id === attemptId);
      return {
        ok: true,
        already_submitted: true,
        status: attempt.status,
        submitted_at: attempt.submitted_at,
        results_released: Boolean(existingRes?.is_released || quiz?.results_released),
      };
    }

    const nowIso = new Date().toISOString();
    attempt.status = isAuto ? 'auto_submitted' : 'submitted';
    attempt.submitted_at = nowIso;
    attempt.last_activity_at = nowIso;
    attempt.time_taken_seconds = Math.max(
      1,
      Math.round((Date.now() - new Date(attempt.started_at).getTime()) / 1000)
    );

    const questions = store.questions
      .filter((q) => q.quiz_id === quiz.id)
      .sort((a, b) => a.order_index - b.order_index);
    const attAnswers = store.student_answers.filter((a) => a.attempt_id === attemptId);
    const evalRes = evaluateAttempt(quiz, questions, attAnswers);

    const resultRow = {
      id: generateId('res'),
      attempt_id: attemptId,
      quiz_id: quiz.id,
      student_id: attempt.student_id,
      reference_number: `SU-${nowIso.slice(0, 10).replace(/-/g, '')}-${attemptId.slice(-6).toUpperCase()}`,
      ...evalRes,
      is_released: Boolean(quiz.results_released),
      evaluated_at: nowIso,
      evaluation_version: 1,
    };
    store.results.push(resultRow);
    recomputeQuizRanks(store, quiz.id);

    saveStore(store);
    return {
      ok: true,
      already_submitted: false,
      status: attempt.status,
      submitted_at: nowIso,
      results_released: Boolean(quiz.results_released),
    };
  },

  async getStudentResultDetail({ attemptId, usn, fullName }) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('student_get_result_detail', {
        p_attempt_id: attemptId,
        p_usn: usn,
        p_full_name: fullName || null,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Result unavailable.');
      return data;
    }
    const store = loadStore();
    const stu = store.students.find((s) => normalizeUSN(s.usn) === normalizeUSN(usn));
    if (!stu) throw new Error('Unauthorized student access.');
    if (fullName && stu.full_name.trim().toLowerCase() !== fullName.trim().toLowerCase()) {
      throw new Error('Student identity verification failed.');
    }

    const attempt = store.quiz_attempts.find((a) => a.id === attemptId && a.student_id === stu.id);
    if (!attempt) throw new Error('Attempt record not found for this student.');

    const quiz = store.quizzes.find((q) => q.id === attempt.quiz_id);
    const result = store.results.find((r) => r.attempt_id === attemptId);
    if (!result || (!result.is_released && !quiz?.results_released)) {
      throw new Error('Results for this examination have not been released yet.');
    }

    let reviewQuestions = [];
    if (quiz.answer_key_visible) {
      const questions = store.questions
        .filter((q) => q.quiz_id === quiz.id)
        .sort((a, b) => a.order_index - b.order_index);
      const ansMap = new Map(
        store.student_answers
          .filter((a) => a.attempt_id === attemptId)
          .map((a) => [a.question_id, a.selected_option_ids || []])
      );

      reviewQuestions = questions.map((q) => {
        const selectedIds = ansMap.get(q.id) || [];
        const correctIds = q.options.filter((o) => o.is_correct).map((o) => o.id);
        return {
          id: q.id,
          question_text: q.question_text,
          explanation: q.explanation,
          marks: q.marks,
          options: q.options,
          selected_option_ids: selectedIds,
          selected_labels: q.options.filter((o) => selectedIds.includes(o.id)).map((o) => `${o.option_label}) ${o.option_text}`),
          correct_labels: q.options.filter((o) => o.is_correct).map((o) => `${o.option_label}) ${o.option_text}`),
          is_correct: selectedIds.length > 0 && arraysEqualSorted(selectedIds, correctIds),
        };
      });
    }

    return {
      student: enrichStudent(store, stu),
      quiz,
      attempt,
      result,
      reviewQuestions,
    };
  },

  async getQuizLeaderboard(quizId) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_quiz_leaderboard', { p_quiz_id: quizId });
      if (error) throw new Error(error.message);
      return data || { visible: false, entries: [] };
    }
    const store = loadStore();
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) throw new Error('Quiz not found.');
    if (!quiz.leaderboard_visible || !quiz.results_released) {
      return { visible: false, entries: [] };
    }
    const rawEntries = store.results
      .filter((r) => r.quiz_id === quizId && r.is_released)
      .map((r) => {
        const rawStu = store.students.find((s) => s.id === r.student_id);
        if (!rawStu || rawStu.archived_at) return null;
        const stu = enrichStudent(store, rawStu);
        const att = store.quiz_attempts.find((a) => a.id === r.attempt_id);
        return {
          student_id: r.student_id,
          section_id: rawStu.section_id || 'default',
          student_name: stu.full_name,
          usn: stu.usn,
          section_name: stu.section_name,
          marks_obtained: r.marks_obtained,
          max_marks: r.max_marks,
          percentage: r.percentage,
          time_taken_seconds: att?.time_taken_seconds || 0,
          submitted_at: att?.submitted_at || r.evaluated_at,
        };
      })
      .filter(Boolean);

    const entries = selectBestResultsPerStudent(rawEntries).map((r) => ({
      rank: r.rank,
      section_rank: r.section_rank,
      student_name: r.student_name,
      usn: r.usn,
      section_name: r.section_name,
      marks_obtained: r.marks_obtained,
      max_marks: r.max_marks,
      percentage: r.percentage,
      time_taken_seconds: r.time_taken_seconds,
      attempt_count: r.attempt_count,
    }));

    return { visible: true, quizTitle: quiz.title, entries };
  },

  // -------------------- ROSTER-BASED STUDENT SESSION (NO EMAIL) --------------------
  async studentCreateSession({ fullName, usn, classId, sectionId }) {
    if (!fullName?.trim() || !usn?.trim() || !classId || !sectionId) {
      throw new Error('Full Name, USN, Class, and Section are all required.');
    }

    if (isSupabaseConfigured && supabase) {
      const { data: sess, error } = await supabase.rpc('student_create_session', {
        p_full_name: fullName.trim(),
        p_usn: normalizeUSN(usn),
        p_class_id: classId,
        p_section_id: sectionId,
      });
      if (error) throw new Error(error.message);
      if (!sess?.ok) throw new Error(sess?.error || 'Roster verification failed.');

      const portal = await this.getStudentPortalData({
        usn: sess.student.usn,
        fullName: sess.student.full_name,
        classId: sess.student.class_id,
        sectionId: sess.student.section_id,
      });
      return {
        ...portal,
        session_token: sess.session_token,
        session_expires_at: sess.expires_at,
      };
    }

    const portal = await this.getStudentPortalData({ fullName, usn, classId, sectionId });
    const store = loadStore();
    store.student_sessions = store.student_sessions || [];
    const sessionToken = generateId('ss');
    const expiresAt = new Date(Date.now() + 4 * 3600 * 1000).toISOString();
    store.student_sessions.push({
      id: generateId('ses'),
      student_id: portal.student.id,
      session_token: sessionToken,
      expires_at: expiresAt,
      revoked_at: null,
      created_at: new Date().toISOString(),
    });
    saveStore(store);

    return {
      ...portal,
      session_token: sessionToken,
      session_expires_at: expiresAt,
    };
  },

  // -------------------- RETEST GRANTS & REQUESTS --------------------
  async studentSubmitRetestRequest({ sessionToken, quizId, reasonCategory, explanation, additionalDetails }) {
    if (!explanation?.trim()) throw new Error('Please provide an explanation for your retest request.');

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('student_submit_retest_request', {
        p_session_token: sessionToken,
        p_quiz_id: quizId,
        p_reason_category: reasonCategory,
        p_explanation: explanation.trim(),
        p_additional_details: additionalDetails || null,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Could not submit retest request.');
      return data.request;
    }

    const store = loadStore();
    store.student_sessions = store.student_sessions || [];
    store.retest_requests = store.retest_requests || [];
    const sess = store.student_sessions.find(
      (s) => s.session_token === sessionToken && !s.revoked_at && new Date(s.expires_at).getTime() > Date.now()
    );
    if (!sess) throw new Error('Your student session has expired. Please re-enter with your Name and USN.');

    const stu = store.students.find((s) => s.id === sess.student_id);
    if (!stu || stu.archived_at) throw new Error('Student account is not active.');

    const dupPending = store.retest_requests.some(
      (r) => r.student_id === stu.id && r.quiz_id === quizId && r.status === 'pending'
    );
    if (dupPending) throw new Error('You already have a pending retest request for this quiz.');

    const req = {
      id: generateId('rreq'),
      quiz_id: quizId,
      student_id: stu.id,
      reason_category: reasonCategory,
      explanation: explanation.trim(),
      additional_details: additionalDetails?.trim() || null,
      status: 'pending',
      granted_attempts: null,
      new_deadline: null,
      decision_note: null,
      reviewed_by: null,
      reviewed_by_name: null,
      reviewed_at: null,
      created_at: new Date().toISOString(),
    };
    store.retest_requests.unshift(req);
    saveStore(store);
    return req;
  },

  async getStudentRetestOverview(studentId) {
    if (isSupabaseConfigured && supabase) {
      // Returned cleanly inside staff views or sandbox
      return { grants: [], requests: [] };
    }
    const store = loadStore();
    return {
      grants: (store.quiz_retest_grants || []).filter((g) => g.student_id === studentId),
      requests: (store.retest_requests || []).filter((r) => r.student_id === studentId),
    };
  },

  async getRetestManagementData() {
    if (isSupabaseConfigured && supabase) {
      const [{ data: requests }, { data: grants }, { data: students }, { data: quizzes }] =
        await Promise.all([
          supabase.from('retest_requests').select('*').order('created_at', { ascending: false }),
          supabase.from('quiz_retest_grants').select('*').order('created_at', { ascending: false }),
          supabase.from('students').select('*, classes(name), sections(name, code)').is('archived_at', null).order('usn'),
          supabase.from('quizzes').select('id, title, subject, max_attempts, status, end_time').order('created_at', { ascending: false }),
        ]);

      const stuMap = new Map(
        (students || []).map((s) => [
          s.id,
          { ...s, class_name: s.classes?.name || '—', section_name: s.sections?.code || s.sections?.name || '—' },
        ])
      );
      const quizMap = new Map((quizzes || []).map((q) => [q.id, q]));

      return {
        students: [...stuMap.values()],
        quizzes: quizzes || [],
        requests: (requests || []).map((r) => ({
          ...r,
          student: stuMap.get(r.student_id) || { full_name: 'Student', usn: '—', section_name: '—' },
          quiz: quizMap.get(r.quiz_id) || { title: 'Quiz' },
        })),
        grants: (grants || []).map((g) => ({
          ...g,
          student: stuMap.get(g.student_id) || { full_name: 'Student', usn: '—', section_name: '—' },
          quiz: quizMap.get(g.quiz_id) || { title: 'Quiz' },
        })),
      };
    }

    const store = loadStore();
    const activeStudents = store.students
      .filter((s) => !s.archived_at)
      .map((s) => enrichStudent(store, s));
    const stuMap = new Map(activeStudents.map((s) => [s.id, s]));
    const quizMap = new Map(store.quizzes.map((q) => [q.id, q]));

    return {
      students: activeStudents,
      quizzes: store.quizzes,
      requests: (store.retest_requests || []).map((r) => ({
        ...r,
        student: stuMap.get(r.student_id) || enrichStudent(store, store.students.find((s) => s.id === r.student_id) || {}),
        quiz: quizMap.get(r.quiz_id) || { title: 'Quiz' },
      })),
      grants: (store.quiz_retest_grants || []).map((g) => ({
        ...g,
        student: stuMap.get(g.student_id) || enrichStudent(store, store.students.find((s) => s.id === g.student_id) || {}),
        quiz: quizMap.get(g.quiz_id) || { title: 'Quiz' },
        previous_attempts: store.quiz_attempts.filter(
          (a) => a.quiz_id === g.quiz_id && a.student_id === g.student_id
        ).length,
      })),
    };
  },

  async staffGrantRetest({ quizId, studentId, extraAttempts = 1, reason, extendedDeadline = null }, actor) {
    if (!quizId || !studentId || !reason?.trim()) {
      throw new Error('Quiz, Student, and Reason are required.');
    }
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('staff_grant_retest', {
        p_quiz_id: quizId,
        p_student_id: studentId,
        p_extra_attempts: Number(extraAttempts) || 1,
        p_reason: reason.trim(),
        p_extended_deadline: extendedDeadline ? new Date(extendedDeadline).toISOString() : null,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Could not grant retest.');
      return data.grant;
    }

    const store = loadStore();
    store.quiz_retest_grants = store.quiz_retest_grants || [];
    const grant = {
      id: generateId('rgrant'),
      quiz_id: quizId,
      student_id: studentId,
      extra_attempts: Number(extraAttempts) || 1,
      extended_deadline: extendedDeadline ? new Date(extendedDeadline).toISOString() : null,
      reason: reason.trim(),
      status: 'active',
      granted_by: actor?.id || null,
      granted_by_name: actor?.full_name || 'Faculty',
      revoked_at: null,
      created_at: new Date().toISOString(),
    };
    store.quiz_retest_grants.unshift(grant);
    logAudit(store, actor, 'RETEST_GRANTED', 'quiz_retest_grant', grant.id, {
      quiz_id: quizId,
      student_id: studentId,
      extra_attempts: grant.extra_attempts,
      reason: grant.reason,
    });
    saveStore(store);
    return grant;
  },

  async staffReviewRetestRequest({ requestId, decision, extraAttempts = 1, newDeadline = null, decisionNote = '' }, actor) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('staff_review_retest_request', {
        p_request_id: requestId,
        p_decision: decision,
        p_extra_attempts: Number(extraAttempts) || 1,
        p_new_deadline: newDeadline ? new Date(newDeadline).toISOString() : null,
        p_decision_note: decisionNote || null,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || 'Could not review retest request.');
      return data;
    }

    const store = loadStore();
    store.retest_requests = store.retest_requests || [];
    store.quiz_retest_grants = store.quiz_retest_grants || [];
    const req = store.retest_requests.find((r) => r.id === requestId);
    if (!req) throw new Error('Retest request not found.');
    if (req.status !== 'pending') throw new Error('This request has already been reviewed.');

    req.status = decision;
    req.granted_attempts = decision === 'approved' ? Number(extraAttempts) || 1 : 0;
    req.new_deadline = decision === 'approved' && newDeadline ? new Date(newDeadline).toISOString() : null;
    req.decision_note = decisionNote?.trim() || null;
    req.reviewed_by = actor?.id || null;
    req.reviewed_by_name = actor?.full_name || 'Faculty';
    req.reviewed_at = new Date().toISOString();

    if (decision === 'approved') {
      store.quiz_retest_grants.unshift({
        id: generateId('rgrant'),
        quiz_id: req.quiz_id,
        student_id: req.student_id,
        extra_attempts: req.granted_attempts,
        extended_deadline: req.new_deadline,
        reason: req.decision_note || `Approved retest request: ${req.reason_category}`,
        status: 'active',
        granted_by: actor?.id || null,
        granted_by_name: actor?.full_name || 'Faculty',
        revoked_at: null,
        created_at: new Date().toISOString(),
      });
    }

    logAudit(
      store,
      actor,
      decision === 'approved' ? 'RETEST_REQUEST_APPROVED' : 'RETEST_REQUEST_REJECTED',
      'retest_request',
      requestId,
      { extra_attempts: req.granted_attempts, note: req.decision_note }
    );
    saveStore(store);
    return { ok: true, status: decision };
  },

  async staffRevokeRetestGrant(grantId, actor) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('staff_revoke_retest_grant', { p_grant_id: grantId });
      if (error || !data?.ok) throw new Error(error?.message || data?.error || 'Could not revoke grant.');
      return data;
    }
    const store = loadStore();
    const grant = (store.quiz_retest_grants || []).find((g) => g.id === grantId);
    if (grant && grant.status === 'active') {
      grant.status = 'revoked';
      grant.revoked_at = new Date().toISOString();
      logAudit(store, actor, 'RETEST_GRANT_REVOKED', 'quiz_retest_grant', grantId);
      saveStore(store);
    }
    return { ok: true };
  },
};
