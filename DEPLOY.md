# Putting the app online (Vercel + Supabase)

Allow about 30 minutes. Never paste the secret key, Swipe token or passwords into chats or emails.

## 1. Supabase: database and sign-in

1. Create an account at https://supabase.com and a **New project**. Choose the region **Mumbai
   (ap-south-1)** and save the database password in a safe place.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and click **Run**.
3. In the **Authentication** settings, turn **off** new user sign-ups.
4. Under **Authentication → Users**, choose **Add user → Create new user**. Enter your email and a
   strong password and tick **Auto confirm user**.
5. In the project's API settings, find the **Project URL**, the **publishable** (or "anon") key and
   the **secret** (or "service_role") key. You need them in step 2.

## 2. Vercel: the app

1. Create an account at https://vercel.com.
2. In Terminal, in this folder, run `npx vercel login`, then `npx vercel link` and accept the
   suggested answers to create a new project.
3. In the Vercel website, open the project's **Settings → Environment Variables** and add these for
   **Production**:

   | Name | Value |
   | --- | --- |
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_PUBLISHABLE_KEY` | publishable / anon key |
   | `SUPABASE_SECRET_KEY` | secret / service_role key (mark as sensitive) |
   | `ALLOWED_EMAILS` | the email you created in Supabase |
   | `SWIPE_API_KEY` | your Swipe token (mark as sensitive) |

4. Run `npx vercel --prod`. It prints the app's address.

Until every Supabase setting is present the site only shows "Setup is not finished"; it never opens
without a sign-in. After changing a setting, run `npx vercel --prod` again.

## 3. Go live

1. Open the address and sign in. A new database starts with the v6 opening figures.
2. **Activity & backup → Start fresh**, set the go-live date, then enter the real figures on **Update stock**.
3. Export a full backup every week and keep the file on your computer.

The copy on your computer has its own separate data. Once live, use only the online one.

## Adding a person later

Add the user in Supabase, add their email to `ALLOWED_EMAILS` (separated by commas), and redeploy.

## Swipe notifications: stock changes as soon as an invoice is made

1. Make up a long random secret (40 or more letters and numbers).
2. In Vercel, add it as `SWIPE_WEBHOOK_SECRET` (mark as sensitive) and redeploy.
3. In Swipe, open **Settings → Integrations → API & Webhooks** and add a webhook:
   - URL: `https://<your-project>.vercel.app/api/swipe/webhook`
   - Event: **document**
   - Secret: the same one as in Vercel

Without this, the app still checks Swipe once a day when it is opened. Each notification, check and
opened document uses Swipe's monthly API requests (100 a month without a Swipe API plan).
