import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { Member } from '@ratify/shared';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  member: Member | null;
  loading: boolean;
  memberError: string | null;
  refreshMember: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [memberError, setMemberError] = useState<string | null>(null);

  const loadMemberForUser = useCallback(async (user: User | null) => {
    if (!supabase || !user) {
      setMember(null);
      setMemberError(null);
      return;
    }

    setMemberError(null);
    const { data, error } = await supabase
      .from('members')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      setMemberError(
        'Não foi possível carregar seu perfil de participante. Tente atualizar a página.',
      );
      setMember(null);
      return;
    }

    if (data) {
      setMember(data as Member);
      return;
    }

    // Fallback check by lowercase email in case trigger link just happened
    if (user.email) {
      const { data: byEmail, error: emailError } = await supabase
        .from('members')
        .select('*')
        .eq('email', user.email.toLowerCase())
        .maybeSingle();

      if (!emailError && byEmail) {
        setMember(byEmail as Member);
        return;
      }
    }

    setMember(null);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!isMounted) return;
        setSession(data.session);
        await loadMemberForUser(data.session?.user ?? null);
        if (isMounted) {
          setLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);
      void loadMemberForUser(nextSession?.user ?? null).finally(() => {
        if (isMounted) {
          setLoading(false);
        }
      });
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadMemberForUser]);

  const refreshMember = useCallback(async () => {
    await loadMemberForUser(session?.user ?? null);
  }, [loadMemberForUser, session?.user]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setMember(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        member,
        loading,
        memberError,
        refreshMember,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
