-- Immutable daily cash close, derived theoretical balance, and separate post-close corrections.
ALTER TABLE public.payment_cash_closings ADD COLUMN IF NOT EXISTS opening_balance numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.payment_cash_closings ADD COLUMN IF NOT EXISTS cash_received numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.payment_cash_closings ADD COLUMN IF NOT EXISTS cash_refunded numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.payment_cash_closings ADD COLUMN IF NOT EXISTS cash_adjustments numeric(12,2) NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS public.payment_cash_closing_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_date date NOT NULL,
  direction text NOT NULL CHECK (direction IN ('cash_in','cash_out')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_cash_closing_adjustments_date_idx
  ON public.payment_cash_closing_adjustments(business_date,created_at);

ALTER TABLE public.payment_cash_closing_adjustments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_cash_closing_adjustments FROM anon,authenticated;
GRANT ALL ON public.payment_cash_closing_adjustments TO service_role;

CREATE OR REPLACE FUNCTION public.get_payment_cash_summary(p_business_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_closed public.payment_cash_closings%ROWTYPE;
  v_previous public.payment_cash_closings%ROWTYPE;
  v_opening numeric(12,2):=0;
  v_payments numeric(12,2):=0;
  v_refunds numeric(12,2):=0;
  v_adjustments numeric(12,2):=0;
  v_corrections numeric(12,2):=0;
  v_theoretical numeric(12,2):=0;
BEGIN
  SELECT * INTO v_closed FROM public.payment_cash_closings WHERE business_date=p_business_date;
  IF FOUND THEN
    RETURN jsonb_build_object('business_date',p_business_date,'is_closed',true,
      'theoretical_amount',v_closed.theoretical_amount,'counted_amount',v_closed.counted_amount,
      'difference_amount',v_closed.difference_amount,'difference_reason',v_closed.difference_reason,
      'opening_balance',v_closed.opening_balance,'cash_received',v_closed.cash_received,
      'cash_refunded',v_closed.cash_refunded,'cash_adjustments',v_closed.cash_adjustments,
      'closed_at',v_closed.closed_at);
  END IF;

  SELECT * INTO v_previous FROM public.payment_cash_closings
   WHERE business_date<p_business_date ORDER BY business_date DESC LIMIT 1;
  IF FOUND THEN
    v_opening:=v_previous.counted_amount;
    SELECT coalesce(sum(amount),0) INTO v_payments
      FROM public.financial_payments
      WHERE method='cash' AND (paid_at AT TIME ZONE 'Europe/Bucharest')::date>v_previous.business_date
        AND (paid_at AT TIME ZONE 'Europe/Bucharest')::date<p_business_date;
    SELECT coalesce(sum(amount),0) INTO v_refunds
      FROM public.financial_refunds
      WHERE method='cash' AND status='completed'
        AND (refunded_at AT TIME ZONE 'Europe/Bucharest')::date>v_previous.business_date
        AND (refunded_at AT TIME ZONE 'Europe/Bucharest')::date<p_business_date;
    SELECT coalesce(sum(CASE WHEN a.direction='cash_in' THEN a.amount WHEN a.direction='cash_out' THEN -a.amount ELSE 0 END),0)
      INTO v_adjustments
      FROM public.financial_adjustments a
      LEFT JOIN public.payment_sources s ON s.id=a.source_id
      WHERE s.source_type='cashbox' AND (a.created_at AT TIME ZONE 'Europe/Bucharest')::date>v_previous.business_date
        AND (a.created_at AT TIME ZONE 'Europe/Bucharest')::date<p_business_date;
    SELECT coalesce(sum(CASE WHEN direction='cash_in' THEN amount ELSE -amount END),0)
      INTO v_corrections
      FROM public.payment_cash_closing_adjustments
      WHERE created_at>v_previous.closed_at AND business_date<=p_business_date;
    v_opening:=v_opening+v_payments-v_refunds+v_adjustments+v_corrections;
  ELSE
    SELECT coalesce(sum(amount),0) INTO v_payments
      FROM public.financial_payments WHERE method='cash' AND (paid_at AT TIME ZONE 'Europe/Bucharest')::date<p_business_date;
    SELECT coalesce(sum(amount),0) INTO v_refunds
      FROM public.financial_refunds WHERE method='cash' AND status='completed' AND (refunded_at AT TIME ZONE 'Europe/Bucharest')::date<p_business_date;
    SELECT coalesce(sum(CASE WHEN a.direction='cash_in' THEN a.amount WHEN a.direction='cash_out' THEN -a.amount ELSE 0 END),0)
      INTO v_adjustments
      FROM public.financial_adjustments a
      LEFT JOIN public.payment_sources s ON s.id=a.source_id
      WHERE s.source_type='cashbox' AND (a.created_at AT TIME ZONE 'Europe/Bucharest')::date<p_business_date;
    v_opening:=v_payments-v_refunds+v_adjustments;
  END IF;

  SELECT coalesce(sum(amount),0) INTO v_payments
    FROM public.financial_payments WHERE method='cash' AND (paid_at AT TIME ZONE 'Europe/Bucharest')::date=p_business_date;
  SELECT coalesce(sum(amount),0) INTO v_refunds
    FROM public.financial_refunds WHERE method='cash' AND status='completed' AND (refunded_at AT TIME ZONE 'Europe/Bucharest')::date=p_business_date;
  SELECT coalesce(sum(CASE WHEN a.direction='cash_in' THEN a.amount WHEN a.direction='cash_out' THEN -a.amount ELSE 0 END),0)
    INTO v_adjustments
    FROM public.financial_adjustments a
    LEFT JOIN public.payment_sources s ON s.id=a.source_id
    WHERE s.source_type='cashbox' AND (a.created_at AT TIME ZONE 'Europe/Bucharest')::date=p_business_date;

  v_theoretical:=v_opening+v_payments-v_refunds+v_adjustments;
  RETURN jsonb_build_object('business_date',p_business_date,'is_closed',false,
    'opening_balance',v_opening,'cash_received',v_payments,'cash_refunded',v_refunds,
    'cash_adjustments',v_adjustments,'theoretical_amount',v_theoretical);
END;
$$;

CREATE OR REPLACE FUNCTION public.close_payment_cash_day(
  p_business_date date,p_counted_amount numeric,p_difference_reason text,p_actor uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_summary jsonb;v_theoretical numeric(12,2);v_id uuid;v_difference numeric(12,2);
BEGIN
  IF p_counted_amount IS NULL OR p_counted_amount<0 THEN RAISE EXCEPTION 'Numerarul efectiv nu poate fi negativ.'; END IF;
  IF p_business_date>(now() AT TIME ZONE 'Europe/Bucharest')::date THEN RAISE EXCEPTION 'Nu poți închide o zi viitoare.'; END IF;
  IF EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date>p_business_date) THEN
    RAISE EXCEPTION 'Închide zilele în ordine cronologică. Există deja o zi ulterioară închisă.';
  END IF;
  v_summary:=public.get_payment_cash_summary(p_business_date);
  IF coalesce((v_summary->>'is_closed')::boolean,false) THEN RAISE EXCEPTION 'Registrul pentru această zi este deja închis.'; END IF;
  v_theoretical:=(v_summary->>'theoretical_amount')::numeric;
  v_difference:=p_counted_amount-v_theoretical;
  IF v_difference<>0 AND length(trim(coalesce(p_difference_reason,'')))=0 THEN
    RAISE EXCEPTION 'Justificarea diferenței de numerar este obligatorie.';
  END IF;
  INSERT INTO public.payment_cash_closings(business_date,theoretical_amount,counted_amount,difference_reason,closed_by,opening_balance,cash_received,cash_refunded,cash_adjustments)
  VALUES(p_business_date,v_theoretical,p_counted_amount,nullif(trim(coalesce(p_difference_reason,'')),''),p_actor,
    coalesce((v_summary->>'opening_balance')::numeric,0),coalesce((v_summary->>'cash_received')::numeric,0),
    coalesce((v_summary->>'cash_refunded')::numeric,0),coalesce((v_summary->>'cash_adjustments')::numeric,0))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id',v_id,'theoretical_amount',v_theoretical,'counted_amount',p_counted_amount,'difference_amount',v_difference);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_payment_cash_closing_adjustment(
  p_business_date date,p_direction text,p_amount numeric,p_reason text,p_actor uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF p_direction NOT IN ('cash_in','cash_out') OR p_amount IS NULL OR p_amount<=0 THEN
    RAISE EXCEPTION 'Tipul și valoarea corecției de numerar nu sunt valide.';
  END IF;
  IF length(trim(coalesce(p_reason,'')))=0 THEN RAISE EXCEPTION 'Motivul corecției este obligatoriu.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date=p_business_date) THEN
    RAISE EXCEPTION 'Corecțiile distincte sunt permise doar pentru zile deja închise.';
  END IF;
  INSERT INTO public.payment_cash_closing_adjustments(business_date,direction,amount,reason,created_by)
  VALUES(p_business_date,p_direction,p_amount,trim(p_reason),p_actor) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_closed_cash_payment_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_old_date date;v_new_date date;
BEGIN
  IF TG_OP<>'INSERT' AND OLD.method='cash' THEN
    v_old_date:=(OLD.paid_at AT TIME ZONE 'Europe/Bucharest')::date;
    IF EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date=v_old_date) THEN
      RAISE EXCEPTION 'Ziua de numerar este închisă. Corectarea se face printr-o operațiune distinctă.';
    END IF;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.method='cash' THEN
    v_new_date:=(NEW.paid_at AT TIME ZONE 'Europe/Bucharest')::date;
    IF EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date=v_new_date) THEN
      RAISE EXCEPTION 'Ziua de numerar este închisă. Corectarea se face printr-o operațiune distinctă.';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS financial_payments_closed_cash_guard ON public.financial_payments;
CREATE TRIGGER financial_payments_closed_cash_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.financial_payments
FOR EACH ROW EXECUTE FUNCTION public.guard_closed_cash_payment_mutation();

CREATE OR REPLACE FUNCTION public.guard_closed_cash_refund_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_old_date date;v_new_date date;
BEGIN
  IF TG_OP<>'INSERT' AND OLD.method='cash' THEN
    v_old_date:=(OLD.refunded_at AT TIME ZONE 'Europe/Bucharest')::date;
    IF EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date=v_old_date) THEN
      RAISE EXCEPTION 'Ziua de numerar este închisă. Corectarea se face printr-o operațiune distinctă.';
    END IF;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.method='cash' THEN
    v_new_date:=(NEW.refunded_at AT TIME ZONE 'Europe/Bucharest')::date;
    IF EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date=v_new_date) THEN
      RAISE EXCEPTION 'Ziua de numerar este închisă. Corectarea se face printr-o operațiune distinctă.';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS financial_refunds_closed_cash_guard ON public.financial_refunds;
CREATE TRIGGER financial_refunds_closed_cash_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.financial_refunds
FOR EACH ROW EXECUTE FUNCTION public.guard_closed_cash_refund_mutation();

CREATE OR REPLACE FUNCTION public.guard_closed_cash_adjustment_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_source uuid;v_created date;
BEGIN
  IF TG_OP<>'INSERT' THEN v_source:=OLD.source_id;v_created:=(OLD.created_at AT TIME ZONE 'Europe/Bucharest')::date;
    IF EXISTS(SELECT 1 FROM public.payment_sources WHERE id=v_source AND source_type='cashbox')
       AND EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date=v_created) THEN
      RAISE EXCEPTION 'Ziua de numerar este închisă. Folosește o corecție distinctă.';
    END IF;
  END IF;
  IF TG_OP<>'DELETE' THEN v_source:=NEW.source_id;v_created:=(NEW.created_at AT TIME ZONE 'Europe/Bucharest')::date;
    IF EXISTS(SELECT 1 FROM public.payment_sources WHERE id=v_source AND source_type='cashbox')
       AND EXISTS(SELECT 1 FROM public.payment_cash_closings WHERE business_date=v_created) THEN
      RAISE EXCEPTION 'Ziua de numerar este închisă. Folosește o corecție distinctă.';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS financial_adjustments_closed_cash_guard ON public.financial_adjustments;
CREATE TRIGGER financial_adjustments_closed_cash_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.financial_adjustments
FOR EACH ROW EXECUTE FUNCTION public.guard_closed_cash_adjustment_mutation();

REVOKE ALL ON FUNCTION public.get_payment_cash_summary(date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_payment_cash_day(date,numeric,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_payment_cash_closing_adjustment(date,text,numeric,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payment_cash_summary(date) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_payment_cash_day(date,numeric,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_payment_cash_closing_adjustment(date,text,numeric,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.prevent_cash_close_history_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Înregistrările de închidere și corecțiile distincte sunt imuabile.';
END;
$$;
DROP TRIGGER IF EXISTS payment_cash_closings_immutable ON public.payment_cash_closings;
CREATE TRIGGER payment_cash_closings_immutable
BEFORE UPDATE OR DELETE ON public.payment_cash_closings
FOR EACH ROW EXECUTE FUNCTION public.prevent_cash_close_history_mutation();
DROP TRIGGER IF EXISTS payment_cash_closing_adjustments_immutable ON public.payment_cash_closing_adjustments;
CREATE TRIGGER payment_cash_closing_adjustments_immutable
BEFORE UPDATE OR DELETE ON public.payment_cash_closing_adjustments
FOR EACH ROW EXECUTE FUNCTION public.prevent_cash_close_history_mutation();
