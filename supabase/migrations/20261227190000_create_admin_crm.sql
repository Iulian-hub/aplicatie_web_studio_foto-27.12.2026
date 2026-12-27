-- Administrator-only CRM. All access is mediated by server functions that verify public.has_role(..., 'admin').
CREATE TABLE public.crm_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 160),
  email text,
  phone text,
  age smallint CHECK (age IS NULL OR age BETWEEN 1 AND 120),
  payment_certificate_series text,
  payment_certificate_number text,
  relationship_status text NOT NULL DEFAULT 'new'
    CHECK (relationship_status IN ('new','in_discussion','active_client','recurring_client','archived')),
  gallery_client_id uuid UNIQUE REFERENCES public.clients(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_contacts_name_idx ON public.crm_contacts (lower(full_name));
CREATE INDEX crm_contacts_email_idx ON public.crm_contacts (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX crm_contacts_phone_idx ON public.crm_contacts (phone) WHERE phone IS NOT NULL;
CREATE INDEX crm_contacts_status_idx ON public.crm_contacts (relationship_status, updated_at DESC);

CREATE TABLE public.crm_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  service_type text NOT NULL CHECK (length(trim(service_type)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new','in_discussion','waiting','completed','not_converted','cancelled')),
  estimated_amount numeric(12,2) CHECK (estimated_amount IS NULL OR estimated_amount >= 0),
  final_amount numeric(12,2) CHECK (final_amount IS NULL OR final_amount >= 0),
  outcome_reason text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_requests_contact_idx ON public.crm_requests (contact_id, requested_at DESC);
CREATE INDEX crm_requests_status_idx ON public.crm_requests (status, requested_at DESC);

CREATE TABLE public.crm_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  request_id uuid REFERENCES public.crm_requests(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('communication','feedback','payment','appointment','cancellation','service','other')),
  sentiment text NOT NULL DEFAULT 'neutral' CHECK (sentiment IN ('positive','neutral','negative')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_history_contact_idx ON public.crm_history (contact_id, occurred_at DESC);

CREATE TABLE public.crm_private_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 5000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_private_notes_contact_idx ON public.crm_private_notes (contact_id, created_at DESC);

-- No direct client/partner/anon access. Only service-role server functions may read/write CRM data.
ALTER TABLE public.crm_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_private_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_contacts, public.crm_requests, public.crm_history, public.crm_private_notes FROM anon, authenticated;
GRANT ALL ON public.crm_contacts, public.crm_requests, public.crm_history, public.crm_private_notes TO service_role;

CREATE OR REPLACE FUNCTION public.crm_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER crm_contacts_touch_updated_at BEFORE UPDATE ON public.crm_contacts
FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();
CREATE TRIGGER crm_requests_touch_updated_at BEFORE UPDATE ON public.crm_requests
FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();
