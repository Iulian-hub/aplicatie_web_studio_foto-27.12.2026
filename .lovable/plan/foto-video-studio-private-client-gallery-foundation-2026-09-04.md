# FOTO-VIDEO STUDIO — Private Client Gallery (Foundation)

A real backend-backed gallery platform: you (admin) manage clients, events, albums and photos; clients open a private link and see only their own galleries. No mock data.

## Access model (from your answers)

- Clients get a **private link only** — no client accounts. Each client and album link carries a long random, unguessable token.
- Albums can optionally require a **password** before their photos load.
- **Thumbnails and previews are generated in your browser during upload** (originals uploaded untouched, plus a ~2000px preview and ~400px thumbnail). The grid never loads originals.
- **Photos first.** The database and storage layout already support video; video UI comes in a later round.

## Security model (explicit, non-negotiable)

- Clients have **no auth accounts**. Access is a cryptographically random token (32 bytes, base64url) generated server-side — never a UUID, slug, name, email, id, or timestamp. The database stores only a **SHA-256 hash** of the token; the raw token exists only in the link you copy. Tokens and album passwords are never logged.
- The client browser **never queries** `clients`, `events`, `albums`, `media`, or `favorites`. Every client-gallery request goes through a secure server-side function that: receives the token → validates the hash → resolves which client it belongs to → enforces the album password when set → returns only the minimum fields the view needs. Changing an id in the URL grants nothing, because ownership is derived from the token, not the URL.
- Album passwords are stored as a **bcrypt/argon hash**, verified server-side only, never returned to the browser. A correct password unlocks that one album via a short-lived, album-scoped signed grant.
- Storage bucket `media` stays **private**, with no public URLs and no anonymous storage RLS policy — objects cannot be listed or fetched without a server-issued signed URL. Grid receives **thumbnail** URLs only; the viewer receives **preview** URLs; an **original** signed URL is issued only on an explicit download request, and only when that album has downloads enabled.
- Service-role/secret keys are used exclusively inside server-side handlers and never reach browser JavaScript. RLS stays enabled on every table; admin operations run as the authenticated admin user under `has_role()`-based policies.
- Note on wording: on this stack the "Edge Functions" role is filled by TanStack **server functions / server routes** running server-side — same trust boundary, same guarantees, and the correct pattern here.

### Security tests run before the foundation is called done
Client A's token cannot open Client B's gallery; id-swapping in URLs (client, event, album) grants nothing; sequential/guessed URLs expose nothing; a wrong album password returns no media; a correct password unlocks only that album; signed URLs cannot be minted for unauthorized media; originals are never reachable from the grid; downloads-disabled albums refuse original URLs; admin endpoints reject unauthenticated callers; no secret key appears in the client bundle; storage objects cannot be enumerated anonymously.



## What gets built

### 1. Backend (Lovable Cloud)
Tables: `clients`, `events`, `albums`, `media`, `favorites`, `user_roles` (+ `has_role` function).
- Every table has RLS on and **no anonymous access at all**. Admins (role `admin`) get full access as the signed-in user.
- Client-link reads never touch the database from the browser. They go through server-side functions that validate the token (and album password) first and return only that client's rows.
- Storage: private bucket `media`, paths `client-id/event-id/album-id/{originals,previews,thumbnails}/`. No public URLs; the browser gets short-lived signed URLs issued server-side only after the token check passes.

### 2. Admin app (email + password login)
- `/login`, `/admin` dashboard with counts (clients, events, albums, media), recent events and recent uploads.
- `/admin/clients`, `/admin/clients/:id` — create/edit/delete/view a client and their events.
- `/admin/events/:id` — event details, date, cover, albums inside it.
- `/admin/albums/:id` — rename, delete, change cover, reorder, downloads on/off, album password, copy private client link, view favorites marked by the client.
- `/admin/upload` — drag-and-drop, multi-file, per-file progress, cancel, success/failure list, uploads keep running while you navigate.

### 3. Client gallery (no login)
- `/client/:clientSlug` — studio wordmark, client name, their events.
- `/client/:clientSlug/event/:eventSlug` — event title, date, album cards.
- `/client/:clientSlug/event/:eventSlug/album/:albumSlug` — responsive lazy-loaded thumbnail grid, password prompt when set.
- Fullscreen viewer: dark backdrop, large preview, prev/next, keyboard arrows on desktop, swipe on mobile, counter, favorite, download (only when the album allows it), close.
- Favorites persist in the database against that client.

### 4. Design
Minimalist editorial studio look — near-black and warm off-white, generous whitespace, restrained serif wordmark with a clean sans UI face, subtle fades and hover lifts, photos dominant. Client side ultra-minimal; admin side functional but uncluttered. Mobile: compact nav, big touch targets, full-bleed viewer.

## Technical notes

- Stack is React + TypeScript + Tailwind on TanStack Start (this project's router), with Lovable Cloud (Supabase) for auth, Postgres, and storage.
- Admin roles live in a separate `user_roles` table checked by a security-definer `has_role()` function — never a column on a profile.
- Client-facing reads/writes (gallery load, signed URLs, favorites) are **public server functions** that take the token, verify it server-side, and are the only path to that data. The browser never holds credentials beyond the public key, and the service key stays server-only.
- Album password is stored hashed; verification happens server-side and returns a short-lived signed grant.
- Upload pipeline: canvas-based downscale in the browser → three uploads per photo → one `media` row with dimensions and sort order. Queue is concurrency-limited and cancellable so hundreds of files behave.
- First admin: the first account you create is promoted to admin; further admins are granted from Settings.

## Not included

No AI features, face recognition, memories, search-by-content, social feeds, or payments. Video playback UI is deferred but the schema and storage layout allow for it.
