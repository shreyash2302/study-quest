import { randomUUID } from "node:crypto";
import type { Config, Context } from "@netlify/functions";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { hunterProfiles } from "../../db/schema.js";
import { validProfile } from "../../public/state.mjs";

const COOKIE = "study_quest_hunter";
const MAX_BYTES = 1024 * 1024;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export default async function handler(request: Request, context: Context) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return reply({ error: "Same-site requests only." }, 403);
  }

  const cookie = context.cookies.get(COOKIE);
  const id = cookie && UUID.test(cookie) ? cookie : null;

  try {
    if (request.method === "GET") {
      if (!id) {
        context.cookies.set({
          name: COOKIE,
          value: randomUUID(),
          path: "/api/hunter",
          httpOnly: true,
          sameSite: "strict",
          secure: context.url.protocol === "https:",
          maxAge: 60 * 60 * 24 * 365,
        });
        return reply({ state: null, revision: 0 });
      }

      const [profile] = await db.select({ state: hunterProfiles.state, revision: hunterProfiles.revision })
        .from(hunterProfiles).where(eq(hunterProfiles.id, id));
      return reply(profile ?? { state: null, revision: 0 });
    }

    if (request.method !== "PUT") return reply({ error: "Method not allowed." }, 405);
    if (!id) return reply({ error: "Open the dashboard before saving." }, 428);

    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return reply({ error: "Send a JSON profile." }, 415);
    }

    const body = await request.text();
    if (Buffer.byteLength(body) > MAX_BYTES) return reply({ error: "Profile is too large." }, 413);

    let payload;
    try {
      payload = JSON.parse(body);
    } catch {
      return reply({ error: "Invalid JSON." }, 400);
    }

    const { state, revision } = payload ?? {};
    if (!validProfile(state) || !Number.isSafeInteger(revision) || revision < 0) {
      return reply({ error: "Invalid Hunter profile." }, 400);
    }

    const [saved] = revision === 0
      ? await db.insert(hunterProfiles).values({ id, state }).onConflictDoNothing()
        .returning({ revision: hunterProfiles.revision })
      : await db.update(hunterProfiles)
        .set({ state, revision: sql`${hunterProfiles.revision} + 1`, updatedAt: new Date() })
        .where(and(eq(hunterProfiles.id, id), eq(hunterProfiles.revision, revision)))
        .returning({ revision: hunterProfiles.revision });

    return saved ? reply(saved) : reply({ error: "Progress changed in another tab." }, 409);
  } catch {
    return reply({ error: "Progress storage is temporarily unavailable." }, 503);
  }
}

export const config: Config = { path: "/api/hunter" };
