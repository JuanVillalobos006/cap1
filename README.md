# Gather: event planner and attendance tracker

A React, Vite, and Supabase demo for creating events, sharing check-in links,
and looking up attendance.

## Getting started

### 1. Prerequisites

- Install [VS Code](https://code.visualstudio.com/),
  [Git](https://git-scm.com/), and [Node.js](https://nodejs.org/) (version
  22.12 or later), which includes npm.
- Have a [Supabase](https://supabase.com/) account and access to the team's
  shared organization and development project.

In VS Code, open **Terminal > New Terminal** and check the installed tools:

```bash
git --version
node --version
npm --version
```

### 2. Clone and install

1. Copy the repository URL from GitHub's **Code** button.
2. In VS Code, open the Command Palette (**View > Command Palette**), select
   **Git: Clone**, and paste the URL.
3. Choose where to save the repository and select **Open** when VS Code
   offers to open it.
4. Open **Terminal > New Terminal** in VS Code and install dependencies:

```bash
npm install
```

Run the remaining commands in the VS Code terminal with the cloned project
folder open.

### 3. Configure environment variables

In the shared Supabase project dashboard, open **Connect** to find the project
URL and publishable key. Everyone using this project reads and writes the same
data. In VS Code's Explorer, create a file named `.env.local` in the project
root (next to `package.json`) and add:

```env
VITE_SUPABASE_URL=your_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Replace both values and save the file, without adding quotes or spaces around
`=`. A legacy
`anon` key can be used if the project does not have a publishable key.
`.env.local` is ignored by Git, so each developer must create their own copy.
Never put a secret or `service_role` key in a `VITE_` variable: those values
are sent to the browser.

### 4. Enable email sign-in

In the Supabase project's Auth settings, enable the Email provider and configure
the Site URL and allowed redirect URLs for your local app and deployed site.
The app supports email and password sign-up/sign-in. If email confirmation is
enabled, new users must confirm their email before signing in.

### 5. Start and verify

In the VS Code terminal, run:

```bash
npm run dev
```

Open the local URL printed in the terminal (usually `http://localhost:5173`).
Leave the server running while you work; stop it with **Ctrl+C**. Restart it
after changing `.env.local`.

Apply the migrations in `supabase/migrations` to the selected Supabase project
in filename order. To check the full workflow, create an account, sign in,
create an event, and open it. Follow its check-in link, sign in as an attendee,
and check in with a display name. Try checking in again to confirm the duplicate
is rejected. As the organizer, verify the attendee list and edit/delete controls;
as the attendee, verify the event appears under **My history**. Sign in as a
different account and confirm it cannot edit/delete the event or see its
attendee list. This creates data in the selected Supabase project.

If the app reports missing environment variables, check the file name, variable
names, and values, then restart Vite. If it reports that a table is missing,
verify you selected the shared Supabase project and ask a teammate whether
the migration has been applied. For permission or API errors, check the Data
API and migration policies.

## Using the app

Create an account or sign in from the header. Signed-in users can create events
and choose whether to list them publicly. Owners can find both public and
private events under **My events**, change their visibility, edit or delete
them, and view attendee names and check-in times. An optional address appears
on the event and check-in pages as a link to Google Maps. Attendees
must sign in to check in, and each account can check in once per event.
Event start times must be in the future. Signed-in users can see their own
attendance under **My history**. Times are entered and displayed in the
browser's local time zone.

A link containing `localhost` only works on the device running Vite. Deploy the
app to an accessible URL before sharing links or scanning QR codes on other
devices. The app uses hash-based routes so direct check-in links also work on
static hosting.

## Access and privacy

Private events are merely unlisted: they are not access-restricted, and event
details (including addresses) remain accessible via direct links and the
Supabase API. Do not treat the link as a secret or put sensitive information in
an event. Creating events, checking in, and viewing attendance history require
an account. Supabase Row Level
Security (RLS) restricts event changes and attendee lists to the event owner;
attendees can view only their own history. These rules are enforced by the
database as well as the UI.

Email addresses must be verified only if email confirmation is enabled in
Supabase Auth. This demo does not include invite-only events, moderation,
password reset UI, rate limiting, or abuse prevention. Do not use it for
sensitive data without reviewing the deployment's security and operational
requirements. Events and check-ins created before the accounts migration cannot
be automatically attributed to an account; legacy events have no owner and
legacy check-ins do not appear in account history.

## Checks

Run `npm run build`, `npm run lint`, and
`node --experimental-strip-types --test tests/eventDisplay.test.mjs`. For a manual end-to-end check, create
accounts for an organizer and attendee, create an event, check in, try a
duplicate check-in, verify a past event time is rejected, and check owner
attendee visibility, attendee history, and that another account cannot edit or
delete the event. Create a private event with an address: verify it is absent
from the public list, appears under the owner's **My events**, opens through
its shared link, and links to the address in Google Maps. Switch its visibility
and verify the public list updates. Apply all SQL migrations first.
