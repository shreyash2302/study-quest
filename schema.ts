import { integer, jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

export const hunterProfiles = pgTable("hunter_profiles", {
  id: uuid().primaryKey(),
  state: jsonb().notNull(),
  revision: integer().notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
