# Partner portal setup

This feature adds the partner portal to the application code. The migration is versioned in `supabase/migrations/20261013120000_create_partner_portal.sql`; it has **not** been applied to any live Supabase project by this change.

## Before deployment

1. Review the migration and RLS policies.
2. Apply migrations through the project's normal Supabase migration workflow.
3. Rebuild and deploy the application after the migration is applied.
4. Confirm an existing administrator can open **Admin → Parteneri**.

## Provision a partner manually

1. In Supabase Dashboard, open **Authentication → Users** and create the partner account. Configure email confirmation/password delivery according to the studio's process.
2. Copy the new user's UUID.
3. In SQL Editor, run a statement like the following after replacing the placeholder UUID and company details:

```sql
insert into public.user_roles (user_id, role)
values ('REPLACE-WITH-AUTH-USER-UUID', 'partner')
on conflict (user_id, role) do nothing;

insert into public.partner_profiles
  (user_id, company_name, industry, contact_name, email, phone, status)
values
  ('REPLACE-WITH-AUTH-USER-UUID', 'Company name', 'Industry', 'Contact name',
   'partner@example.com', '', 'active')
on conflict (user_id) do update set
  company_name = excluded.company_name,
  industry = excluded.industry,
  contact_name = excluded.contact_name,
  email = excluded.email,
  phone = excluded.phone,
  status = excluded.status,
  updated_at = now();
```

4. The partner signs in at `/partner/login`. The account must have both the `partner` role and an active `partner_profiles` row.

## Notes

- Do not create partner accounts through public sign-up; account creation and role assignment are intentionally manual.
- The partner dashboard only exposes offers addressed to that account, referrals created by that account, assigned projects and explicitly shared documents.
- Project status changes are constrained by `partner_project_members.allowed_statuses` and `can_update_status`.
- Private documents use the `partner-documents` storage bucket and short-lived signed URLs.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser.
