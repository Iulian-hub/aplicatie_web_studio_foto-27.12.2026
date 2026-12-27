-- Partner commissions and public inquiry intake.
-- Public visitors do not receive direct table access; validated server functions use service_role.
CREATE TABLE IF NOT EXISTS public.partner_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.partner_profiles(user_id) ON DELETE CASCADE,
  referral_id uuid REFERENCES public.partner_referrals(id) ON DELETE SET NULL,
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 240),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'RON' CHECK (currency = 'RON'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','cancelled')),
  earned_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partner_commissions_partner_date_idx ON public.partner_commissions(partner_id, earned_at DESC);
ALTER TABLE public.partner_commissions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.partner_commissions TO authenticated;
GRANT ALL ON public.partner_commissions TO service_role;
CREATE POLICY partner_commissions_select_own ON public.partner_commissions
 FOR SELECT TO authenticated USING (
  partner_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner')
  AND EXISTS (SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active')
 );
CREATE POLICY partner_commissions_admin_all ON public.partner_commissions
 FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin'))
 WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE IF NOT EXISTS public.partner_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 160),
 email text NOT NULL CHECK (length(trim(email)) BETWEEN 5 AND 254),
 phone text NOT NULL DEFAULT '' CHECK (length(phone)<=40),
 experience text NOT NULL DEFAULT '' CHECK (length(experience)<=2000),
 motivation text NOT NULL DEFAULT '' CHECK (length(motivation)<=2000),
 status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','accepted','declined')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.partner_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_applications FROM anon, authenticated;
GRANT ALL ON public.partner_applications TO service_role;

CREATE TABLE IF NOT EXISTS public.album_product_inquiries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 160),
 email text NOT NULL CHECK (length(trim(email)) BETWEEN 5 AND 254),
 phone text NOT NULL DEFAULT '' CHECK (length(phone)<=40),
 album_type text NOT NULL CHECK (length(trim(album_type)) BETWEEN 1 AND 120),
 quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100),
 customization text NOT NULL DEFAULT '' CHECK (length(customization)<=2000),
 notes text NOT NULL DEFAULT '' CHECK (length(notes)<=2000),
 status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','quoted','accepted','closed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.album_product_inquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.album_product_inquiries FROM anon, authenticated;
GRANT ALL ON public.album_product_inquiries TO service_role;
