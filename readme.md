# Study Quest

A lecture planner with a Solo Leveling-inspired Hunter System. Mark lectures as watched to earn XP, claim the daily quest reward, and spend the stat points you earn as you level up.

Profiles are saved in Netlify Database and linked to the current browser. Use **Hunter Progress** to download or restore a backup. Existing Study Quest progress is imported on the first visit when it is available on the same site address.

Netlify serves `public/` and applies the database migration when it creates a deploy. For local development, run `netlify dev --port 8889` and apply the migrations to the local database.
