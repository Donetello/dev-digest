# Worked example — a `notes` module

Feature: free-text notes on a pull request; at most 50 per PR; workspace-scoped. Every file of the module, in the order
you write them (inward-out). Illustrative — `notes` is not in the codebase.

## 1. `modules/notes/domain.ts` — domain

```ts
/** A note as the business sees it. No table columns, no HTTP field names. */
export interface Note {
  id: string;
  prId: string;
  text: string;
  createdBy: string | null;
  createdAt: Date;
}

export interface NewNote {
  text: string;
  createdBy: string | null;
}

export const MAX_NOTES_PER_PULL = 50;
export const MAX_NOTE_LENGTH = 2000;

/** The rule lives here, as a pure function, so it is testable without any double. */
export function canAddNote(existingCount: number): boolean {
  return existingCount < MAX_NOTES_PER_PULL;
}
```

## 2. `modules/notes/ports.ts` — application (interfaces)

```ts
import type { NewNote, Note } from './domain.js';

/** What a use case may do while the pull request row is locked (one transaction). */
export interface LockedPullNotes {
  count(): Promise<number>;
  insert(note: NewNote): Promise<Note>;
}

/** The persistence the service needs. Speaks domain types only. */
export interface NotesRepo {
  pullExists(workspaceId: string, prId: string): Promise<boolean>;
  listForPull(workspaceId: string, prId: string): Promise<Note[]>;
  /**
   * Runs `fn` in a transaction holding a lock on the pull request. Resolves to
   * undefined, without calling `fn`, when the PR is not in this workspace.
   * The service decides WHAT happens in the transaction; the repository knows HOW.
   */
  withLockedPull<T>(
    workspaceId: string,
    prId: string,
    fn: (notes: LockedPullNotes) => Promise<T>,
  ): Promise<T | undefined>;
  deleteById(workspaceId: string, id: string): Promise<boolean>;
}

/** Narrow logger — the service does not import fastify for a type. */
export interface Log {
  warn(obj: unknown, msg?: string): void;
}

/** Exactly what NotesService needs. The Container satisfies it structurally. */
export interface NotesDeps {
  notes: NotesRepo;
}
```

## 3. `modules/notes/service.ts` — application (use cases)

```ts
import { AppError, NotFoundError } from '../../platform/errors.js';
import { canAddNote, MAX_NOTES_PER_PULL, type Note } from './domain.js';
import type { Log, NotesDeps } from './ports.js';

export class NotesService {
  constructor(
    private deps: NotesDeps,
    private log?: Log,
  ) {}

  async list(workspaceId: string, prId: string): Promise<Note[]> {
    if (!(await this.deps.notes.pullExists(workspaceId, prId))) {
      throw new NotFoundError('Pull request not found');
    }
    return this.deps.notes.listForPull(workspaceId, prId);
  }

  async create(workspaceId: string, prId: string, text: string, userId?: string): Promise<Note> {
    const note = await this.deps.notes.withLockedPull(workspaceId, prId, async (notes) => {
      if (!canAddNote(await notes.count())) {
        throw new AppError('note_limit_reached', `At most ${MAX_NOTES_PER_PULL} notes per pull request.`, 409);
      }
      return notes.insert({ text, createdBy: userId ?? null });
    });
    if (!note) throw new NotFoundError('Pull request not found');
    return note;
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    if (!(await this.deps.notes.deleteById(workspaceId, id))) throw new NotFoundError('Note not found');
  }
}
```

No `Container`, no `Db`, no `fastify`, no `repository.js`, no DTO.

## 4. `modules/notes/repository.ts` — infrastructure

```ts
import { and, count, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { Note } from './domain.js';
import type { LockedPullNotes, NotesRepo } from './ports.js';

/** Row → domain. The row type never leaves this file. */
function toNote(row: typeof t.prNotes.$inferSelect): Note {
  return { id: row.id, prId: row.prId, text: row.text, createdBy: row.createdBy, createdAt: row.createdAt };
}

export class NotesRepository implements NotesRepo {
  constructor(private db: Db) {}

  async pullExists(workspaceId: string, prId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row !== undefined;
  }

  async listForPull(workspaceId: string, prId: string): Promise<Note[]> {
    const rows = await this.db
      .select()
      .from(t.prNotes)
      .where(and(eq(t.prNotes.workspaceId, workspaceId), eq(t.prNotes.prId, prId)))
      .orderBy(desc(t.prNotes.createdAt), desc(t.prNotes.id));
    return rows.map(toNote);
  }

  async withLockedPull<T>(
    workspaceId: string,
    prId: string,
    fn: (notes: LockedPullNotes) => Promise<T>,
  ): Promise<T | undefined> {
    return this.db.transaction(async (tx) => {
      const [pr] = await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)))
        .for('update');
      if (!pr) return undefined;
      return fn({
        count: async () => {
          const [row] = await tx.select({ n: count() }).from(t.prNotes).where(eq(t.prNotes.prId, prId));
          return row?.n ?? 0;
        },
        insert: async (note) => {
          const [row] = await tx
            .insert(t.prNotes)
            .values({ workspaceId, prId, text: note.text, createdBy: note.createdBy })
            .returning();
          return toNote(row!);
        },
      });
    });
  }

  async deleteById(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.prNotes)
      .where(and(eq(t.prNotes.workspaceId, workspaceId), eq(t.prNotes.id, id)))
      .returning({ id: t.prNotes.id });
    return rows.length > 0;
  }
}
```

The repository counts and inserts; it does **not** know the limit.

## 5. `src/container.ts` — composition root

```ts
import { NotesRepository } from './modules/notes/repository.js';
import type { NotesRepo } from './modules/notes/ports.js';

// in ContainerOverrides:
notes?: NotesRepo;

// in Container:
private _notes?: NotesRepo;

get notes(): NotesRepo {
  if (this.overrides.notes) return this.overrides.notes;
  return (this._notes ??= new NotesRepository(this.db));
}
```

The getter's type is the **port**; the class name appears only here.

## 6. `modules/notes/schemas.ts` — presentation

```ts
import { z } from 'zod';
import { MAX_NOTE_LENGTH, type Note } from './domain.js';

/** Parsed once at the edge: the service receives trimmed, bounded text. */
export const CreateNoteBody = z.object({ text: z.string().trim().min(1).max(MAX_NOTE_LENGTH) });

export const NoteDto = z.object({
  id: z.string().uuid(),
  pr_id: z.string().uuid(),
  text: z.string(),
  created_by: z.string().uuid().nullable(),
  created_at: z.string(),
});
export type NoteDto = z.infer<typeof NoteDto>;

export function toNoteDto(note: Note): NoteDto {
  return {
    id: note.id,
    pr_id: note.prId,
    text: note.text,
    created_by: note.createdBy,
    created_at: note.createdAt.toISOString(),
  };
}
```

## 7. `modules/notes/routes.ts` — presentation

```ts
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { CreateNoteBody, NoteDto, toNoteDto } from './schemas.js';
import { NotesService } from './service.js';

export default async function notesRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new NotesService(container, app.log); // container satisfies NotesDeps

  app.get(
    '/pulls/:id/notes',
    { schema: { params: IdParams, response: { 200: z.array(NoteDto) } } },
    async (req): Promise<NoteDto[]> => {
      const { workspaceId } = await getContext(container, req);
      return (await service.list(workspaceId, req.params.id)).map(toNoteDto);
    },
  );

  app.post(
    '/pulls/:id/notes',
    { schema: { params: IdParams, body: CreateNoteBody, response: { 201: NoteDto } } },
    async (req, reply): Promise<NoteDto> => {
      const { workspaceId, userId } = await getContext(container, req);
      const note = await service.create(workspaceId, req.params.id, req.body.text, userId);
      reply.status(201);
      return toNoteDto(note);
    },
  );

  app.delete('/notes/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    await service.delete(workspaceId, req.params.id);
    return { ok: true };
  });
}
```

Each handler: context → one service call → DTO. Register the plugin in `modules/index.ts`.

## 8. `test/notes-service.test.ts` — hermetic

```ts
import { describe, expect, it } from 'vitest';
import { canAddNote, MAX_NOTES_PER_PULL, type Note } from '../src/modules/notes/domain.js';
import type { NotesRepo } from '../src/modules/notes/ports.js';
import { NotesService } from '../src/modules/notes/service.js';

const WS = 'ws-1';
const PR = 'pr-1';

/** In-memory port. Built from domain types — no table rows, no Drizzle. */
function memoryNotes(): NotesRepo & { all: Note[] } {
  const all: Note[] = [];
  const pullExists = async (ws: string, pr: string) => ws === WS && pr === PR;
  return {
    all,
    pullExists,
    listForPull: async (_ws, pr) => all.filter((n) => n.prId === pr).reverse(),
    withLockedPull: async (ws, pr, fn) =>
      (await pullExists(ws, pr))
        ? fn({
            count: async () => all.filter((n) => n.prId === pr).length,
            insert: async (n) => {
              const note: Note = { id: `n${all.length + 1}`, prId: pr, createdAt: new Date(), ...n };
              all.push(note);
              return note;
            },
          })
        : undefined,
    deleteById: async (_ws, id) => {
      const i = all.findIndex((n) => n.id === id);
      if (i < 0) return false;
      all.splice(i, 1);
      return true;
    },
  };
}

describe('notes domain', () => {
  it('allows a note below the limit only', () => {
    expect(canAddNote(MAX_NOTES_PER_PULL - 1)).toBe(true);
    expect(canAddNote(MAX_NOTES_PER_PULL)).toBe(false);
  });
});

describe('NotesService', () => {
  it('rejects the note above the limit with 409 and stores nothing', async () => {
    const notes = memoryNotes();
    const service = new NotesService({ notes });
    for (let i = 0; i < MAX_NOTES_PER_PULL; i++) await service.create(WS, PR, `n${i}`);
    await expect(service.create(WS, PR, 'one too many')).rejects.toMatchObject({ statusCode: 409 });
    expect(notes.all).toHaveLength(MAX_NOTES_PER_PULL);
  });

  it('answers 404 for a pull request of another workspace', async () => {
    const service = new NotesService({ notes: memoryNotes() });
    await expect(service.list('other-ws', PR)).rejects.toThrow('Pull request not found');
  });
});
```

The real SQL (ordering, lock, cascade) is covered by a separate `notes.it.test.ts` against Postgres.
