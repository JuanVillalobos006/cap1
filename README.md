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

### 4. Start and verify

In the VS Code terminal, run:

```bash
npm run dev
```

Open the local URL printed in the terminal (usually `http://localhost:5173`).
Leave the server running while you work; stop it with **Ctrl+C**. Restart it
after changing `.env.local`.

To check the full workflow, create an event, open it, follow its check-in link,
and check in with a name and member ID. Try the same ID again to confirm the
duplicate is rejected. Return to the event to see the attendee, then look up
the ID under **My history**. This creates data in the selected Supabase project.

If the app reports missing environment variables, check the file name, variable
names, and values, then restart Vite. If it reports that a table is missing,
verify you selected the shared Supabase project and ask a teammate whether
the migration has been applied. For permission or API errors, check the Data
API and migration policies.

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
