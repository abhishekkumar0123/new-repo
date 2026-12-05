# Abhishek Cybersecurity Portfolio

A Next.js, TypeScript, Tailwind, and Supabase portfolio with a private administrator CMS.

## Development

```bash
npm install
npm run dev
```

The local environment is configured in `.env.local`, which is ignored by Git. It contains only the Supabase project URL and publishable key.

Validate the module logic without a browser or network access:

```bash
npm run lint
npm run typecheck
npm run test:modules
npm run build
```

## Supabase authentication setup

1. Run all SQL migrations from `supabase/migrations/` in Supabase SQL Editor, in filename order.
2. In Supabase Authentication, create the account for `abhishekkumar.ak0123@gmail.com`.
3. Copy the created auth user UUID.
4. Run:

```sql
insert into public.admin_users (user_id, email, role)
values ('YOUR-AUTH-UUID', 'abhishekkumar.ak0123@gmail.com', 'admin')
on conflict (user_id) do update
set email = excluded.email, role = excluded.role;
```

The `admin_users` table has RLS and only its own authenticated administrator row can be read. CMS APIs and `/admin` routes require a valid session plus an `admin` row.

## Supabase URL configuration

In Supabase Auth → URL Configuration, add:

- `http://localhost:3000/auth/callback`
- `https://YOUR-DOMAIN/auth/callback`

Set Site URL to `http://localhost:3000` while developing, and to `https://YOUR-DOMAIN` after deployment. Supabase also supports custom redirect URLs in development and production.

## Password reset

Open `/admin/login`, select **Forgot password?**, and enter the administrator email. The recovery email redirects through `/auth/callback` to `/admin/reset-password`.

No public signup route is created. Never add the service-role key or password to browser code or environment files used by the browser.

## Supabase setup

1. Create a Supabase project.
2. Run `supabase/migrations/202611200001_initial_schema.sql` in the Supabase SQL editor.
3. Create an administrator in Supabase Authentication.
4. Add that user's UUID and email to `public.admin_users` with role `admin` or `editor`.
5. Copy the project URL and anon key into `.env.local`.

Only users present in `admin_users` may enter `/admin`. Ordinary authenticated Supabase users are not administrators.

The initial public content is placeholder or sample content where appropriate. It does not claim professional experience, certifications, or achievements.

## GitHub Pages static hosting

The site exports to `out/` with repository base path `/new-repo`. GitHub Actions builds pull requests and deploys pushes to `main` (and manual dispatch). Configure the repository as a GitHub Pages source using GitHub Actions.

Set these as GitHub Actions Secrets (recommended) or repository Actions Variables:

- `NEXT_PUBLIC_SUPABASE_URL` — the Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — the Supabase publishable key or legacy anon key.

The workflow accepts Secrets first, then Actions Variables. Do not add a service-role key.

In Supabase Auth URL Configuration, add the GitHub Pages callback:

- `https://abhishekkumar0123.github.io/new-repo/auth/callback/`
- `https://abhishekkumar0123.github.io/new-repo/admin/reset-password/`

## Zero-Day & Exploit Tracker

`/zero-day-tracker` correlates CISA KEV, NVD, FIRST EPSS, GitHub advisories, Exploit-DB RSS, CISA advisories, and the existing security-news feeds in a defensive intelligence workspace. See [ZERO_DAY_TRACKER.md](./ZERO_DAY_TRACKER.md) for source evidence rules, proxy deployment, rate-limit handling, and limitations.

## Cloud Security Posture Analyzer

`/cloud-security` is an offline cloud configuration review workspace. It parses visitor-supplied JSON, applies deterministic heuristic rules, and tracks structured findings locally or in Supabase. It never authenticates to a cloud provider, performs a live scan, or changes a resource. See [CLOUD_SECURITY.md](./CLOUD_SECURITY.md) for detection coverage, safety limits, indicative framework caveats, and persistence details.

Apply `supabase/migrations/202612010001_cloud_security_posture.sql` to enable signed-in sync of structured findings and run summaries.

## Security Learning Hub

`/security-learning` is a self-directed study workspace with 11 paths, 44 lessons, 12 certification references, 43 original quiz questions, 8 simulated labs, and a study planner. It tracks self-reported progress locally or in Supabase; it does not award or verify certifications. See [SECURITY_LEARNING.md](./SECURITY_LEARNING.md) for catalog facts, free-versus-paid boundaries, lab safety, and sync limitations.

Apply `supabase/migrations/202612010002_security_learning_hub.sql` to enable signed-in progress sync.

## Experimental 3D Laboratories

- `/physics-lab` provides a Three.js real-time custom physics playground with gravity, magnetic sources, particle instancing, spring-like soft bodies, destruction/reassembly, force fields, drag manipulation, collision response, presets, and live controls.
- `/shader-studio` provides eight procedural WebGL shader experiments, live parameter controls, presets, mouse/touch interaction, quality modes, reduced-motion handling, fullscreen, randomization, and exportable JSON configuration.

These routes use browser GPU resources only while mounted and dispose Three.js renderers and materials during unmount. Physics uses a maintainable custom real-time engine in the project rather than introducing an additional physics package. Shader JSON export is configuration-only; editable GLSL source is not claimed by the interface.

Validation performed: `npm run typecheck`, `npm run lint`, `npm run build`, static route response checks, and static export generation for `/physics-lab/` and `/shader-studio/`.

## Static hosting limitations

- Contact submissions run directly through Supabase RLS. Server-side IP rate limiting is unavailable; the form uses honeypot protection and a browser session throttle. For stronger abuse protection, configure Supabase CAPTCHA, database quotas, or a third-party form protection service.
- Project and writeup detail entries are loaded by slug in static browser pages, so new CMS entries do not require a GitHub Pages rebuild.
- Apply all SQL migrations, including `202611200006_reconcile_admin_authorization.sql`, in the Supabase SQL editor.
- Configure the public URL allowlists in Supabase Auth for local and production callback URLs.
- The media bucket must allow public reads and restrict authenticated writes to the `is_admin()` RLS policy. Migration `005` configures bucket MIME and size limits.
- Apply `202611200007_admin_email_authorization.sql` to reconcile permanent administrator email authorization in Supabase.

## Website-wide Liquid & Particle Engine

The shared interaction system is mounted in the root layout and applies to existing pages without creating standalone demos:

- Reusable liquid/magnetic behavior for navigation, buttons, cards, and cursor-reactive surfaces.
- Live motion controls for deformation, elasticity, animation speed, distortion, sensitivity, and particle repulsion.
- Global canvas particle network with attraction, repulsion, connections, trails, procedural wave motion, scroll reactions, adaptive density, and reduced-motion fallback.
- Existing scroll reveals, premium card tilt, active navigation, and cursor effects remain connected to the shared visual system.

### Completed

- Global particle and liquid engines mounted across the static website.
- Magnetic buttons/navigation and morphing premium cards.
- Scroll depth variables, reveal transitions, and cursor-reactive ambient geometry.
- Live interaction configuration panel.
- Particle repulsion, wave propagation, trails, and scroll movement.
- Mobile/reduced-motion fallbacks and renderer cleanup.

### Partially completed

- Page-specific particle formations remain mostly supplied by the existing global canvas; dedicated CVE, SOC, threat, and writeup relationship layouts can receive targeted formations in future refinements.
- Liquid behavior is automatic for existing `[data-magnetic]`, `[data-liquid]`, and `[data-premium-card]` elements, but highly custom components may require explicit attributes for complete coverage.

### Validation scope

Run `npm run typecheck`, `npm run lint`, and `npm run build`. Browser interaction testing should verify pointer movement, slider values, navigation, card hover/press states, mobile coarse-pointer behavior, and WebGL routes separately.
