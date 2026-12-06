# Putting Matjari online with Vercel and Neon

This guide puts Matjari on the internet without running anything on your own computer. Everything
happens in three websites: GitHub (where the code is), Neon (the database) and Vercel (which runs
the app).

You start with a **quick preview** on a free Vercel address such as `matjari-preview.vercel.app`.
In preview mode the whole platform lives on that one address:

| Address                                          | What it is                       |
| ------------------------------------------------ | -------------------------------- |
| `https://matjari-preview.vercel.app/`            | The public home page             |
| `https://matjari-preview.vercel.app/_dashboard/signup` | Merchants sign up here     |
| `https://matjari-preview.vercel.app/_dashboard`  | The merchant dashboard           |
| `https://matjari-preview.vercel.app/_admin/login` | The platform admin              |
| `https://matjari-preview.vercel.app/_s/{slug}`   | A store, e.g. `/_s/shoes-ali`    |

The preview address is for testing. Don't run real stores on it for long: every section shares one
address, so all stores and both sign-in areas live under the same site. Later, when you buy a domain, you switch to real addresses (`my.example.com`, `admin.example.com`,
`shoes-ali.example.com`); see [Switching to a real domain](#switching-to-a-real-domain).

> Vercel's free **Hobby** plan is meant for personal, non-commercial projects. It is fine for a
> preview; move to the Pro plan before the platform is used commercially.

## 1. Create the database on Neon

1. Go to <https://neon.tech> and sign up (signing in with GitHub is easiest).
2. Click **New project**. Name it `matjari`, pick the latest PostgreSQL version, and as region choose
   **AWS Europe Central 1 (Frankfurt)**. Click **Create project**.
3. On the project page click **Connect**. A box shows a connection string starting with
   `postgresql://`.
4. Make sure **Connection pooling** is switched **on**. Copy the string and keep it in a note: this is
   your **pooled** string (its host contains `-pooler`). It becomes `DATABASE_URL`.
5. Switch **Connection pooling** **off**. Copy the string again: this is your **direct** string (no
   `-pooler` in it). It becomes `DIRECT_URL`.

Keep both strings private: they contain the database password.

## 2. Prepare the other values

Collect these in your note before going to Vercel:

- **Project name**: the name you will give the project on Vercel, e.g. `matjari-preview`. Your free
  address will be `matjari-preview.vercel.app` (if the name is free).
- **Admin email**: the email you will use to sign in to the admin site.
- **Admin password**: at least 8 characters, and not `change-me-please`. You will be asked to choose a
  new one the first time you sign in.
- **Audit salt**: a long random text, at least 32 characters. Use the password generator of your
  password manager (Bitwarden, 1Password, iCloud Keychain, Google Password Manager...) and let it make
  a 40-character password of letters and numbers only. Never change it later: the app uses it to
  store visitors' IP addresses in scrambled form, and a new salt breaks that history.

## 3. Import the project on Vercel

1. Go to <https://vercel.com> and sign up with **Continue with GitHub**. Allow Vercel to see the
   GitHub repository that holds Matjari.
2. Click **Add New...** → **Project**.
3. Find the Matjari repository in the list and click **Import**.
4. **Project Name**: type the name from step 2 (e.g. `matjari-preview`).
5. **Framework Preset** should already say **Next.js**. Leave **Root Directory**, **Build Command**
   and **Output Directory** as they are. (Matjari has a `vercel-build` script that Vercel runs
   automatically. For the live (Production) site it prepares the database tables, adds the starting
   data and the admin account, then builds the app. Preview builds of other branches only build the
   app and never touch the database.) Matjari also ships a `vercel.json` that runs the app in
   Frankfurt (`fra1`), next to the Neon database, instead of Vercel's default region in Washington.
6. Open **Environment Variables** and add each of the following (name on the left, value on the
   right). Click **Add** after each one.

| Name                  | Value                                                                 |
| --------------------- | --------------------------------------------------------------------- |
| `DATABASE_URL`        | The Neon **pooled** string (with `-pooler`)                           |
| `DIRECT_URL`          | The Neon **direct** string (without `-pooler`)                        |
| `ROOT_DOMAIN`         | Your Vercel address **without** `https://`, e.g. `matjari-preview.vercel.app` |
| `PREVIEW_PATH_ROUTING`| `true`                                                                |
| `SEED_ADMIN_EMAIL`    | Your admin email                                                      |
| `SEED_ADMIN_PASSWORD` | Your admin password (8+ characters, not `change-me-please`)           |
| `AUDIT_SALT`          | Your 32+ character random text                                        |
| `TRUSTED_PROXY_HOPS`  | `1`                                                                   |

   `TRUSTED_PROXY_HOPS=1` is right for Vercel: Vercel replaces the `X-Forwarded-For` header with the
   visitor's real IP address, so the app trusts exactly that one entry.

7. Click **Deploy** and wait for the confetti (a few minutes).
8. Click **Continue to Dashboard**. Under **Domains** you see the real address Vercel gave the project.
   If it is **not** exactly what you typed for `ROOT_DOMAIN` (for example because the name was taken
   and Vercel added letters), fix `ROOT_DOMAIN` as described in the next section.
9. **Keep the database for the live site only.** Variables added during import apply to every
   environment (Production, Preview and Development), so a test build of another branch would use
   your real database. Open **Settings** → **Environment Variables** and, for each of `DATABASE_URL`,
   `DIRECT_URL`, `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`: click **⋯** → **Edit**, untick
   **Preview** and **Development** so only **Production** stays ticked, and **Save**. If you ever want
   working preview deployments, give them their own database: create a separate Neon branch and add
   its strings as Preview-only variables. Never point them at the production database.

## 4. Changing a variable (for example ROOT_DOMAIN) and redeploying

A change to a variable takes effect on the next deployment, not on the running site, so redeploy
after every change:

1. Open the project on Vercel → **Settings** → **Environment Variables**.
2. Find the variable, click the **⋯** menu next to it → **Edit**, paste the new value, **Save**.
3. Go to **Deployments**, click the **⋯** menu on the top (newest) deployment → **Redeploy** →
   **Redeploy**.

## 5. Try it

- Home page: `https://<your address>/`
- Create a merchant account: `https://<your address>/_dashboard/signup`, then fill in the store request.
- Admin: `https://<your address>/_admin/login` with your admin email and password. You are asked to
  choose a new password, then you can approve the store request under **Store requests**.
- The approved store: `https://<your address>/_s/<store link>`.

You can be signed in to the admin site and a merchant dashboard at the same time in one browser.

Redeploying is safe: the database tables are only updated, never wiped, and the starting data and
admin account are only added if missing (an existing admin keeps their current password).

Use the main address shown under **Domains**. The extra addresses Vercel creates for each
deployment or branch do not match `ROOT_DOMAIN` and only show the home page.

## 6. Image storage (Vercel Blob)

Store logos, covers and (later) product photos are kept in a Vercel Blob store. No card is needed on
the Hobby plan.

1. In the project, open **Infrastructure → Storage → Blob** (or search "Blob") → **Create Blob Store**.
2. **Name** `matjari-images`, **Region** Frankfurt (fra1), **Access** **Public**, tick **Add a
   read-write token env var to this connection**, then **Create** and connect it to the project.
3. Vercel adds `BLOB_READ_WRITE_TOKEN` (and `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY`). In
   **Settings → Environment Variables** use **⋯ → Manage Blob Connection** to keep them on
   **Production** only.
4. After the next deployment, open the admin site → overview → **Test image storage**. It should say
   "Storage works (vercel-blob)".

## Switching to a real domain

When you are ready for real addresses such as `my.example.com` and `shoes-ali.example.com`:

1. **Buy the domain** at a registrar such as Namecheap (<https://www.namecheap.com>) or Porkbun
   (<https://porkbun.com>).
2. **Add it to Vercel**: project → **Settings** → **Domains** → **Add**. Add `example.com`, then add
   `*.example.com` (the star covers `my.`, `admin.` and every store address).
3. Vercel will say that a wildcard domain needs **Vercel nameservers** and show two names, usually
   `ns1.vercel-dns.com` and `ns2.vercel-dns.com`. At your registrar open the domain's settings, find
   **Nameservers**, choose **Custom DNS** (Namecheap) or **Edit nameservers** (Porkbun), and enter those
   two names. It can take from minutes to a few hours until Vercel shows the domains as **Valid**.
4. In **Settings** → **Environment Variables** set `ROOT_DOMAIN` to `example.com` (no `https://`, no
   `www`) and `PREVIEW_PATH_ROUTING` to `false`.
5. **Redeploy** (see section 4).

The sections then live at:

- `https://example.com` — home page
- `https://my.example.com` — merchant dashboard (sign up at `/signup`)
- `https://admin.example.com` — admin
- `https://{slug}.example.com` — each store

Everyone has to sign in again once after the switch, because sign-ins belong to the old address.

## Things to know

- The signup rate limit is kept in memory per server instance. Vercel may run several instances, so
  the limit is looser than on a single server until it is moved to the database or Redis.
- If a build fails at the database step, check that `DIRECT_URL` is the string **without** `-pooler`
  and `DATABASE_URL` the one **with** `-pooler`, then redeploy.
- If the build says `SEED_ADMIN_PASSWORD is still the .env.example value`, choose a real password.
