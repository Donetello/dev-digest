# Components, logic and state

Rules marked **(default)** are this skill's own synthesis; an existing project convention overrides them. Sources are in [../README.md](../README.md).

## Contents

- When to split a component
- Composition patterns
- Where logic lives
- Worked example
- State ownership
- Client API layer
- Patterns no longer recommended

## When to split a component

Two compatible positions exist: design the initial hierarchy from the UI and the data model (one component, one concern), and afterwards split only when there is a concrete problem. No source gives a numeric limit on lines or props, so never present one as a rule.

Split now, even without reuse:

| Trigger | Result |
|---|---|
| A nested `renderItems()` inside a component | A real component with props |
| Mutually exclusive states (pending / error / empty / loaded) | Early returns with a shared layout, or one component per state; this also lets TypeScript narrow the data type |
| Boolean props selecting a mode | Variant components |
| A long props list | Usually two responsibilities; find the seam |
| A prop travelling through layers that ignore it | `children` / slot, then context |
| An effect with real logic | A use-case-named custom hook |

Do not split when the pieces would have one consumer, share most of their state, and need props drilled back and forth. That trades one readable file for prop plumbing.

## Composition patterns

Preference order:

1. **Plain props.**
2. **`children` and slots.** Pass JSX rather than data plus flags describing how to render it.
3. **Compound components** sharing state through context, for widgets with several coordinated parts (tabs, menus).
4. **Explicit variants** instead of mode booleans. Each boolean doubles the number of states a component can be in.

```tsx
// Avoid: one component, many modes
<Composer isThread isEditing={false} isForwarding />

// Prefer: variants composed from shared parts
<ThreadComposer />
<EditMessageComposer />
<ForwardMessageComposer />
```

Caveat: do not invert control for a single use case. The target is flags that change what is rendered, not `disabled` on a leaf.

In Next.js, compound components with static members (`Menu.Item`) break across the server/client boundary; export the parts as named exports instead.

## Where logic lives

Three tiers that the sources agree on:

1. **Component:** renders and wires events. It stays pure; side effects belong in event handlers, and `useEffect` is the last resort.
2. **Custom hook:** React-bound state and effects, named for the use case (`useOnlineStatus`, `useChatRoom`). Avoid lifecycle wrappers such as `useMount`.
3. **Plain TypeScript:** domain rules, calculations, data mapping. No React import, so it is testable without rendering and reusable on the server.

Hook or function?

- Calls a hook: it is a hook.
- Calls no hooks: it is a function. Remove the `use` prefix.
- Derivable from props or state: compute it during render. No state, no effect.
- Do not extract a hook for trivial duplication (a single `useState`).

How far to layer: authors who advocate presentation / domain / data layers, or clean architecture with use cases and adapters, also say full layering is not a default and is excessive for small apps. The minimum worth keeping **(default)**: domain rules in plain functions, and one place that maps backend data to the shapes the UI uses, so a backend format change touches one file.

## Worked example

Before: a component that fetches in an effect, stores a derived total in state, uses a fake hook and switches on booleans.

```tsx
function useFormatPrice() {                      // calls no hooks
  return (cents: number) => `${cents / 100} UAH`;
}

export default function OrderSummary({ orderId, isCompact, isPrint }: Props) {
  const [order, setOrder] = useState<Order | null>(null);
  const [total, setTotal] = useState(0);
  useEffect(() => { fetch(`/orders/${orderId}`).then(r => r.json()).then(setOrder); }, [orderId]);
  useEffect(() => { if (order) setTotal(calc(order)); }, [order]);   // derived state in an effect
  // ...branches on isCompact / isPrint throughout
}
```

After, placed by the ladder (file casing follows the project):

```
order-summary/
  order-summary.tsx          view: receives an Order, renders it
  order-summary-print.tsx    explicit variant
  order-item-row.tsx         former renderItems()
  status-badge.tsx           badge plus its STATUS_META map (one consumer, so the same file)
  pricing.ts                 calculateTotals(order): pure domain rule, unit-tested
  pricing.test.ts
../../api/get-order.ts       fetcher + query options (the feature's API layer)
../../../../utils/format/price.ts   formatPrice(): generic, only if another feature also needs it
```

```ts
// pricing.ts - no React
export function calculateTotals(order: Order): Totals { /* discount and shipping rules */ }
```

```tsx
// order-summary.tsx
export function OrderSummary({ order }: { order: Order }) {
  const totals = calculateTotals(order);          // derived during render
  return (/* JSX */);
}
```

The magic numbers in the pricing rule become named constants at the top of `pricing.ts`. Create only the variants that are actually rendered somewhere. `formatPrice` stays in the feature until a second feature needs it.

## State ownership

- Keep state minimal; derive the rest during render.
- State lives in the closest common owner of the components that need it; widen the scope only when a new consumer requires it.
- Categories to keep apart: component state, application state, server cache, form state, URL state.
- Server data is a cache managed by a query library, not client state copied into `useState` or a global store.
- Context: sources differ. react.dev lists state (reducer plus context) as a valid use; others reserve context for dependency injection of stable values. **(default)** Use context for stable instances, services and rarely-changing values; reach for a store or the query cache for frequently changing shared state.

## Client API layer

For apps that talk to a backend over HTTP from the browser:

- One configured client instance (`lib/api-client`), never raw `fetch` scattered in components.
- Typed fetcher functions and query definitions colocated per feature (`features/<feature>/api/`), or in the project's single API module if it has one.
- Query keys live beside the queries they identify.
- With TanStack Query v5, a `queryOptions` factory per feature is preferred by its maintainer over a custom hook per request; older guidance (one hook per request) is still common. Follow the project's existing pattern.
- Map backend shapes to UI shapes in this layer, not in components.

## Patterns no longer recommended

| Pattern | Status |
|---|---|
| Higher-order components for logic reuse | Replaced by hooks |
| Render props for logic reuse | Replaced by hooks; still fine when a parent must hand data to a child renderer |
| Mandatory container / presentational split | Its author no longer recommends it as a rule; pure view components fed by a hook remain a good shape |
| `forwardRef` in new code | Unnecessary in React 19, where `ref` is a regular prop |
| Class-era style-guide rules | Check the date before applying |
