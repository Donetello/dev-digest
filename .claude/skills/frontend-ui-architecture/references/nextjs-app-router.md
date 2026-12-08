# Next.js App Router: structure and boundaries

Rules marked **(default)** are this skill's own synthesis; an existing project convention overrides them. Sources are in [../README.md](../README.md).

Version note: check the installed Next.js version before relying on any API name. From 16.2 the version-matched docs ship in `node_modules/next/dist/docs/`; read those (or the docs site for the installed major) for caching, request APIs and file conventions rather than recalling them. This file covers placement decisions, which are stable across versions.

## Contents

- Organizing `app/`
- Thin route files
- The server/client boundary
- Which data situation is this?
- Data access layer
- Server Actions
- Route Handlers
- Proxy / middleware
- Environment variables
- Unsettled questions

## Organizing `app/`

Next.js is explicitly unopinionated and documents three equally valid strategies. Pick the one the project already uses:

1. Project files outside `app/`; `app/` is routing only.
2. Shared folders at the top of `app/`.
3. Code split by feature or route, colocated inside route segments.

Framework facts that make colocation safe:

- A segment is publicly routable only if it contains `page` or `route`. Other files in the folder are not exposed.
- `_folder` (private folder) opts a folder and its children out of routing. Use it for route-private code: `_components/`, `_lib/`.
- `(folder)` (route group) organizes routes without affecting the URL and allows separate layouts.
- `src/` is optional and separates application code from root config files.

**(default)** for a new project: `src/`, a thin `app/` holding routing files, route-private UI in `_components/`, cross-route code in `features/` or shared folders.

```
src/
  app/
    (marketing)/page.tsx
    dashboard/
      page.tsx
      layout.tsx
      _components/revenue-chart.tsx     used only by this route
    profile/
      page.tsx
      actions.ts                        Server Actions for this route
      _components/profile-form.tsx      'use client' leaf
  components/                           shared UI
  features/<feature>/                   cross-route domain code
  data/  (or lib/dal/, server/)         server-only data access layer
  lib/                                  adapters
  config/env.ts
```

Rules:

- A route's `_components/` is private to that segment and its children. Another route that needs the same component is the second consumer: promote it.
- Nest `_components/` inside a component folder only for parts private to that component.
- Folder names such as `components`, `lib`, `ui` have no framework meaning. The official examples themselves use several different paths; do not treat an example path as a prescribed structure.

## Thin route files

`page.tsx` and `layout.tsx` do three things: resolve params, call data or feature functions, and compose components.

They do not contain ORM calls, `process.env` reads, large JSX trees or `'use client'`. No source names "fat page" as an anti-pattern; this is a **(default)** that follows from the boundary rules below.

Auth checks do not belong only in layouts: layouts do not re-render on navigation, so a check there can be skipped.

## The server/client boundary

Pages and layouts are Server Components by default.

- `'use client'` declares an entry point into the client module graph. Everything that file imports becomes part of the client bundle. Put it at the entry of an interactive subtree, as low as possible; child files do not need to repeat it.
- Two things cross the boundary: code through imports, data through props. Props must be serializable.
- Pass Server Components into Client Components as `children` or other props; a Client Component cannot import a Server Component.
- Pass only the fields the client needs (`likes={post.likes}`, not the whole `post`), because props are sent to the browser.
- A function prop that receives a Server Function should be named `action` or end in `Action`.
- Context providers are Client Components taking `children`; render them as deep in the tree as possible.
- Wrap third-party client-only components in a one-line `'use client'` file of your own.
- Server-only modules begin with `import 'server-only'`; importing one from client code is a build error. `import 'client-only'` marks browser-only modules.
- Compound components with static members (`Menu.Item`) do not survive the boundary; use named exports.
- Suffixes such as `*.client.tsx` / `*.server.tsx` are not an official convention. Use them only if the project already does.

Typical shape:

```tsx
// app/profile/page.tsx  (Server Component)
import { getProfile } from '@/data/profile';
import { ProfileForm } from './_components/profile-form';

export default async function ProfilePage() {
  const profile = await getProfile();            // DTO from the data layer
  return <ProfileForm name={profile.name} bio={profile.bio} />;
}
```

```tsx
// app/profile/_components/profile-form.tsx
'use client';
import { updateProfileAction } from '../actions';

export function ProfileForm({ name, bio }: { name: string; bio: string }) {
  return (
    <form action={updateProfileAction}>
      <input name="name" defaultValue={name} />
      <input name="bio" defaultValue={bio} />
      <button>Save</button>
    </form>
  );
}
```

The form needs `'use client'` only when it uses state or hooks (pending state, validation errors, controlled inputs). A form that only passes a Server Action to `action` can stay a Server Component.

## Which data situation is this?

Decide this first; it changes where data code lives.

| Situation | Where data code lives |
|---|---|
| Next.js talks to a database or internal services directly | Server-only data access layer (below) |
| Next.js is a frontend for a separate backend API, fetched on the server | Server-only API client module; same DTO and auth rules apply |
| Next.js is a client-rendered frontend for a separate backend API (query library in the browser) | One API module plus query hooks or query options; components never call `fetch` directly. A data access layer and Server Actions do not apply |

Next.js advises choosing one approach and not mixing them.

## Data access layer

Recommended by the Next.js docs for new projects that access data on the server.

- Lives in one place (`data/`, `lib/dal/`, `server/`) and every file starts with `import 'server-only'`.
- The only code that imports the database client or ORM and the only code that reads `process.env`. The database client itself lives here (`data/db.ts`), not in a general `lib/`.
- Each function verifies the session and authorization itself, then returns a minimal DTO: only the fields the caller may see, never the raw database row.
- Server Components call these functions directly.
- Cache tagging belongs with the data function; invalidation belongs in the action after the mutation.

```ts
// data/profile.ts
import 'server-only';
import { cache } from 'react';
import { db } from './db';
import { requireSession } from './session';

export const getProfile = cache(async () => {
  const session = await requireSession();
  const user = await db.user.findUnique({ where: { id: session.userId } });
  return { name: user.name, bio: user.bio, memberSince: user.createdAt };   // DTO
});

export async function updateProfile(input: { name: string; bio: string }) {
  const session = await requireSession();
  await db.user.update({ where: { id: session.userId }, data: input });
}
```

Heavier layering (controllers, use cases, repositories, a DI container) exists in community templates. **(default)** two layers, action -> data layer; add more only when the project already has them.

## Server Actions

- Every exported Server Action is a public endpoint reachable by a direct POST. Treat arguments as untrusted input.
- Validate input and check authentication, authorization and ownership inside the action or the data-layer function it calls. A page-level check does not protect the action. Never take the acting user's id from the request body.
- Keep actions thin: validate, call the data layer, revalidate, redirect.
- Server Functions are for mutations, not for reading data; the client runs them one at a time.
- Placement: no official source prescribes it. **(default)** a `"use server"` file beside its only consumer (`app/profile/actions.ts`), or in the feature's folder (`features/profile/actions.ts`) once several routes use it.

```ts
// app/profile/actions.ts
'use server';
import { revalidatePath } from 'next/cache';
import { updateProfile } from '@/data/profile';
import { profileSchema } from './schema';

export async function updateProfileAction(formData: FormData) {
  const input = profileSchema.parse(Object.fromEntries(formData));
  await updateProfile(input);                    // auth is checked inside
  revalidatePath('/profile');
}
```

## Route Handlers

Use `route.ts` for public HTTP endpoints, webhooks, non-UI responses (feeds, files) and data that client-side code must fetch. Do not have Server Components fetch the app's own Route Handlers; call the data function directly and skip the extra network hop. A Route Handler re-verifies auth like an action does and calls the same data layer.

## Proxy / middleware

`proxy.ts` (named `middleware.ts` before Next.js 16) sits at the project root or in `src/`, next to `app`. One per project. The docs call it a last resort.

Auth there is optimistic only (a cookie check for redirects); it is never the sole line of defence. Keep it thin and self-contained. The official docs are not fully consistent on whether it may import shared modules.

## Environment variables

- Read `process.env` in one validated module; with a data access layer, only that layer uses server variables.
- Only `NEXT_PUBLIC_`-prefixed variables reach the client. Never give a secret that prefix.
- A common shape is `env.ts` built with a schema, split into `env/server.ts` and `env/client.ts` when server variable names are sensitive.

## Unsettled questions

State these as choices, not as best practice:

- Where Server Actions live in a feature-based structure (no official position).
- Thin re-export `app/` (FSD style) versus colocation in segments (both officially allowed).
- Where cache invalidation is declared: in the action (official examples) or beside the queries (FSD guide). **(default)** tag constants beside the queries, the invalidation call in the action.
- Whether Next.js special files strictly require default exports was not confirmed from the API reference; follow the installed version's docs.
