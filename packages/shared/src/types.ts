export type MemberRole = 'admin' | 'member';
export type PaymentStatus = 'confirmed' | 'reverted';
export type PaymentSource = 'member_submission' | 'bank_import' | 'admin_manual';
export type BalanceStatus = 'ahead' | 'up_to_date' | 'overdue';

export const INITIAL_MONTHLY_SHARE_CENTS = 681;

export const ALLOWED_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type AllowedReceiptMimeType = (typeof ALLOWED_RECEIPT_MIME_TYPES)[number];

export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface Member {
  id: string;
  user_id: string | null;
  display_name: string;
  email: string;
  role: MemberRole;
  joined_month: string; // YYYY-MM-01
  is_active: boolean;
  pix_aliases: string[];
  created_at: string;
}

export interface PlanPricing {
  id: string;
  effective_from: string; // YYYY-MM-DD
  total_plan_cents: number;
  slots_count: number;
  monthly_share_cents: number;
  notes: string | null;
  created_at: string;
}

export interface AppSetting {
  key: string;
  value: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  member_id: string;
  paid_at: string; // YYYY-MM-DD
  amount_cents: number;
  unit_price_cents: number;
  months_credited: number;
  status: PaymentStatus;
  source: PaymentSource;
  external_ref: string | null;
  receipt_drive_file_id: string | null;
  receipt_drive_url: string | null;
  receipt_file_name: string | null;
  receipt_mime_type: string | null;
  notes: string | null;
  reverted_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemberExemption {
  member_id: string;
  exempt_month: string; // YYYY-MM-01
  reason: string | null;
}

export interface MemberBalance {
  member_id: string;
  display_name: string;
  email: string;
  role: MemberRole;
  joined_month: string;
  is_active: boolean;
  total_paid_cents: number;
  total_months_credited: number;
  months_due: number;
  credit_balance_months: number;
  full_months_balance: number;
  residual_cents: number;
  paid_until_month: string | null;
  last_payment_at: string | null;
}

export interface BalanceSummary {
  creditBalanceMonths: number;
  fullMonthsBalance: number;
  residualCents: number;
  paidUntilMonth: string | null;
  status: BalanceStatus;
}

export interface CreatePaymentResponse {
  payment: Payment;
  balance: MemberBalance | null;
}

export interface UpdatePaymentRequest {
  amount_cents?: number;
  paid_at?: string;
  notes?: string | null;
  status?: PaymentStatus;
  reverted_reason?: string | null;
}

export interface ImportStatementItem {
  member_id: string;
  paid_at: string; // YYYY-MM-DD
  amount_cents: number;
  external_ref: string;
  notes?: string | null;
}

export interface ImportStatementRequest {
  items: ImportStatementItem[];
  dry_run?: boolean;
}

export interface ImportStatementResponse {
  inserted: number;
  skipped: number;
  dry_run: boolean;
  results: Array<{
    external_ref: string;
    member_id: string;
    status: 'inserted' | 'skipped_duplicate' | 'would_insert';
    months_credited?: number;
  }>;
}

export interface PlanInvoice {
  id: string;
  billing_month: string; // YYYY-MM-01
  paid_at: string; // YYYY-MM-DD
  amount_cents: number;
  receipt_drive_file_id: string;
  receipt_drive_url: string | null;
  receipt_file_name: string;
  receipt_mime_type: string;
  notes: string | null;
  notified_emails: string[];
  notified_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface InvoiceEmailDelivery {
  sent: string[];
  skipped: string[];
  error?: string;
}

export interface CreateInvoiceResponse {
  invoice: PlanInvoice;
  email_delivery: InvoiceEmailDelivery;
}
