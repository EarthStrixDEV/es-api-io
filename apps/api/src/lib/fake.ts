import { Faker, en } from "@faker-js/faker";
import { mulberry32 } from "./sim";

/** English locale only: importing the default faker pulls every locale into the bundle. */
const faker = new Faker({ locale: [en] });

export const DEFAULT_DATA_SEED = 1;
export const MAX_USERS = 500;

export interface User {
  id: number;
  name: string;
  username: string;
  email: string;
  phone: string;
  avatar: string;
  company: string;
  address: { city: string; country: string; lat: number; lng: number };
  createdAt: string;
}

const FIRST = en.person!.first_name!.generic as string[];
const LAST = en.person!.last_name!.generic as string[];

/**
 * Name only, without seeding faker (faker.seed costs ~0.06 ms, too slow to run 500 times
 * inside the 10 ms CPU limit). Search uses this; makeUser uses it too so both agree.
 */
export function nameFor(id: number, seed = DEFAULT_DATA_SEED): { first: string; last: string } {
  const r = mulberry32(seed * 100_003 + id);
  return { first: FIRST[Math.floor(r() * FIRST.length)]!, last: LAST[Math.floor(r() * LAST.length)]! };
}

/** Search by name across all users; cheap enough to run on every request. */
export function searchUserIds(needle: string, seed = DEFAULT_DATA_SEED): number[] {
  const n = needle.toLowerCase();
  const ids: number[] = [];
  for (let id = 1; id <= MAX_USERS; id++) {
    const { first, last } = nameFor(id, seed);
    if (`${first} ${last}`.toLowerCase().includes(n)) ids.push(id);
  }
  return ids;
}

/** Same (seed, id) always gives the same user. */
export function makeUser(id: number, seed = DEFAULT_DATA_SEED): User {
  faker.seed(seed * 100_003 + id);
  const { first, last } = nameFor(id, seed);
  return {
    id,
    name: `${first} ${last}`,
    username: faker.internet.username({ firstName: first, lastName: last }).toLowerCase(),
    email: faker.internet.email({ firstName: first, lastName: last, provider: "example.com" }).toLowerCase(),
    phone: faker.phone.number({ style: "international" }),
    // /v1 prefix so the link resolves on this API (was a 404 without it).
    avatar: `/v1/image/128x128?seed=${id}`,
    company: faker.company.name(),
    address: {
      city: faker.location.city(),
      country: faker.location.country(),
      lat: faker.location.latitude({ precision: 4 }),
      lng: faker.location.longitude({ precision: 4 }),
    },
    createdAt: faker.date.past({ years: 3, refDate: "2026-12-01T00:00:00Z" }).toISOString(),
  };
}

export function listUsers(page: number, limit: number, seed = DEFAULT_DATA_SEED): User[] {
  const start = (page - 1) * limit + 1;
  const end = Math.min(start + limit - 1, MAX_USERS);
  const out: User[] = [];
  for (let id = start; id <= end; id++) out.push(makeUser(id, seed));
  return out;
}
