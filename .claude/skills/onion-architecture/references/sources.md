# Sources

Every link answered HTTP 200 on 2026-12-07. Rationale for the rules in `SKILL.md`, grouped by topic.

## Onion Architecture — origin and overviews

- Jeffrey Palermo — The Onion Architecture: part 1 (the original definition) — https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/
- Jeffrey Palermo — The Onion Architecture: part 2 — https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/
- Jeffrey Palermo — the whole series, incl. part 4 "After Four Years" — https://jeffreypalermo.com/tag/onion-architecture
- Herberto Graça — Onion Architecture — https://herbertograca.com/2017/09/21/onion-architecture/
- Herberto Graça — DDD, Hexagonal, Onion, Clean, CQRS… How I put it all together — https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/
- Allegro Tech — Onion Architecture — https://blog.allegro.tech/2023/02/onion-architecture.html
- NDepend — Onion Architecture layers — https://blog.ndepend.com/onion-architecture-layers/
- Robert C. Martin — The Clean Architecture (the Dependency Rule) — https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html
- Alistair Cockburn — Hexagonal Architecture (ports and adapters) — https://alistair.cockburn.us/hexagonal-architecture/

## Domain model

- Martin Fowler — Anemic Domain Model — https://martinfowler.com/bliki/AnemicDomainModel.html
- Vladimir Khorikov — Domain model purity vs. completeness — https://enterprisecraftsmanship.com/posts/domain-model-purity-completeness/

## TypeScript / Node.js

- Remo Jansen — Implementing SOLID and the onion architecture in Node.js with TypeScript and InversifyJS — https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad
- Remo Jansen — Enforce clean architecture in your TypeScript projects with fresh-onion — https://dev.to/remojansen/enforce-clean-architecture-in-your-typescript-projects-with-fresh-onion-45pi
- Khalil Stemmler — Clean Node.js Architecture — https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/
- Sairyss — Domain-Driven Hexagon (reference repository) — https://github.com/Sairyss/domain-driven-hexagon

## Fastify (presentation ring)

- The hitchhiker's guide to plugins — https://fastify.dev/docs/latest/Guides/Plugins-Guide/
- Encapsulation — https://fastify.dev/docs/latest/Reference/Encapsulation/
- Decorators — https://fastify.dev/docs/latest/Reference/Decorators/
- `@fastify/awilix` — the ecosystem DI plugin, as a point of comparison for our container — https://github.com/fastify/fastify-awilix
- Snyk — Fastify plugins for backend Node.js API — https://snyk.io/blog/fastify-plugins-for-backend-node-js-api/

## Drizzle, repositories, transactions (infrastructure ring)

- Drizzle docs — Transactions — https://orm.drizzle.team/docs/transactions
- Martin Fowler — Repository — https://martinfowler.com/eaaCatalog/repository.html
- Sentry — Atomic repositories in Clean Architecture and TypeScript — https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript
- Transactions with DDD and Repository Pattern in TypeScript, part 2 (unit of work) — https://medium.com/@joaojbs199/transactions-with-ddd-and-repository-pattern-in-typescript-a-guide-to-good-implementation-part-2-da0af3e10901
- Repository pattern in NestJS with Drizzle ORM — https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae

## Zod and validation at the boundary

- Alexis King — Parse, don't validate — https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/
- Parse, don't validate in TypeScript: a practical tutorial — https://dev.to/paradane/parse-dont-validate-in-typescript-a-practical-tutorial-1ahc
- Validation at the Boundary — https://jagreehal.github.io/jagreehal-typescript-patterns/patterns/validation
- You may need an anti-corruption layer (DTO ⇄ domain mappers) — https://dev.to/jesterxl/you-may-need-an-anti-corruption-layer-52pm

## Dependency injection and the composition root

- Mark Seemann — Service Locator is an Anti-Pattern — https://blog.ploeh.dk/2010/02/03/ServiceLocatorisanAnti-Pattern
- Mark Seemann — Service Locator violates encapsulation — https://blog.ploeh.dk/2015/10/26/service-locator-violates-encapsulation/
- Mark Seemann — Composition Root location — https://blog.ploeh.dk/2019/06/17/composition-root-location/
- Counterpoint: Jimmy Bogard — Service Locator is not an Anti-Pattern — https://www.jimmybogard.com/service-locator-is-not-an-anti-pattern

## Enforcing boundaries with a tool

- dependency-cruiser — rules reference — https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md
- Atomic Object — Dependency Cruiser: restrict imports in JavaScript — https://spin.atomicobject.com/dependency-cruiser-imports/
- Avoid cross-module dependencies with dependency-cruiser — https://dev.to/jacobandrewsky/avoid-cross-module-dependencies-with-dependency-cruiser-3b0b
- Taking frontend architecture serious with dependency-cruiser — https://dev.to/rubenoostinga/taking-frontend-architecture-serious-with-dependency-cruiser-5fc2
- Validate dependencies according to Clean Architecture — https://medium.com/better-programming/validate-dependencies-according-to-clean-architecture-743077ea084c
