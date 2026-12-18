import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { supabase, isSupabaseConfigured, isSandboxAllowed } from '@/lib/supabase';

const SESSION_KEY = 'sscd_staff_session_v1';
const STUDENT_SESSION_KEY = 'sscd_student_session_v1';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    if (isSupabaseConfigured || !isSandboxAllowed) {
      return null;
    }
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);

  const [studentSession, setStudentSession] = useState(() => {
    try {
      const raw = sessionStorage.getItem(STUDENT_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return undefined;
    }

    let active = true;
    const syncSession = async () => {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData?.user) {
          if (active) setUser(null);
          return;
        }
        const { data: profile, error: profErr } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userData.user.id)
          .maybeSingle();
        if (active) {
          if (profErr) {
            console.error('Failed to read staff profile:', profErr);
            setUser(null);
          } else if (profile && profile.is_active && ['admin', 'teacher'].includes(profile.role)) {
            setUser(profile);
          } else {
            await supabase.auth.signOut();
            setUser(null);
          }
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    syncSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        setUser(null);
        setAuthLoading(false);
      } else {
        syncSession();
      }
    });

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const loginStaff = async (credentials) => {
    const profile = await api.loginStaff(credentials);
    setUser(profile);
    if (!isSupabaseConfigured && isSandboxAllowed) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(profile));
    }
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
        authLoading,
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
