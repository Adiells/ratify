-- Monthly Spotify Family invoice receipts uploaded by the admin and shared
-- transparently with all active group members.

CREATE TABLE public.plan_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_month DATE NOT NULL UNIQUE CHECK (EXTRACT(DAY FROM billing_month) = 1),
  paid_at DATE NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  receipt_drive_file_id TEXT NOT NULL,
  receipt_drive_url TEXT,
  receipt_file_name TEXT NOT NULL,
  receipt_mime_type TEXT NOT NULL,
  notes TEXT,
  notified_emails TEXT[] NOT NULL DEFAULT '{}'::text[],
  notified_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX plan_invoices_billing_month_idx
  ON public.plan_invoices (billing_month DESC);

ALTER TABLE public.plan_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated members can view plan invoices"
ON public.plan_invoices
FOR SELECT
TO authenticated
USING (
  private.current_member_id() IS NOT NULL
  OR private.is_admin()
);

CREATE POLICY "Admins can insert plan invoices"
ON public.plan_invoices
FOR INSERT
TO authenticated
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can update plan invoices"
ON public.plan_invoices
FOR UPDATE
TO authenticated
USING (private.is_admin())
WITH CHECK (private.is_admin());

CREATE POLICY "Admins can delete plan invoices"
ON public.plan_invoices
FOR DELETE
TO authenticated
USING (private.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_invoices TO authenticated;
GRANT ALL ON public.plan_invoices TO service_role;
