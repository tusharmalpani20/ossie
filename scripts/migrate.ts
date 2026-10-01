import { connectDatabase, migrate } from "../apps/portal/server/database";
const db = connectDatabase();
try {
  await migrate(db);
  console.log("Entry database migration complete.");
} finally {
  await db.close();
}
