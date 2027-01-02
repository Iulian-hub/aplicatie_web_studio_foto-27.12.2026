-- Atomic financial operations and immutable audit for order value changes.
CREATE TABLE IF NOT EXISTS public.crm_request_financial_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES public.crm_requests(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  old_amount numeric(12,2),
  new_amount numeric(12,2),
  reason text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.audit_crm_request_amount_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.final_amount IS DISTINCT FROM NEW.final_amount THEN
    INSERT INTO public.crm_request_financial_audit(request_id,actor_id,old_amount,new_amount,reason)
    VALUES (NEW.id,auth.uid(),OLD.final_amount,NEW.final_amount,
      COALESCE(NULLIF(current_setting('app.payment_change_reason',true),''),'Modificare valoare comandă'));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_request_financial_audit_trigger ON public.crm_requests;
CREATE TRIGGER crm_request_financial_audit_trigger
AFTER UPDATE OF final_amount ON public.crm_requests
FOR EACH ROW EXECUTE FUNCTION public.audit_crm_request_amount_change();

CREATE TABLE IF NOT EXISTS public.financial_refund_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  refund_id uuid NOT NULL REFERENCES public.financial_refunds(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('created','cancelled')),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.record_financial_refund(
  p_payment_id uuid, p_amount numeric, p_method text, p_reason text, p_actor uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_payment public.financial_payments%ROWTYPE; v_refunded numeric(12,2); v_id uuid;
BEGIN
  SELECT * INTO v_payment FROM public.financial_payments WHERE id=p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plata inițială nu există.'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Suma restituirii trebuie să fie pozitivă.'; END IF;
  IF p_method NOT IN ('cash','bank_transfer','card','revolut','other') THEN RAISE EXCEPTION 'Metodă de restituire invalidă.'; END IF;
  IF length(trim(coalesce(p_reason,'')))=0 THEN RAISE EXCEPTION 'Motivul restituirii este obligatoriu.'; END IF;
  SELECT COALESCE(sum(amount),0) INTO v_refunded FROM public.financial_refunds
   WHERE payment_id=p_payment_id AND status='completed';
  IF v_refunded + p_amount > v_payment.amount THEN RAISE EXCEPTION 'Restituirea depășește suma disponibilă.'; END IF;
  INSERT INTO public.financial_refunds(payment_id,amount,method,reason,created_by)
  VALUES(p_payment_id,p_amount,p_method,trim(p_reason),p_actor) RETURNING id INTO v_id;
  INSERT INTO public.financial_refund_audit(refund_id,action,actor_id,reason)
  VALUES(v_id,'created',p_actor,trim(p_reason));
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_financial_refund(
  p_refund_id uuid, p_reason text, p_actor uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_refund public.financial_refunds%ROWTYPE;
BEGIN
  SELECT * INTO v_refund FROM public.financial_refunds WHERE id=p_refund_id FOR UPDATE;
  IF NOT FOUND OR v_refund.status <> 'completed' THEN RAISE EXCEPTION 'Restituirea nu poate fi anulată.'; END IF;
  IF length(trim(coalesce(p_reason,'')))=0 THEN RAISE EXCEPTION 'Motivul anulării este obligatoriu.'; END IF;
  UPDATE public.financial_refunds SET status='cancelled',cancelled_by=p_actor,cancelled_at=now(),cancellation_reason=trim(p_reason)
   WHERE id=p_refund_id;
  INSERT INTO public.financial_refund_audit(refund_id,action,actor_id,reason)
  VALUES(p_refund_id,'cancelled',p_actor,trim(p_reason));
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_payment_certificate(
  p_certificate_id uuid, p_reason text, p_actor uuid, p_reissued_as uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF length(trim(coalesce(p_reason,'')))=0 THEN RAISE EXCEPTION 'Motivul anulării este obligatoriu.'; END IF;
  UPDATE public.payment_certificates SET status='cancelled',cancelled_at=now(),
    cancelled_by=p_actor,cancellation_reason=trim(p_reason),reissued_as_id=p_reissued_as
   WHERE id=p_certificate_id AND status='issued';
  IF NOT FOUND THEN RAISE EXCEPTION 'Adeverința nu există sau este deja anulată.'; END IF;
  UPDATE public.payment_certificate_payments SET is_active=false WHERE certificate_id=p_certificate_id;
  INSERT INTO public.payment_certificate_audit(certificate_id,action,actor_id,reason,metadata)
  VALUES(p_certificate_id,'cancelled',p_actor,trim(p_reason),jsonb_build_object('reissued_as_id',p_reissued_as));
END;
$$;

ALTER TABLE public.crm_request_financial_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_refund_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_request_financial_audit,public.financial_refund_audit FROM anon,authenticated;
GRANT ALL ON public.crm_request_financial_audit,public.financial_refund_audit TO service_role;
REVOKE ALL ON FUNCTION public.record_financial_refund(uuid,numeric,text,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_financial_refund(uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_payment_certificate(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_financial_refund(uuid,numeric,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_financial_refund(uuid,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_payment_certificate(uuid,text,uuid,uuid) TO service_role;
