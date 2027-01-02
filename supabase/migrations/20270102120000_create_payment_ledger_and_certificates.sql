-- TehnoBootStudio payment ledger, payment certificates and cash control.
-- All amounts are RON. Apply after the existing CRM migration.
ALTER TABLE public.crm_requests
  ADD COLUMN IF NOT EXISTS service_date date,
  ADD COLUMN IF NOT EXISTS event_type text,
  ADD COLUMN IF NOT EXISTS service_location text,
  ADD COLUMN IF NOT EXISTS service_notes text;

CREATE TABLE IF NOT EXISTS public.payment_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 120),
  method text NOT NULL CHECK (method IN ('cash','bank_transfer','card','revolut','other')),
  source_type text NOT NULL CHECK (source_type IN ('cashbox','bank_account','pos','wallet','other')),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.payment_service_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '',
  default_amount numeric(12,2) CHECK (default_amount IS NULL OR default_amount >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financial_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.crm_contacts(id) ON DELETE RESTRICT,
  request_id uuid REFERENCES public.crm_requests(id) ON DELETE RESTRICT,
  source_id uuid REFERENCES public.payment_sources(id) ON DELETE RESTRICT,
  method text NOT NULL CHECK (method IN ('cash','bank_transfer','card','revolut','other')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL DEFAULT now(),
  reference text,
  notes text NOT NULL DEFAULT '',
  reconciliation_status text NOT NULL DEFAULT 'unverified' CHECK (reconciliation_status IN ('unverified','matched','unmatched')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS financial_payments_contact_idx ON public.financial_payments(contact_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS financial_payments_request_idx ON public.financial_payments(request_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS financial_payments_source_idx ON public.financial_payments(source_id, paid_at DESC);

CREATE TABLE IF NOT EXISTS public.financial_payment_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES public.financial_payments(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('created','updated')),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT '',
  old_values jsonb,
  new_values jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financial_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.financial_payments(id) ON DELETE RESTRICT,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('cash','bank_transfer','card','revolut','other')),
  refunded_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','cancelled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  cancellation_reason text
);
CREATE INDEX IF NOT EXISTS financial_refunds_payment_idx ON public.financial_refunds(payment_id, refunded_at DESC);

CREATE TABLE IF NOT EXISTS public.financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid REFERENCES public.crm_contacts(id) ON DELETE RESTRICT,
  request_id uuid REFERENCES public.crm_requests(id) ON DELETE RESTRICT,
  source_id uuid REFERENCES public.payment_sources(id) ON DELETE RESTRICT,
  amount numeric(12,2) NOT NULL CHECK (amount <> 0),
  direction text NOT NULL CHECK (direction IN ('cash_in','cash_out','receivable_increase','receivable_decrease')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  reference_adjustment_id uuid REFERENCES public.financial_adjustments(id) ON DELETE RESTRICT,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  certificate_prefix text NOT NULL DEFAULT 'TH',
  verification_code text NOT NULL UNIQUE,
  contact_id uuid NOT NULL REFERENCES public.crm_contacts(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','cancelled')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  issuer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  customer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  service_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_received numeric(12,2) NOT NULL CHECK (total_received > 0),
  payment_methods_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  include_issuer_signature boolean NOT NULL DEFAULT false,
  include_issuer_stamp boolean NOT NULL DEFAULT false,
  include_client_signature_line boolean NOT NULL DEFAULT false,
  original_pdf_path text,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cancellation_reason text,
  reissued_as_id uuid REFERENCES public.payment_certificates(id) ON DELETE RESTRICT,
  replaces_id uuid REFERENCES public.payment_certificates(id) ON DELETE RESTRICT,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_certificates_contact_idx ON public.payment_certificates(contact_id, issued_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_certificate_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid NOT NULL REFERENCES public.payment_certificates(id) ON DELETE RESTRICT,
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 240),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.payment_certificate_payments (
  certificate_id uuid NOT NULL REFERENCES public.payment_certificates(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.financial_payments(id) ON DELETE RESTRICT,
  amount_applied numeric(12,2) NOT NULL CHECK (amount_applied > 0),
  is_active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (certificate_id,payment_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_certificate_one_active_per_payment
  ON public.payment_certificate_payments(payment_id) WHERE is_active;

CREATE TABLE IF NOT EXISTS public.payment_certificate_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  certificate_id uuid NOT NULL REFERENCES public.payment_certificates(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('issued','cancelled','pdf_copy_generated')),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_cash_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_date date NOT NULL UNIQUE,
  theoretical_amount numeric(12,2) NOT NULL,
  counted_amount numeric(12,2) NOT NULL CHECK (counted_amount >= 0),
  difference_amount numeric(12,2) GENERATED ALWAYS AS (counted_amount - theoretical_amount) STORED,
  difference_reason text,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((counted_amount = theoretical_amount) OR length(trim(coalesce(difference_reason,''))) > 0)
);

CREATE TABLE IF NOT EXISTS public.payment_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.financial_payments(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('matched','unmatched')),
  source_reference text,
  notes text NOT NULL DEFAULT '',
  reconciled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reconciled_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_issuer_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  issuer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  signature_storage_path text,
  stamp_storage_path text,
  logo_storage_path text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.payment_reject_mutation_when_certified()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.payment_certificate_payments cp
    JOIN public.payment_certificates c ON c.id = cp.certificate_id
    WHERE cp.payment_id = OLD.id AND c.status = 'issued'
  ) THEN
    RAISE EXCEPTION 'Plata este inclusă într-o adeverință activă. Anulează adeverința înainte de modificare.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS financial_payments_certified_guard ON public.financial_payments;
CREATE TRIGGER financial_payments_certified_guard BEFORE UPDATE ON public.financial_payments
FOR EACH ROW EXECUTE FUNCTION public.payment_reject_mutation_when_certified();

CREATE OR REPLACE FUNCTION public.payment_audit_mutations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.financial_payment_audit(payment_id,action,actor_id,new_values)
    VALUES (NEW.id,'created',auth.uid(),to_jsonb(NEW));
    RETURN NEW;
  END IF;
  INSERT INTO public.financial_payment_audit(payment_id,action,actor_id,old_values,new_values)
  VALUES (NEW.id,'updated',auth.uid(),to_jsonb(OLD),to_jsonb(NEW));
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS financial_payments_audit_trigger ON public.financial_payments;
CREATE TRIGGER financial_payments_audit_trigger AFTER INSERT OR UPDATE ON public.financial_payments
FOR EACH ROW EXECUTE FUNCTION public.payment_audit_mutations();

CREATE OR REPLACE FUNCTION public.payment_certificate_display_number(p_id uuid)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT certificate_prefix || '-' || lpad(certificate_number::text,GREATEST(4,length(certificate_number::text)),'0')
  FROM public.payment_certificates WHERE id = p_id;
$$;

-- Public verification exposes only the certificate number, issue date and current status.
CREATE OR REPLACE FUNCTION public.verify_payment_certificate(p_code text)
RETURNS TABLE(certificate_number text, issued_at timestamptz, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.certificate_prefix || '-' || lpad(c.certificate_number::text,GREATEST(4,length(c.certificate_number::text)),'0'),
         c.issued_at, c.status
  FROM public.payment_certificates c
  WHERE c.verification_code = p_code
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.verify_payment_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_payment_certificate(text) TO anon, authenticated;

-- Every table is inaccessible directly to visitors/partners. Admin server functions use service_role
-- only after checking has_role(user_id, 'admin').
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payment_sources','payment_service_catalog','financial_payments','financial_payment_audit',
    'financial_refunds','financial_adjustments','payment_certificates','payment_certificate_items',
    'payment_certificate_payments','payment_certificate_audit','payment_cash_closings',
    'payment_reconciliations','payment_issuer_settings'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated',t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.payment_certificate_display_number(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.payment_certificate_display_number(uuid) TO service_role;
