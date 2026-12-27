# Transactional email notifications

## What is included

- Database triggers enqueue email notifications when a booking request is created or its status changes.
- The `notification_outbox` table is private to the service role.
- The `send-booking-notification` Supabase Edge Function sends Romanian transactional email through Resend.
- Resend's idempotency key and an atomic outbox claim help prevent duplicate sends.

## Deployment checklist

1. Apply the SQL migration `supabase/migrations/20261015110000_booking_email_notifications.sql` to the same Supabase project used by the app.
2. Deploy the Edge Function:
   `supabase functions deploy send-booking-notification --no-verify-jwt`
3. In Supabase Edge Function secrets, set:
   - `RESEND_API_KEY`: API key from Resend.
   - `NOTIFICATION_FROM_EMAIL`: verified sender, e.g. `Foto-Video Studio <notificari@your-verified-domain.example>`.
   - `NOTIFICATION_WEBHOOK_SECRET`: a long random secret generated for this webhook.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are usually available to Edge Functions by default; set them only if the project environment does not provide them.
4. In Supabase Dashboard, create a Database Webhook for table `public.notification_outbox`, event `INSERT`, method `POST`, URL `https://<project-ref>.supabase.co/functions/v1/send-booking-notification`. Add header `x-notification-webhook-secret: <same secret>` and `Content-Type: application/json`.
5. Verify the sending domain in Resend and configure its DNS records (SPF/DKIM; DMARC recommended). Do not use an unverified sender.
6. Submit a test booking and check the outbox status plus Resend logs. Then test confirmed, cancelled, and completed transitions.

## Operational notes

- The database trigger is the source of truth; browser UI changes alone do not send emails.
- Do not put the Resend API key or service-role key in frontend variables.
- Failed notifications are logged in `notification_outbox`. Automatic provider retries are not yet implemented; retry tooling should be added as a trusted admin action. Until then, an operator can create a new outbox row from a failed item with a new `event_key`, which fires the INSERT webhook again. Never allow public users to write to this table.
- Add CAPTCHA or equivalent anti-abuse/rate limiting to the public booking form before broadly promoting it; the current migration does not implement per-IP throttling.
- A notification marked `sent` means Resend accepted it, not that the recipient's inbox delivered it.
- This implementation covers booking lifecycle messages. Gallery-published emails are a separate follow-up because the gallery publication flow needs to be wired to the same outbox.
