# Turning on online sync

With sync on, everyone signs in with their email, and groups, posts, props, comments
and photos are shared live between phones. Invite codes and invite links work for real.

It uses [Supabase](https://supabase.com) (free plan is plenty for friend groups).
About 10 minutes, one time.

## 1. Create the Supabase project

1. Sign up at https://supabase.com and click **New project**.
2. Pick any name (e.g. `lock-in`), set a database password (save it somewhere), choose the region closest to you.
3. Wait for it to finish setting up (~1 minute).

## 2. Create the database

1. In the project, open **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261107000000_lockin.sql` from this folder, copy everything, paste it in, and click **Run**.
   You should see "Success. No rows returned".

## 3. Make sign-in emails send a code

The app signs people in with a 6-digit code (links don't open inside an installed app).

1. Go to **Authentication** → **Emails** (Email Templates).
2. For both **Confirm signup** and **Magic Link**, replace the message body with the contents of
   `supabase/templates/code.html` and set the subject to `Your Lock-In code`. Save each one.

## 4. Allow your app's address

1. Go to **Authentication** → **URL Configuration**.
2. Set **Site URL** to where the app is hosted (e.g. `https://lock-in.netlify.app`).
   While testing on this computer you can use `http://localhost:5173`.

## 5. Connect the app

1. Go to **Project Settings** → **API**.
2. Copy **Project URL** and the **anon public** key.
3. Paste them into `config.js`:

```js
window.LOCKIN_CONFIG = {
  supabaseUrl: 'https://abcdefgh.supabase.co',
  supabaseAnonKey: 'eyJhbGciOi…',
};
```

The anon key is meant to be public. The database rules in the SQL file make sure people
can only see groups they've joined.

## 6. Put the app online

Phones need an `https://` address. Drag this folder onto https://app.netlify.com/drop
(or use GitHub Pages / Cloudflare Pages), then update the Site URL from step 4.

Share the link with friends. They install it (iPhone: Share → Add to Home Screen,
Android: ⋮ → Install app), sign in, and enter your invite code. Or send them the
invite link from **Group → Share invite**, which fills in the code for them.

## Notes

- **Free plan limits:** Supabase's built-in email only sends a few sign-in codes per hour.
  That's fine for a handful of friends; if you hit it, add your own email provider under
  **Project Settings → Authentication → SMTP**.
- **Local-only mode:** leave `config.js` empty and the app keeps everything on the device, like before.
  Data from local mode isn't copied to the server when you turn sync on.
- **Testing on this computer (optional):** with Docker Desktop running,
  `npx supabase start` runs a private copy of the whole backend locally using the files in `supabase/`.
