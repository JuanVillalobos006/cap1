drop function if exists public.claim_invitation_email(uuid);
drop table if exists public.invitation_email_attempts;
alter table public.event_invitations drop column if exists sent_at;
