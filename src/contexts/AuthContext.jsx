import { createContext, useContext, useState } from 'react';
import { api } from '@/services/api';

const SESSION_KEY = 'sscd_staff_session_v1';
const STUDENT_SESSION_KEY = 'sscd_student_session_v1';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [studentSession, setStudentSession] = useState(() => {
    try {
      const raw = sessionStorage.getItem(STUDENT_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const loginStaff = async (credentials) => {
    const profile = await api.loginStaff(credentials);
    setUser(profile);
    localStorage.setItem(SESSION_KEY, JSON.stringify(profile));
    return profile;
  };

  const logoutStaff = async () => {
    await api.logoutStaff();
    setUser(null);
    localStorage.removeItem(SESSION_KEY);
  };

  const saveStudentSession = (data) => {
    setStudentSession(data);
    sessionStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(data));
  };

  const clearStudentSession = () => {
    setStudentSession(null);
    sessionStorage.removeItem(STUDENT_SESSION_KEY);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loginStaff,
        logoutStaff,
        studentSession,
        saveStudentSession,
        clearStudentSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
