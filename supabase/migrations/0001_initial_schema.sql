-- Ratify initial database schema, helpers, view, and RLS policies.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;

-- Tables ---------------------------------------------------------------------

CREATE TABLE public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  joined_month DATE NOT NULL CHECK (EXTRACT(DAY FROM joined_month) = 1),
  is_active BOOLEAN NOT NULL DEFAULT true,
  pix_aliases TEXT[] NOT NULL DEFAULT '{}'::text[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.plan_pricing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  effective_from DATE NOT NULL UNIQUE,
  total_plan_cents INTEGER NOT NULL CHECK (total_plan_cents > 0),
  slots_count INTEGER NOT NULL CHECK (slots_count > 0),
  monthly_share_cents INTEGER NOT NULL CHECK (monthly_share_cents > 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  paid_at DATE NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  months_credited NUMERIC(8,4) NOT NULL CHECK (months_credited > 0),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'reverted')),
  source TEXT NOT NULL DEFAULT 'member_submission' CHECK (source IN ('member_submission', 'bank_import', 'admin_manual')),
  external_ref TEXT UNIQUE,
  receipt_drive_file_id TEXT,
  receipt_drive_url TEXT,
  receipt_file_name TEXT,
  receipt_mime_type TEXT,
  notes TEXT,
  reverted_reason TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX payments_member_id_paid_at_idx
  ON public.payments (member_id, paid_at);
CREATE INDEX payments_status_idx
  ON public.payments (status);

CREATE TABLE public.member_exemptions (
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  exempt_month DATE NOT NULL CHECK (EXTRACT(DAY FROM exempt_month) = 1),
  reason TEXT,
  PRIMARY KEY (member_id, exempt_month)
);

-- Seed data ------------------------------------------------------------------

INSERT INTO public.plan_pricing (
  effective_from,
  total_plan_cents,
  slots_count,
  monthly_share_cents,
  notes
)
VALUES (
  '2025-01-01',
  4086,
  6,
  681,
  'Initial Spotify Family share (R$ 6.81)'
)
ON CONFLICT (effective_from) DO NOTHING;

INSERT INTO public.app_settings (key, value)
VALUES
  ('group_name', 'Ratify — Spotify Família'),
  ('pix_key', ''),
  ('pix_holder', ''),
  ('due_day', '10')
ON CONFLICT (key) DO NOTHING;

-- Updated-at trigger ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER payments_set_updated_at
BEFORE UPDATE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER app_settings_set_updated_at
BEFORE UPDATE ON public.app_settings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Private helpers ------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.members
      WHERE user_id = (SELECT auth.uid())
        AND role = 'admin'
        AND is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION private.current_member_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id
  FROM public.members
  WHERE user_id = (SELECT auth.uid())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.link_member_on_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.members
  SET user_id = NEW.id
  WHERE lower(email) = lower(NEW.email)
    AND user_id IS NULL;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.current_member_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.link_member_on_signup() FROM PUBLIC;

GRANT USAGE ON SCHEMA private TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.current_member_id() TO authenticated, service_role;

DROP TRIGGER IF EXISTS link_member_on_signup ON auth.users;
CREATE TRIGGER link_member_on_signup
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION private.link_member_on_signup();

-- Row-level security ---------------------------------------------------------

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_exemptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated members can view active members"
ON public.members
FOR SELECT
TO authenticated
USING (
  is_active = true
  AND private.current_member_id() IS NOT NULL
);

CREATE POLICY "Admins can view all members"
ON public.members
FOR SELECT
TO authenticated
USING (private.is_admin());

CREATE POLICY "Admins can insert members"
ON public.members
FOR INSERT
TO authenticated
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update members"
ON public.members
FOR UPDATE
TO authenticated
USING (private.is_admin())
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can delete members"
ON public.members
FOR DELETE
TO authenticated
USING (private.is_admin());

CREATE POLICY "Owners and admins can view payments"
ON public.payments
FOR SELECT
TO authenticated
USING (
  member_id = private.current_member_id()
  OR private.is_admin()
);

CREATE POLICY "Admins can insert payments"
ON public.payments
FOR INSERT
TO authenticated
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update payments"
ON public.payments
FOR UPDATE
TO authenticated
USING (private.is_admin())
WITH CHECK (private.is_admin());

CREATE POLICY "Authenticated members can view plan pricing"
ON public.plan_pricing
FOR SELECT
TO authenticated
USING (
  private.current_member_id() IS NOT NULL
  OR private.is_admin()
);

CREATE POLICY "Admins can insert plan pricing"
ON public.plan_pricing
FOR INSERT
TO authenticated
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update plan pricing"
ON public.plan_pricing
FOR UPDATE
TO authenticated
USING (private.is_admin())
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can delete plan pricing"
ON public.plan_pricing
FOR DELETE
TO authenticated
USING (private.is_admin());

CREATE POLICY "Authenticated members can view app settings"
ON public.app_settings
FOR SELECT
TO authenticated
USING (
  private.current_member_id() IS NOT NULL
  OR private.is_admin()
);

CREATE POLICY "Admins can insert app settings"
ON public.app_settings
FOR INSERT
TO authenticated
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update app settings"
ON public.app_settings
FOR UPDATE
TO authenticated
USING (private.is_admin())
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can delete app settings"
ON public.app_settings
FOR DELETE
TO authenticated
USING (private.is_admin());

CREATE POLICY "Authenticated members can view member exemptions"
ON public.member_exemptions
FOR SELECT
TO authenticated
USING (
  private.current_member_id() IS NOT NULL
  OR private.is_admin()
);

CREATE POLICY "Admins can insert member exemptions"
ON public.member_exemptions
FOR INSERT
TO authenticated
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update member exemptions"
ON public.member_exemptions
FOR UPDATE
TO authenticated
USING (private.is_admin())
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can delete member exemptions"
ON public.member_exemptions
FOR DELETE
TO authenticated
USING (private.is_admin());

-- Member balances view -------------------------------------------------------

CREATE OR REPLACE VIEW public.member_balances
WITH (security_invoker = true)
AS
WITH params AS (
  SELECT date_trunc('month', current_date)::date AS current_month
),
current_pricing AS (
  SELECT pp.monthly_share_cents
  FROM public.plan_pricing AS pp
  WHERE pp.effective_from <= current_date
  ORDER BY pp.effective_from DESC
  LIMIT 1
),
payment_totals AS (
  SELECT
    p.member_id,
    COALESCE(SUM(p.amount_cents) FILTER (WHERE p.status = 'confirmed'), 0) AS total_paid_cents,
    COALESCE(SUM(p.months_credited) FILTER (WHERE p.status = 'confirmed'), 0::numeric) AS total_months_credited,
    MAX(p.paid_at) FILTER (WHERE p.status = 'confirmed') AS last_payment_at
  FROM public.payments AS p
  GROUP BY p.member_id
),
member_base AS (
  SELECT
    m.id AS member_id,
    m.display_name,
    m.email,
    m.role,
    m.joined_month,
    m.is_active,
    COALESCE(pt.total_paid_cents, 0)::bigint AS total_paid_cents,
    COALESCE(pt.total_months_credited, 0::numeric) AS total_months_credited,
    pt.last_payment_at,
    GREATEST(
      0,
      (
        (EXTRACT(YEAR FROM params.current_month)::integer
          - EXTRACT(YEAR FROM m.joined_month)::integer) * 12
        + (EXTRACT(MONTH FROM params.current_month)::integer
          - EXTRACT(MONTH FROM m.joined_month)::integer)
        + 1
      )
      - (
        SELECT COUNT(*)::integer
        FROM public.member_exemptions AS e
        WHERE e.member_id = m.id
          AND e.exempt_month >= m.joined_month
          AND e.exempt_month <= params.current_month
      )
    )::integer AS months_due
  FROM public.members AS m
  CROSS JOIN params
  LEFT JOIN payment_totals AS pt ON pt.member_id = m.id
),
with_balance AS (
  SELECT
    mb.*,
    COALESCE(cp.monthly_share_cents, 0) AS current_unit_price_cents,
    ROUND(mb.total_months_credited - mb.months_due, 4) AS credit_balance_months
  FROM member_base AS mb
  LEFT JOIN current_pricing AS cp ON true
),
with_full_months AS (
  SELECT
    wb.*,
    CASE
      WHEN wb.credit_balance_months >= -0.0001
        THEN FLOOR(GREATEST(0, wb.credit_balance_months) + 0.0001)::integer
      ELSE TRUNC(wb.credit_balance_months)::integer
    END AS calculated_full_months_balance
  FROM with_balance AS wb
),
with_residual AS (
  SELECT
    wfm.*,
    CASE
      WHEN wfm.credit_balance_months >= -0.0001
        THEN ROUND(
          GREATEST(
            0,
            GREATEST(0, wfm.credit_balance_months) - wfm.calculated_full_months_balance
          ) * wfm.current_unit_price_cents
        )::integer
      ELSE ROUND(
        (wfm.credit_balance_months - wfm.calculated_full_months_balance)
        * wfm.current_unit_price_cents
      )::integer
    END AS calculated_residual_cents
  FROM with_full_months AS wfm
)
SELECT
  member_id,
  display_name,
  email,
  role,
  joined_month,
  is_active,
  total_paid_cents,
  total_months_credited,
  months_due,
  credit_balance_months,
  CASE
    WHEN current_unit_price_cents > 0
      AND credit_balance_months >= -0.0001
      AND calculated_residual_cents >= current_unit_price_cents
      THEN calculated_full_months_balance + 1
    ELSE calculated_full_months_balance
  END AS full_months_balance,
  CASE
    WHEN current_unit_price_cents > 0
      AND credit_balance_months >= -0.0001
      AND calculated_residual_cents >= current_unit_price_cents
      THEN 0
    ELSE calculated_residual_cents
  END AS residual_cents,
  CASE
    WHEN FLOOR(total_months_credited + 0.0001) >= 1
      THEN (
        joined_month
        + (FLOOR(total_months_credited + 0.0001)::integer - 1) * INTERVAL '1 month'
      )::date
    ELSE NULL
  END AS paid_until_month,
  last_payment_at
FROM with_residual;

-- Privileges -----------------------------------------------------------------

GRANT SELECT ON
  public.members,
  public.plan_pricing,
  public.app_settings,
  public.payments,
  public.member_exemptions,
  public.member_balances
TO authenticated;

GRANT INSERT, UPDATE, DELETE ON
  public.members,
  public.plan_pricing,
  public.app_settings,
  public.member_exemptions
TO authenticated;

GRANT INSERT, UPDATE ON public.payments TO authenticated;

GRANT ALL ON
  public.members,
  public.plan_pricing,
  public.app_settings,
  public.payments,
  public.member_exemptions
TO service_role;

GRANT SELECT ON public.member_balances TO service_role;
