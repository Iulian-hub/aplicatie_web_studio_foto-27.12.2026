-- Track overpayments separately from the order balance and consume them first on refunds.
CREATE TABLE IF NOT EXISTS public.financial_excess_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES public.financial_payments(id) ON DELETE RESTRICT,
  contact_id uuid NOT NULL REFERENCES public.crm_contacts(id) ON DELETE RESTRICT,
  request_id uuid REFERENCES public.crm_requests(id) ON DELETE RESTRICT,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  remaining_amount numeric(12,2) NOT NULL CHECK (remaining_amount >= 0 AND remaining_amount <= amount),
  status text NOT NULL DEFAULT 'unresolved' CHECK (status IN ('unresolved','refunded','resolved')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS financial_excess_contact_idx ON public.financial_excess_balances(contact_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS public.financial_excess_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  excess_id uuid NOT NULL REFERENCES public.financial_excess_balances(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('created','refund_applied','refund_reversed','resolved')),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.financial_excess_balances ADD COLUMN IF NOT EXISTS refunded_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (refunded_amount>=0 AND refunded_amount<=amount);
ALTER TABLE public.financial_refunds
  ADD COLUMN IF NOT EXISTS excess_amount_applied numeric(12,2) NOT NULL DEFAULT 0
  CHECK (excess_amount_applied >= 0);

ALTER TABLE public.financial_excess_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_excess_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.financial_excess_balances,public.financial_excess_audit FROM anon,authenticated;
GRANT ALL ON public.financial_excess_balances,public.financial_excess_audit TO service_role;

CREATE OR REPLACE FUNCTION public.record_financial_payment(
  p_contact_id uuid,p_request_id uuid,p_source_id uuid,p_method text,p_amount numeric,
  p_paid_at timestamptz,p_reference text,p_notes text,p_actor uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_request public.crm_requests%ROWTYPE;
  v_existing_net numeric(12,2):=0;
  v_previous_excess numeric(12,2):=0;
  v_new_excess numeric(12,2):=0;
  v_payment_id uuid;
  v_excess_id uuid;
BEGIN
  IF p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'Suma încasării trebuie să fie pozitivă.'; END IF;
  IF p_method NOT IN ('cash','bank_transfer','card','revolut','other') THEN RAISE EXCEPTION 'Metodă de încasare invalidă.'; END IF;
  IF p_request_id IS NOT NULL THEN
    SELECT * INTO v_request FROM public.crm_requests WHERE id=p_request_id AND contact_id=p_contact_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Comanda selectată nu aparține clientului.'; END IF;
    IF v_request.final_amount IS NOT NULL THEN
      SELECT coalesce(sum(p.amount-coalesce(r.refunded,0)),0) INTO v_existing_net
      FROM public.financial_payments p
      LEFT JOIN (
        SELECT payment_id,sum(amount) AS refunded FROM public.financial_refunds WHERE status='completed' GROUP BY payment_id
      ) r ON r.payment_id=p.id
      WHERE p.request_id=p_request_id;
      v_previous_excess:=greatest(0,v_existing_net-v_request.final_amount);
      v_new_excess:=greatest(0,v_existing_net+p_amount-v_request.final_amount)-v_previous_excess;
    END IF;
  END IF;
  IF p_source_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.payment_sources WHERE id=p_source_id AND is_active AND method=p_method
  ) THEN RAISE EXCEPTION 'Sursa de încasare nu este activă sau nu corespunde metodei selectate.'; END IF;

  INSERT INTO public.financial_payments(contact_id,request_id,source_id,method,amount,paid_at,reference,notes,created_by)
  VALUES(p_contact_id,p_request_id,p_source_id,p_method,p_amount,coalesce(p_paid_at,now()),p_reference,coalesce(p_notes,''),p_actor)
  RETURNING id INTO v_payment_id;

  IF v_new_excess>0 THEN
    INSERT INTO public.financial_excess_balances(payment_id,contact_id,request_id,amount,remaining_amount,created_by)
    VALUES(v_payment_id,p_contact_id,p_request_id,v_new_excess,v_new_excess,p_actor)
    RETURNING id INTO v_excess_id;
    INSERT INTO public.financial_excess_audit(excess_id,action,amount,actor_id,reason)
    VALUES(v_excess_id,'created',v_new_excess,p_actor,'Diferență peste valoarea comenzii la înregistrarea încasării.');
  END IF;
  RETURN jsonb_build_object('id',v_payment_id,'excess_amount',v_new_excess);
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_refund_to_financial_excess()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_excess public.financial_excess_balances%ROWTYPE; v_applied numeric(12,2);
BEGIN
  IF TG_OP='INSERT' AND NEW.status='completed' THEN
    SELECT * INTO v_excess FROM public.financial_excess_balances WHERE payment_id=NEW.payment_id FOR UPDATE;
    IF FOUND AND v_excess.remaining_amount>0 THEN
      v_applied:=least(v_excess.remaining_amount,NEW.amount);
      UPDATE public.financial_excess_balances
        SET remaining_amount=remaining_amount-v_applied,refunded_amount=refunded_amount+v_applied,
            status=CASE WHEN remaining_amount-v_applied=0 THEN 'refunded' ELSE 'unresolved' END,
            resolved_at=CASE WHEN remaining_amount-v_applied=0 THEN now() ELSE NULL END
        WHERE id=v_excess.id;
      NEW.excess_amount_applied:=v_applied;
      INSERT INTO public.financial_excess_audit(excess_id,action,amount,actor_id,reason)
      VALUES(v_excess.id,'refund_applied',v_applied,NEW.created_by,NEW.reason);
    END IF;
  ELSIF TG_OP='UPDATE' AND OLD.status='completed' AND NEW.status='cancelled' AND OLD.excess_amount_applied>0 THEN
    SELECT * INTO v_excess FROM public.financial_excess_balances WHERE payment_id=OLD.payment_id FOR UPDATE;
    IF FOUND THEN
      UPDATE public.financial_excess_balances
        SET remaining_amount=least(amount,remaining_amount+OLD.excess_amount_applied),
            refunded_amount=greatest(0,refunded_amount-OLD.excess_amount_applied),
            status='unresolved',resolved_at=NULL
        WHERE id=v_excess.id;
      NEW.excess_amount_applied:=0;
      INSERT INTO public.financial_excess_audit(excess_id,action,amount,actor_id,reason)
      VALUES(v_excess.id,'refund_reversed',OLD.excess_amount_applied,NEW.cancelled_by,coalesce(NEW.cancellation_reason,'Anulare restituire'));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS financial_refunds_excess_trigger ON public.financial_refunds;
CREATE TRIGGER financial_refunds_excess_trigger
BEFORE INSERT OR UPDATE OF status ON public.financial_refunds
FOR EACH ROW EXECUTE FUNCTION public.apply_refund_to_financial_excess();

REVOKE ALL ON FUNCTION public.record_financial_payment(uuid,uuid,uuid,text,numeric,timestamptz,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_financial_payment(uuid,uuid,uuid,text,numeric,timestamptz,text,text,uuid) TO service_role;

ALTER TABLE public.financial_excess_audit DROP CONSTRAINT IF EXISTS financial_excess_audit_action_check;
ALTER TABLE public.financial_excess_audit ADD CONSTRAINT financial_excess_audit_action_check
  CHECK (action IN ('created','refund_applied','refund_reversed','resolved','recalculated'));

CREATE OR REPLACE FUNCTION public.recalculate_financial_excess_for_request(
  p_request_id uuid,p_actor uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_order public.crm_requests%ROWTYPE;
  v_payment record;
  v_existing public.financial_excess_balances%ROWTYPE;
  v_total_net numeric(12,2):=0;
  v_remaining numeric(12,2):=0;
  v_target numeric(12,2):=0;
  v_refunded_excess numeric(12,2):=0;
BEGIN
  SELECT * INTO v_order FROM public.crm_requests WHERE id=p_request_id;
  IF NOT FOUND OR v_order.final_amount IS NULL THEN RETURN; END IF;
  SELECT coalesce(sum(p.amount-coalesce(r.refunded,0)),0) INTO v_total_net
    FROM public.financial_payments p
    LEFT JOIN (SELECT payment_id,sum(amount) AS refunded FROM public.financial_refunds WHERE status='completed' GROUP BY payment_id) r
      ON r.payment_id=p.id
    WHERE p.request_id=p_request_id;
  v_remaining:=greatest(0,v_total_net-v_order.final_amount);

  FOR v_payment IN
    SELECT p.id,greatest(0,p.amount-coalesce(r.refunded,0)) AS net_amount
    FROM public.financial_payments p
    LEFT JOIN (SELECT payment_id,sum(amount) AS refunded FROM public.financial_refunds WHERE status='completed' GROUP BY payment_id) r
      ON r.payment_id=p.id
    WHERE p.request_id=p_request_id
    ORDER BY p.paid_at DESC,p.id DESC
  LOOP
    v_target:=least(v_remaining,v_payment.net_amount);
    v_remaining:=greatest(0,v_remaining-v_target);
    SELECT * INTO v_existing FROM public.financial_excess_balances WHERE payment_id=v_payment.id FOR UPDATE;
    IF v_target>0 THEN
      IF FOUND THEN
        v_refunded_excess:=v_existing.refunded_amount;
        UPDATE public.financial_excess_balances
          SET amount=v_target+v_refunded_excess,remaining_amount=v_target,refunded_amount=v_refunded_excess,status='unresolved',resolved_at=NULL
          WHERE id=v_existing.id;
        INSERT INTO public.financial_excess_audit(excess_id,action,amount,actor_id,reason)
          VALUES(v_existing.id,'recalculated',v_target,p_actor,'Recalculare după modificarea valorii comenzii sau a încasării.');
      ELSE
        INSERT INTO public.financial_excess_balances(payment_id,contact_id,request_id,amount,remaining_amount,created_by)
          VALUES(v_payment.id,v_order.contact_id,p_request_id,v_target,v_target,p_actor)
          RETURNING * INTO v_existing;
        INSERT INTO public.financial_excess_audit(excess_id,action,amount,actor_id,reason)
          VALUES(v_existing.id,'created',v_target,p_actor,'Excedent recalculat după modificarea valorii comenzii sau a încasării.');
      END IF;
    ELSIF FOUND AND v_existing.remaining_amount>0 THEN
      UPDATE public.financial_excess_balances SET remaining_amount=0,status='resolved',resolved_at=now() WHERE id=v_existing.id;
      INSERT INTO public.financial_excess_audit(excess_id,action,amount,actor_id,reason)
        VALUES(v_existing.id,'resolved',v_existing.remaining_amount,p_actor,'Excedentul nu mai există după recalcularea soldului.');
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_financial_excess_for_request(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recalculate_financial_excess_for_request(uuid,uuid) TO service_role;
