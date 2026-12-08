---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Ось компонент з нашого React-проєкту (TypeScript, TanStack Query вже підключений, папка компонента — `src/features/checkout/components/order-summary/`). Він розрісся, і його стало важко міняти. Відрефактор його архітектурно: скажи, на які файли розбити, що куди винести і як вони називатимуться, і покажи підсумковий код ключових файлів. Продуктивність не цікавить — тільки організація коду.

```tsx
import { useEffect, useState } from 'react';

function useFormatPrice() {
  return (cents: number, currency: string) =>
    new Intl.NumberFormat('uk-UA', { style: 'currency', currency }).format(cents / 100);
}

export default function OrderSummary({ orderId, isCompact, isEditable, isAdmin, isPrint }: {
  orderId: string; isCompact?: boolean; isEditable?: boolean; isAdmin?: boolean; isPrint?: boolean;
}) {
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [discount, setDiscount] = useState(0);
  const formatPrice = useFormatPrice();

  useEffect(() => {
    setLoading(true);
    fetch(`https://api.example.com/v2/orders/${orderId}`, { headers: { 'X-Api-Key': process.env.NEXT_PUBLIC_API_KEY! } })
      .then((r) => r.json())
      .then((data) => { setOrder(data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, [orderId]);

  useEffect(() => {
    if (!order) return;
    const subtotal = order.items.reduce((s: number, i: any) => s + i.price_cents * i.qty, 0);
    // знижка 10% від 5000 грн, 15% для VIP, але не більше 2000 грн
    let d = 0;
    if (subtotal >= 500000) d = subtotal * 0.1;
    if (order.customer.tier === 'vip') d = subtotal * 0.15;
    if (d > 200000) d = 200000;
    setDiscount(d);
    setTotal(subtotal - d + (subtotal - d < 100000 ? 9900 : 0));
  }, [order]);

  function renderItems() {
    return order.items.map((i: any) => (
      <li key={i.id} className={isCompact ? 'row row--compact' : 'row'}>
        <span>{i.title}</span>
        {!isCompact && <span>{i.qty} шт.</span>}
        <span>{formatPrice(i.price_cents * i.qty, order.currency)}</span>
        {isEditable && !isPrint && <button onClick={() => removeItem(i.id)}>Видалити</button>}
      </li>
    ));
  }

  async function removeItem(itemId: string) {
    await fetch(`https://api.example.com/v2/orders/${orderId}/items/${itemId}`, { method: 'DELETE' });
    setOrder({ ...order, items: order.items.filter((i: any) => i.id !== itemId) });
  }

  if (loading) return <p>Завантаження…</p>;
  if (error) return <p>Помилка: {error}</p>;
  if (!order.items.length) return <p>Кошик порожній</p>;

  return (
    <section className={isPrint ? 'summary summary--print' : 'summary'}>
      <h2>Замовлення №{order.number}</h2>
      <ul>{renderItems()}</ul>
      {discount > 0 && <p>Знижка: {formatPrice(discount, order.currency)}</p>}
      <p>Разом: {formatPrice(total, order.currency)}</p>
      {isAdmin && !isPrint && <a href={`/admin/orders/${orderId}`}>Відкрити в адмінці</a>}
      {['pending', 'paid', 'shipped'].includes(order.status) && !isPrint && <StatusBadge status={order.status} />}
    </section>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = { pending: 'gray', paid: 'green', shipped: 'blue' };
  const labels: Record<string, string> = { pending: 'Очікує', paid: 'Оплачено', shipped: 'Відправлено' };
  return <span style={{ color: colors[status] }}>{labels[status]}</span>;
}
```
