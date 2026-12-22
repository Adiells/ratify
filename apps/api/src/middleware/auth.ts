import type { Context, MiddlewareHandler } from 'hono';

export interface AuthMember { id: string; user_id: string | null; email: string; role: 'admin' | 'member'; is_active: boolean; [key: string]: unknown }
export interface AuthDependencies { supabase: any }
export type AuthContext = { Variables: { member: AuthMember; authUserId: string } };

export function createAuth(deps: AuthDependencies): MiddlewareHandler<AuthContext> {
  return async (c, next) => {
    const match = /^Bearer\s+(.+)$/i.exec(c.req.header('Authorization') ?? '');
    if (!match) return c.json({ error: 'Unauthorized' }, 401);
    const { data, error } = await deps.supabase.auth.getUser(match[1]);
    const user = data?.user;
    if (error || !user) return c.json({ error: 'Unauthorized' }, 401);
    let result = await deps.supabase.from('members').select('*').eq('user_id', user.id).maybeSingle();
    if (!result.data && user.email) {
      result = await deps.supabase.from('members').select('*').ilike('email', user.email.toLowerCase()).maybeSingle();
      if (result.data) {
        const linked = await deps.supabase.from('members').update({ user_id: user.id }).eq('id', result.data.id);
        if (linked.error) return c.json({ error: 'Member linking failed' }, 500);
        result.data.user_id = user.id;
      }
    }
    if (result.error) return c.json({ error: 'Member lookup failed' }, 500);
    if (!result.data || !result.data.is_active) return c.json({ error: 'Forbidden' }, 403);
    c.set('member', result.data as AuthMember);
    c.set('authUserId', user.id);
    await next();
  };
}

export const requireAdmin: MiddlewareHandler<AuthContext> = async (c: Context<AuthContext>, next) => {
  if (c.get('member').role !== 'admin') return c.json({ error: 'Forbidden' }, 403);
  await next();
};
