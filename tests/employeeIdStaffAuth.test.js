import { describe, it, expect, beforeEach } from 'vitest';
import { api } from '@/services/api';

describe('Employee ID Staff Account Creation & Email-Free Login', () => {
  let admin;

  beforeEach(async () => {
    localStorage.clear();
    api.resetSandbox();
    admin = await api.loginStaff({
      identifier: 'SU-ADM-001',
      password: 'password123',
      expectedRole: 'admin',
    });
  });

  it('creates teacher and admin accounts with Employee ID only (no email required)', async () => {
    const afterT1 = await api.upsertStaffProfile(
      {
        full_name: 'Prof. Mahesh Gowda',
        employee_id: 'SU-CSE-201',
        role: 'teacher',
        department: 'CSE',
        password: 'InitialPassword1!',
        is_active: true,
      },
      admin
    );
    expect(afterT1.find((p) => p.employee_id === 'SU-CSE-201')).toBeDefined();

    const afterT2 = await api.upsertStaffProfile(
      {
        full_name: 'Dr. Kavita Rao',
        employee_id: 'SU-ADM-002',
        role: 'admin',
        department: 'CSE',
        password: 'AdminPassword2!',
        is_active: true,
      },
      admin
    );
    expect(afterT2.find((p) => p.employee_id === 'SU-ADM-002')?.role).toBe('admin');
  });

  it('prevents duplicate Employee IDs (case-insensitive)', async () => {
    await expect(
      api.upsertStaffProfile(
        {
          full_name: 'Duplicate Faculty',
          employee_id: 'su-cse-104',
          role: 'teacher',
          department: 'CSE',
          password: 'Password123!',
          is_active: true,
        },
        admin
      )
    ).rejects.toThrow(/Duplicate Employee ID/i);
  });

  it('authenticates teachers using Employee ID and blocks teacher from admin role', async () => {
    const teacher = await api.loginStaff({
      identifier: 'SU-CSE-104',
      password: 'password123',
      expectedRole: 'teacher',
    });
    expect(teacher.role).toBe('teacher');
    expect(teacher.employee_id).toBe('SU-CSE-104');

    await expect(
      api.loginStaff({
        identifier: 'SU-CSE-104',
        password: 'password123',
        expectedRole: 'admin',
      })
    ).rejects.toThrow(/Administrator privileges required/i);
  });
});
