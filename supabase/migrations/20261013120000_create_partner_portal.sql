ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'partner';

CREATE TABLE public.partner_profiles (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 company_name text NOT NULL DEFAULT '', industry text NOT NULL DEFAULT '', contact_name text NOT NULL DEFAULT '',
 email text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', tax_id text,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), partner_id uuid NOT NULL REFERENCES public.partner_profiles(user_id) ON DELETE CASCADE,
 title text NOT NULL, description text NOT NULL DEFAULT '', terms text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'sent' CHECK(status IN ('draft','sent','under_review','changes_requested','accepted','rejected','expired')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0), valid_until date, created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partner_offers_partner_idx ON public.partner_offers(partner_id,created_at DESC);
CREATE TABLE public.partner_offer_responses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), offer_id uuid NOT NULL REFERENCES public.partner_offers(id) ON DELETE CASCADE,
 partner_id uuid NOT NULL REFERENCES public.partner_profiles(user_id) ON DELETE CASCADE,
 response_type text NOT NULL CHECK(response_type IN ('reply','change_request')),
 message text NOT NULL CHECK(length(trim(message)) BETWEEN 1 AND 3000), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partner_offer_responses_offer_idx ON public.partner_offer_responses(offer_id,created_at);
CREATE TABLE public.partner_referrals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), partner_id uuid NOT NULL REFERENCES public.partner_profiles(user_id) ON DELETE CASCADE,
 client_name text NOT NULL CHECK(length(trim(client_name)) BETWEEN 1 AND 160),
 contact_value text NOT NULL CHECK(length(trim(contact_value)) BETWEEN 3 AND 200),
 requested_service text NOT NULL CHECK(length(trim(requested_service)) BETWEEN 1 AND 160),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','in_discussion','converted','closed')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partner_referrals_partner_idx ON public.partner_referrals(partner_id,created_at DESC);
CREATE TABLE public.partner_projects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 180),
 summary text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','in_progress','waiting','completed','blocked')),
 due_date date, created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_project_members (
 project_id uuid NOT NULL REFERENCES public.partner_projects(id) ON DELETE CASCADE,
 partner_id uuid NOT NULL REFERENCES public.partner_profiles(user_id) ON DELETE CASCADE,
 can_update_status boolean NOT NULL DEFAULT true,
 allowed_statuses text[] NOT NULL DEFAULT ARRAY['planned','in_progress','waiting','completed','blocked']::text[],
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(project_id,partner_id),
 CHECK(allowed_statuses <@ ARRAY['planned','in_progress','waiting','completed','blocked']::text[])
);
CREATE INDEX partner_project_members_partner_idx ON public.partner_project_members(partner_id,project_id);
CREATE TABLE public.partner_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), partner_id uuid REFERENCES public.partner_profiles(user_id) ON DELETE CASCADE,
 project_id uuid REFERENCES public.partner_projects(id) ON DELETE CASCADE,
 display_name text NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 200),
 description text NOT NULL DEFAULT '', storage_path text NOT NULL UNIQUE,
 mime_type text NOT NULL DEFAULT 'application/octet-stream', created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(partner_id IS NOT NULL OR project_id IS NOT NULL)
);
CREATE INDEX partner_documents_partner_idx ON public.partner_documents(partner_id);
CREATE INDEX partner_documents_project_idx ON public.partner_documents(project_id);

GRANT SELECT ON public.partner_profiles TO authenticated;
GRANT UPDATE(company_name,industry,contact_name,email,phone,tax_id,updated_at) ON public.partner_profiles TO authenticated;
GRANT ALL ON public.partner_profiles TO service_role;
ALTER TABLE public.partner_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_profiles_select ON public.partner_profiles FOR SELECT TO authenticated USING(user_id=auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY partner_profiles_update_own ON public.partner_profiles FOR UPDATE TO authenticated
 USING(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner'))
 WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner'));

GRANT SELECT ON public.partner_offers TO authenticated;
GRANT ALL ON public.partner_offers TO service_role;
ALTER TABLE public.partner_offers ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_offers_select_own ON public.partner_offers FOR SELECT TO authenticated
 USING(partner_id=auth.uid() AND status<>'draft' AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_offers_admin_all ON public.partner_offers FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));

GRANT SELECT,INSERT ON public.partner_offer_responses TO authenticated;
GRANT ALL ON public.partner_offer_responses TO service_role;
ALTER TABLE public.partner_offer_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_offer_responses_select_own ON public.partner_offer_responses FOR SELECT TO authenticated
 USING(partner_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_offer_responses_insert_own ON public.partner_offer_responses FOR INSERT TO authenticated
 WITH CHECK(partner_id=auth.uid() AND EXISTS(SELECT 1 FROM public.partner_offers o WHERE o.id=offer_id AND o.partner_id=auth.uid() AND o.status<>'draft')
 AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_offer_responses_admin_read ON public.partner_offer_responses FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));

GRANT SELECT,INSERT ON public.partner_referrals TO authenticated;
GRANT ALL ON public.partner_referrals TO service_role;
ALTER TABLE public.partner_referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_referrals_select_own ON public.partner_referrals FOR SELECT TO authenticated
 USING(partner_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_referrals_insert_own ON public.partner_referrals FOR INSERT TO authenticated
 WITH CHECK(partner_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_referrals_admin_all ON public.partner_referrals FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));

GRANT SELECT,UPDATE(status,updated_at) ON public.partner_projects TO authenticated;
GRANT ALL ON public.partner_projects TO service_role;
ALTER TABLE public.partner_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_projects_select_assigned ON public.partner_projects FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.partner_project_members m WHERE m.project_id=id AND m.partner_id=auth.uid())
 AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_projects_update_allowed_status ON public.partner_projects FOR UPDATE TO authenticated
 USING(EXISTS(SELECT 1 FROM public.partner_project_members m WHERE m.project_id=id AND m.partner_id=auth.uid() AND m.can_update_status)
 AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'))
 WITH CHECK(status IN ('planned','in_progress','waiting','completed','blocked') AND EXISTS(SELECT 1 FROM public.partner_project_members m WHERE m.project_id=id AND m.partner_id=auth.uid() AND m.can_update_status AND status=ANY(m.allowed_statuses)) AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));

GRANT SELECT ON public.partner_project_members TO authenticated;
GRANT ALL ON public.partner_project_members TO service_role;
ALTER TABLE public.partner_project_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_project_members_select_own ON public.partner_project_members FOR SELECT TO authenticated
 USING(partner_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_project_members_admin_all ON public.partner_project_members FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));

GRANT SELECT ON public.partner_documents TO authenticated;
GRANT ALL ON public.partner_documents TO service_role;
ALTER TABLE public.partner_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_documents_select_assigned ON public.partner_documents FOR SELECT TO authenticated
 USING((partner_id=auth.uid() OR EXISTS(SELECT 1 FROM public.partner_project_members m WHERE m.project_id=partner_documents.project_id AND m.partner_id=auth.uid()))
 AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active'));
CREATE POLICY partner_documents_admin_all ON public.partner_documents FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));

INSERT INTO storage.buckets(id,name,public) VALUES('partner-documents','partner-documents',false) ON CONFLICT(id) DO NOTHING;
CREATE POLICY partner_documents_storage_admin_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='partner-documents' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY partner_documents_storage_admin_update ON storage.objects FOR UPDATE TO authenticated USING(bucket_id='partner-documents' AND public.has_role(auth.uid(),'admin')) WITH CHECK(bucket_id='partner-documents' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY partner_documents_storage_admin_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='partner-documents' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY partner_documents_storage_select_assigned ON storage.objects FOR SELECT TO authenticated USING(bucket_id='partner-documents' AND EXISTS(SELECT 1 FROM public.partner_documents d WHERE d.storage_path=storage.objects.name AND (d.partner_id=auth.uid() OR EXISTS(SELECT 1 FROM public.partner_project_members m WHERE m.project_id=d.project_id AND m.partner_id=auth.uid())) AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='partner') AND EXISTS(SELECT 1 FROM public.partner_profiles p WHERE p.user_id=auth.uid() AND p.status='active')));
