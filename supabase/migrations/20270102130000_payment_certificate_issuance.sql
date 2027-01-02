-- Final issuance is an explicit, atomic operation. A number is consumed only here.
ALTER TABLE public.payment_certificates
  ADD COLUMN IF NOT EXISTS pdf_status text NOT NULL DEFAULT 'pending'
    CHECK (pdf_status IN ('pending','stored','failed'));

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('payment-certificates','payment-certificates',false,10485760,ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('payment-certificate-assets','payment-certificate-assets',false,1048576,ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.save_payment_issuer_settings(
  p_snapshot jsonb, p_signature_path text DEFAULT NULL, p_stamp_path text DEFAULT NULL,
  p_logo_path text DEFAULT NULL, p_actor uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF jsonb_typeof(p_snapshot) <> 'object'
     OR length(trim(coalesce(p_snapshot->>'name',''))) = 0
     OR length(trim(coalesce(p_snapshot->>'address',''))) = 0 THEN
    RAISE EXCEPTION 'Numele emitentului și adresa sunt obligatorii.';
  END IF;
  INSERT INTO public.payment_issuer_settings(id,issuer_snapshot,signature_storage_path,stamp_storage_path,logo_storage_path,updated_by,updated_at)
  VALUES(true,p_snapshot,p_signature_path,p_stamp_path,p_logo_path,p_actor,now())
  ON CONFLICT(id) DO UPDATE SET issuer_snapshot=excluded.issuer_snapshot,
    signature_storage_path=coalesce(excluded.signature_storage_path,payment_issuer_settings.signature_storage_path),
    stamp_storage_path=coalesce(excluded.stamp_storage_path,payment_issuer_settings.stamp_storage_path),
    logo_storage_path=coalesce(excluded.logo_storage_path,payment_issuer_settings.logo_storage_path),
    updated_by=excluded.updated_by,updated_at=now();
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_payment_certificate(
  p_contact_id uuid, p_payment_ids uuid[], p_items jsonb,
  p_include_signature boolean, p_include_stamp boolean, p_client_signature_line boolean,
  p_actor uuid, p_replaces_id uuid DEFAULT NULL, p_service_context jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_contact public.crm_contacts%ROWTYPE;
  v_issuer public.payment_issuer_settings%ROWTYPE;
  v_certificate public.payment_certificates%ROWTYPE;
  v_total numeric(12,2);
  v_count integer;
  v_methods jsonb;
  v_item jsonb;
BEGIN
  IF p_payment_ids IS NULL OR cardinality(p_payment_ids)=0 THEN
    RAISE EXCEPTION 'Selectează cel puțin o încasare.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)=0 THEN
    RAISE EXCEPTION 'Adaugă cel puțin un serviciu în adeverință.';
  END IF;
  SELECT * INTO v_contact FROM public.crm_contacts WHERE id=p_contact_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Clientul selectat nu există.'; END IF;
  IF p_replaces_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.payment_certificates
    WHERE id=p_replaces_id AND contact_id=p_contact_id AND status='cancelled' AND reissued_as_id IS NULL
  ) THEN RAISE EXCEPTION 'Adeverința anulată nu poate fi reemisă sau nu aparține clientului.'; END IF;
  SELECT * INTO v_issuer FROM public.payment_issuer_settings WHERE id=true;
  IF NOT FOUND OR length(trim(coalesce(v_issuer.issuer_snapshot->>'name','')))=0
     OR length(trim(coalesce(v_issuer.issuer_snapshot->>'address','')))=0 THEN
    RAISE EXCEPTION 'Completează mai întâi datele emitentului în setările adeverințelor.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF length(trim(coalesce(v_item->>'description',''))) NOT BETWEEN 1 AND 240
       OR coalesce((v_item->>'amount')::numeric,-1)<0 THEN
      RAISE EXCEPTION 'Serviciile trebuie să aibă denumire și valoare validă.';
    END IF;
  END LOOP;

  PERFORM 1 FROM public.financial_payments
    WHERE id=ANY(p_payment_ids) ORDER BY id FOR UPDATE;
  SELECT count(*),coalesce(sum(amount),0) INTO v_count,v_total
    FROM public.financial_payments
    WHERE id=ANY(p_payment_ids) AND contact_id=p_contact_id;
  IF v_count<>cardinality(p_payment_ids) THEN
    RAISE EXCEPTION 'Una sau mai multe încasări nu aparțin clientului selectat sau nu există.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.payment_certificate_payments cp
    WHERE cp.payment_id=ANY(p_payment_ids) AND cp.is_active
  ) THEN RAISE EXCEPTION 'Cel puțin o încasare este deja asociată unei adeverințe active.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.financial_refunds r
    WHERE r.payment_id=ANY(p_payment_ids) AND r.status='completed'
  ) THEN RAISE EXCEPTION 'Nu poți include o încasare care are deja restituiri active într-o adeverință nouă.'; END IF;

  SELECT jsonb_agg(jsonb_build_object('method',method,'amount',method_total) ORDER BY method)
    INTO v_methods FROM (
      SELECT method,sum(amount)::numeric(12,2) AS method_total
      FROM public.financial_payments WHERE id=ANY(p_payment_ids) GROUP BY method
    ) grouped;

  INSERT INTO public.payment_certificates(
    certificate_prefix,verification_code,contact_id,status,issuer_snapshot,customer_snapshot,service_snapshot,
    total_received,payment_methods_snapshot,include_issuer_signature,include_issuer_stamp,
    include_client_signature_line,created_by,replaces_id
  ) VALUES (
    'TH',replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),p_contact_id,'issued',
    v_issuer.issuer_snapshot || jsonb_build_object(
      'signature_storage_path',v_issuer.signature_storage_path,
      'stamp_storage_path',v_issuer.stamp_storage_path,
      'logo_storage_path',v_issuer.logo_storage_path
    ),
    jsonb_build_object('full_name',v_contact.full_name,'email',v_contact.email,'phone',v_contact.phone),
    coalesce(p_service_context,'{}'::jsonb),v_total,coalesce(v_methods,'[]'::jsonb),coalesce(p_include_signature,false),
    coalesce(p_include_stamp,false),coalesce(p_client_signature_line,false),p_actor,p_replaces_id
  ) RETURNING * INTO v_certificate;

  IF p_replaces_id IS NOT NULL THEN
    UPDATE public.payment_certificates SET reissued_as_id=v_certificate.id WHERE id=p_replaces_id;
  END IF;

  INSERT INTO public.payment_certificate_payments(certificate_id,payment_id,amount_applied,is_active)
  SELECT v_certificate.id,p.id,p.amount,true
  FROM public.financial_payments p WHERE p.id=ANY(p_payment_ids);

  INSERT INTO public.payment_certificate_items(certificate_id,description,amount,sort_order)
  SELECT v_certificate.id,entry->>'description',(entry->>'amount')::numeric,ordinality::integer
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS x(entry,ordinality);

  INSERT INTO public.payment_certificate_audit(certificate_id,action,actor_id,metadata)
  VALUES(v_certificate.id,'issued',p_actor,jsonb_build_object('payment_ids',p_payment_ids,'total_received',v_total));

  RETURN jsonb_build_object(
    'id',v_certificate.id,
    'number',public.payment_certificate_display_number(v_certificate.id),
    'verification_code',v_certificate.verification_code,
    'issued_at',v_certificate.issued_at,
    'total_received',v_certificate.total_received,
    'issuer_snapshot',v_certificate.issuer_snapshot,
    'service_snapshot',v_certificate.service_snapshot,
    'customer_snapshot',v_certificate.customer_snapshot,
    'payment_methods_snapshot',v_certificate.payment_methods_snapshot,
    'include_issuer_signature',v_certificate.include_issuer_signature,
    'include_issuer_stamp',v_certificate.include_issuer_stamp,
    'include_client_signature_line',v_certificate.include_client_signature_line
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_payment_certificate_pdf_stored(
  p_certificate_id uuid,p_storage_path text,p_actor uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF length(trim(coalesce(p_storage_path,'')))=0 THEN RAISE EXCEPTION 'Calea PDF este obligatorie.'; END IF;
  UPDATE public.payment_certificates SET original_pdf_path=p_storage_path,pdf_status='stored'
   WHERE id=p_certificate_id AND status='issued' AND pdf_status='pending' AND original_pdf_path IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Adeverința nu există, nu mai este activă sau PDF-ul este deja arhivat.'; END IF;
  INSERT INTO public.payment_certificate_audit(certificate_id,action,actor_id,metadata)
  VALUES(p_certificate_id,'pdf_copy_generated',p_actor,jsonb_build_object('original_pdf_path',p_storage_path,'is_original',true));
END;
$$;

REVOKE ALL ON FUNCTION public.save_payment_issuer_settings(jsonb,text,text,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.issue_payment_certificate(uuid,uuid[],jsonb,boolean,boolean,boolean,uuid,uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_payment_certificate_pdf_stored(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_payment_issuer_settings(jsonb,text,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.issue_payment_certificate(uuid,uuid[],jsonb,boolean,boolean,boolean,uuid,uuid,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_payment_certificate_pdf_stored(uuid,text,uuid) TO service_role;
