-- Audited, reason-bearing corrections for order values and payment records.
CREATE OR REPLACE FUNCTION public.audit_crm_request_amount_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor uuid;
BEGIN
  IF OLD.final_amount IS DISTINCT FROM NEW.final_amount THEN
    v_actor := COALESCE(NULLIF(current_setting('app.payment_actor',true), '')::uuid, auth.uid());
    INSERT INTO public.crm_request_financial_audit(request_id,actor_id,old_amount,new_amount,reason)
    VALUES (NEW.id,v_actor,OLD.final_amount,NEW.final_amount,
      COALESCE(NULLIF(current_setting('app.payment_change_reason',true),''),'Modificare valoare comandă'));
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_crm_request_financial_amount(
  p_request_id uuid, p_amount numeric, p_reason text, p_actor uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_amount IS NOT NULL AND p_amount < 0 THEN RAISE EXCEPTION 'Valoarea comenzii nu poate fi negativă.'; END IF;
  IF length(trim(coalesce(p_reason,'')))=0 THEN RAISE EXCEPTION 'Motivul modificării este obligatoriu.'; END IF;
  PERFORM set_config('app.payment_actor',p_actor::text,true);
  PERFORM set_config('app.payment_change_reason',trim(p_reason),true);
  UPDATE public.crm_requests SET final_amount=p_amount WHERE id=p_request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda nu a fost găsită.'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_financial_payment(
  p_payment_id uuid, p_amount numeric, p_method text, p_paid_at timestamptz,
  p_reference text, p_notes text, p_reason text, p_actor uuid
 ) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_request_id uuid;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Suma încasării trebuie să fie pozitivă.'; END IF;
  IF p_method NOT IN ('cash','bank_transfer','card','revolut','other') THEN RAISE EXCEPTION 'Metodă de încasare invalidă.'; END IF;
  IF length(trim(coalesce(p_reason,'')))=0 THEN RAISE EXCEPTION 'Motivul corectării este obligatoriu.'; END IF;
  SELECT request_id INTO v_request_id FROM public.financial_payments WHERE id=p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Încasarea nu a fost găsită.'; END IF;
  IF EXISTS(SELECT 1 FROM public.payment_certificate_payments WHERE payment_id=p_payment_id AND is_active) THEN
    RAISE EXCEPTION 'Încasarea este legată de o adeverință activă. Anulează adeverința înainte de corectare.';
  END IF;
  PERFORM set_config('app.payment_actor',p_actor::text,true);
  PERFORM set_config('app.payment_change_reason',trim(p_reason),true);
  UPDATE public.financial_payments
    SET amount=p_amount,method=p_method,paid_at=p_paid_at,reference=p_reference,notes=coalesce(p_notes,'')
    WHERE id=p_payment_id;
  IF v_request_id IS NOT NULL THEN PERFORM public.recalculate_financial_excess_for_request(v_request_id,p_actor); END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.payment_audit_mutations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor uuid; v_reason text;
BEGIN
  v_actor := COALESCE(NULLIF(current_setting('app.payment_actor',true), '')::uuid, auth.uid(), NEW.created_by);
  v_reason := COALESCE(NULLIF(current_setting('app.payment_change_reason',true),''),'');
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.financial_payment_audit(payment_id,action,actor_id,new_values)
    VALUES (NEW.id,'created',v_actor,to_jsonb(NEW));
    RETURN NEW;
  END IF;
  INSERT INTO public.financial_payment_audit(payment_id,action,actor_id,reason,old_values,new_values)
  VALUES (NEW.id,'updated',v_actor,v_reason,to_jsonb(OLD),to_jsonb(NEW));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.update_crm_request_financial_amount(uuid,numeric,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_financial_payment(uuid,numeric,text,timestamptz,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_crm_request_financial_amount(uuid,numeric,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_financial_payment(uuid,numeric,text,timestamptz,text,text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.update_crm_request_financial(
  p_request_id uuid, p_status text, p_final_amount numeric,
  p_outcome_reason text, p_amount_change_reason text, p_actor uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old_amount numeric(12,2);
BEGIN
  IF p_status NOT IN ('new','in_discussion','waiting','completed','not_converted','cancelled') THEN
    RAISE EXCEPTION 'Statutul comenzii nu este valid.';
  END IF;
  IF p_final_amount IS NOT NULL AND p_final_amount < 0 THEN
    RAISE EXCEPTION 'Valoarea comenzii nu poate fi negativă.';
  END IF;
  SELECT final_amount INTO v_old_amount FROM public.crm_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda nu a fost găsită.'; END IF;
  IF v_old_amount IS DISTINCT FROM p_final_amount AND length(trim(coalesce(p_amount_change_reason,'')))=0 THEN
    RAISE EXCEPTION 'Motivul modificării valorii comenzii este obligatoriu.';
  END IF;
  PERFORM set_config('app.payment_actor',p_actor::text,true);
  PERFORM set_config('app.payment_change_reason',coalesce(nullif(trim(p_amount_change_reason),''),''),true);
  UPDATE public.crm_requests
    SET status=p_status,
        final_amount=p_final_amount,
        outcome_reason=nullif(trim(coalesce(p_outcome_reason,'')),''),
        completed_at=CASE WHEN p_status='completed' THEN coalesce(completed_at,now()) ELSE NULL END
    WHERE id=p_request_id;
  PERFORM public.recalculate_financial_excess_for_request(p_request_id,p_actor);
END;
$$;

REVOKE ALL ON FUNCTION public.update_crm_request_financial(uuid,text,numeric,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_crm_request_financial(uuid,text,numeric,text,text,uuid) TO service_role;
