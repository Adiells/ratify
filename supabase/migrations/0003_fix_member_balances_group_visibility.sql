-- Expose aggregate-only payment totals to active group members via a private
-- SECURITY DEFINER helper while keeping public.payments rows and receipts
-- strictly private under RLS and public.member_balances security_invoker = true.

CREATE OR REPLACE FUNCTION private.member_payment_totals()
RETURNS TABLE (
  member_id UUID,
  total_paid_cents BIGINT,
  total_months_credited NUMERIC,
  last_payment_at DATE
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p.member_id,
    COALESCE(SUM(p.amount_cents) FILTER (WHERE p.status = 'confirmed'), 0)::bigint AS total_paid_cents,
    COALESCE(SUM(p.months_credited) FILTER (WHERE p.status = 'confirmed'), 0::numeric) AS total_months_credited,
    MAX(p.paid_at) FILTER (WHERE p.status = 'confirmed') AS last_payment_at
  FROM public.payments AS p
  WHERE private.current_member_id() IS NOT NULL
     OR private.is_admin()
     OR current_setting('role', true) = 'service_role'
  GROUP BY p.member_id;
$$;

REVOKE ALL ON FUNCTION private.member_payment_totals() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.member_payment_totals() TO authenticated, service_role;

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
  SELECT * FROM private.member_payment_totals()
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
