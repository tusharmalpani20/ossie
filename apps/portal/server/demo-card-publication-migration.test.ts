import { expect, test } from 'bun:test';
import { SQL } from 'bun';

test('forward card media bound preserves existing rows and rejects invalid counts', async () => {
  if (!Bun.env.DATABASE_URL) throw new Error('Run with --env-file=.env.local.');
  const db = new SQL(Bun.env.DATABASE_URL);
  const schema = `ossie_card_media_migration_${crypto.randomUUID().replaceAll('-', '')}`;
  try {
    await db.begin(async tx => {
      await tx.unsafe(`CREATE SCHEMA ${schema}`);
      await tx.unsafe(`SET LOCAL search_path TO ${schema}, public`);
      // This focused DDL fixture isolates the count bound from immutable-row
      // triggers. The full card suite separately exercises actual Publish.
      await tx`CREATE TABLE demo_publications (
        id integer PRIMARY KEY, canonical_text text NOT NULL,
        screen_count integer NOT NULL CHECK(screen_count > 0),
        media_count integer NOT NULL,
        CONSTRAINT demo_publications_media_count_check
          CHECK(media_count > 0 AND media_count <= screen_count + 1)
      )`;
      await tx`INSERT INTO demo_publications VALUES
        (1, 'existing screenshot source', 1, 1),
        (2, 'existing screenshot and distinct cover', 1, 2)`;
      const before = await tx`SELECT * FROM demo_publications ORDER BY id`;
      await tx.unsafe(await Bun.file(new URL('./migrations/070-demo-card-publication-media-count.sql', import.meta.url)).text());
      expect(await tx`SELECT * FROM demo_publications ORDER BY id`).toEqual(before);
      await tx`INSERT INTO demo_publications VALUES(3, 'card-only source', 2, 0)`;
      expect((await tx`SELECT media_count FROM demo_publications WHERE id=3`)[0].media_count).toBe(0);
      for (const count of [-1, 3]) {
        await expect(tx.savepoint(async sp => {
          await sp`INSERT INTO demo_publications VALUES(4, 'invalid source', 1, ${count})`;
        })).rejects.toThrow('violates check constraint "demo_publications_media_count_check"');
      }
      expect(await tx`SELECT * FROM demo_publications WHERE id < 3 ORDER BY id`).toEqual(before);
      await tx.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    });
  } finally {
    // The transaction rolls back schema creation too if any assertion fails.
    await db.close();
  }
});
