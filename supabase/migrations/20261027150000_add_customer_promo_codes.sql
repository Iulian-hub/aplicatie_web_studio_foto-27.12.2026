-- Customer promotional codes. Codes are validated and redeemed server-side.
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code = upper(trim(code)) AND code ~ '^[A-Z0-9][A-Z0-9_-]{2,39}$'),
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  discount_value numeric(10,2) NOT NULL CHECK (
    (discount_type = 'percent' AND discount_value > 0 AND discount_value <= 100)
    OR (discount_type = 'fixed' AND discount_value > 0 AND discount_value <= 100000)
  ),
  currency text NOT NULL DEFAULT 'RON' CHECK (currency IN ('RON','EUR','USD')),
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  usage_count integer NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  starts_at timestamptz,
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_at IS NULL OR expires_at IS NULL OR starts_at < expires_at)
);

CREATE INDEX IF NOT EXISTS promo_codes_active_dates_idx
  ON public.promo_codes (active, starts_at, expires_at);

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_codes FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promo_codes TO authenticated;
GRANT ALL ON public.promo_codes TO service_role;
CREATE POLICY "admins manage promo codes" ON public.promo_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.booking_requests
  ADD COLUMN IF NOT EXISTS promo_code_id uuid REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promo_code text,
  ADD COLUMN IF NOT EXISTS promo_discount_type text CHECK (promo_discount_type IN ('percent', 'fixed')),
  ADD COLUMN IF NOT EXISTS promo_discount_value numeric(10,2),
  ADD COLUMN IF NOT EXISTS promo_discount_currency text CHECK (promo_discount_currency IN ('RON','EUR','USD'));

CREATE INDEX IF NOT EXISTS booking_requests_promo_code_id_idx
  ON public.booking_requests (promo_code_id);

-- The service role calls this function from the server. Row locking makes
-- max-use checks and usage increments atomic under concurrent submissions.
CREATE OR REPLACE FUNCTION public.create_booking_request_with_promo(
  p_name text,
  p_email text,
  p_phone text,
  p_service_type text,
  p_preferred_date date,
  p_preferred_time text,
  p_message text,
  p_promo_code text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_promo public.promo_codes%ROWTYPE;
  v_code text;
  v_booking_id uuid;
BEGIN
  IF char_length(trim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 120
    OR char_length(trim(coalesce(p_email, ''))) NOT BETWEEN 5 AND 254
    OR char_length(trim(coalesce(p_service_type, ''))) NOT BETWEEN 2 AND 120
    OR char_length(coalesce(p_message, '')) > 2000 THEN
    RAISE EXCEPTION 'Datele solicitării nu sunt valide.' USING ERRCODE = '22023';
  END IF;

  v_code := nullif(upper(trim(coalesce(p_promo_code, ''))), '');

  IF v_code IS NOT NULL THEN
    SELECT * INTO v_promo
    FROM public.promo_codes
    WHERE code = v_code
    FOR UPDATE;

    IF NOT FOUND OR NOT v_promo.active
      OR (v_promo.starts_at IS NOT NULL AND v_promo.starts_at > now())
      OR (v_promo.expires_at IS NOT NULL AND v_promo.expires_at <= now())
      OR (v_promo.max_uses IS NOT NULL AND v_promo.usage_count >= v_promo.max_uses) THEN
      RAISE EXCEPTION 'Codul promoțional este invalid, expirat sau nu mai poate fi folosit.' USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.booking_requests (
    name, email, phone, service_type, preferred_date, preferred_time, message,
    promo_code_id, promo_code, promo_discount_type, promo_discount_value, promo_discount_currency
  ) VALUES (
    trim(p_name), lower(trim(p_email)), nullif(trim(coalesce(p_phone, '')), ''),
    trim(p_service_type), p_preferred_date, nullif(trim(coalesce(p_preferred_time, '')), ''),
    coalesce(p_message, ''),
    CASE WHEN v_code IS NULL THEN NULL ELSE v_promo.id END,
    v_code,
    CASE WHEN v_code IS NULL THEN NULL ELSE v_promo.discount_type END,
    CASE WHEN v_code IS NULL THEN NULL ELSE v_promo.discount_value END,
    CASE WHEN v_code IS NULL OR v_promo.discount_type <> 'fixed' THEN NULL ELSE v_promo.currency END
  )
  RETURNING id INTO v_booking_id;

  IF v_code IS NOT NULL THEN
    UPDATE public.promo_codes
      SET usage_count = usage_count + 1, updated_at = now()
      WHERE id = v_promo.id;
  END IF;

  RETURN v_booking_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_request_with_promo(text,text,text,text,date,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking_request_with_promo(text,text,text,text,date,text,text,text) TO service_role;
