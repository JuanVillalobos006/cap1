# Gather: event planner and attendance tracker

A React, Vite, and Supabase demo for creating events, sharing check-in links,
and looking up attendance.

## Setup

1. Create a Supabase project, and ensure the Data API is enabled.
2. In the Supabase dashboard, open **SQL Editor**, paste the contents of
   [`supabase/migrations/20261122000000_initial_schema.sql`](supabase/migrations/20261122000000_initial_schema.sql),
   and run it once. It creates the tables, constraints, grants, and policies
   needed by the app. Alternatively, apply the migration with the Supabase CLI.
3. Create `.env.local` in the project root using the URL and publishable key
   from the project's **Connect** panel:

   ```env
   VITE_SUPABASE_URL=your_project_url
   VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
   ```

   Never put a secret or service role key in a Vite environment variable: these
   values are sent to the browser. `.env.local` is ignored by Git.
4. Run `npm install`, then `npm run dev`. Open the URL printed by Vite.
   Restart the server after changing environment variables.

## Using the app

Create an event on the Events page, open it, and share its check-in link or QR
code. Each attendee enters a display name and a member ID. IDs are normalized
to lowercase and must contain only letters, numbers, underscores, or hyphens.
Use the same ID at every event to find attendance under **My history**.
The database prevents duplicate check-ins for the same event and ID. Times are
entered and displayed in the browser's local time zone.

A link containing `localhost` only works on the device running Vite. Deploy the
app to an accessible URL before sharing links or scanning QR codes on other
devices. The app uses hash-based routes so direct check-in links also work on
static hosting.

## Open-access demo limitations

There are no accounts or verified identities. Anyone can create an event,
check in under someone else's ID, and read all attendance and history. Member
IDs are not passwords or secrets. The migration intentionally grants public
read and insert access; it does not grant update or delete access. Do not use
this configuration for private or sensitive data. Authentication, ownership,
access policies, and abuse prevention are needed before a production rollout.

## Checks

Run `npm run build` and `npm run lint`. For a manual end-to-end check, create an
event, open its check-in link, check in, try the same ID again, then verify the
attendee list and member history. The SQL migration must be applied first.
