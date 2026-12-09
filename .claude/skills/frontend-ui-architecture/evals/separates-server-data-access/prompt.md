---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Починаю новий проєкт на Next.js (App Router, остання версія, TypeScript, Prisma + Postgres, сесії через cookie). Попередній розробник накидав сторінку профілю ось так, і мені це не подобається, але я не можу сформулювати, що саме не так:

```tsx
// app/profile/page.tsx
'use client';
import { useEffect, useState } from 'react';
import { formatDate, hashPassword, slugify } from '@/utils';

export default function ProfilePage() {
  const [user, setUser] = useState<any>(null);
  useEffect(() => { fetch('/api/profile').then((r) => r.json()).then(setUser); }, []);
  async function save(formData: FormData) {
    await fetch('/api/profile', { method: 'POST', body: JSON.stringify(Object.fromEntries(formData)) });
  }
  if (!user) return null;
  return (
    <form action={save}>
      <h1>{user.name}</h1>
      <p>З нами з {formatDate(user.createdAt)}</p>
      <input name="name" defaultValue={user.name} />
      <input name="bio" defaultValue={user.bio} />
      <button>Зберегти</button>
    </form>
  );
}

// app/api/profile/route.ts
import { prisma } from '@/utils';
import { cookies } from 'next/headers';
export async function GET() {
  const id = (await cookies()).get('uid')?.value;
  return Response.json(await prisma.user.findUnique({ where: { id } }));
}
export async function POST(req: Request) {
  const body = await req.json();
  return Response.json(await prisma.user.update({ where: { id: body.id }, data: body }));
}
```

`@/utils` — це один файл `src/utils.ts` на 600 рядків, де лежить усе: prisma-клієнт, hashPassword, formatDate, slugify, константи.

Код проєкту поки не чіпай — його ще немає, є тільки цей шматок. Скажи, що тут не так з погляду архітектури, і запропонуй правильну структуру: дерево файлів і код ключових файлів (сторінка, форма, читання й оновлення профілю).
