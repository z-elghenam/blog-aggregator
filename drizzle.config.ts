import { defineConfig } from "drizzle-kit";
import fs from "fs";
import os from "os";
import path from "path";

function getConnectionString(): string {
  const configPath = path.join(os.homedir(), ".gatorconfig.json");
  const configContent = fs.readFileSync(configPath, "utf-8");
  const config = JSON.parse(configContent);
  return config.db_url;
}

export default defineConfig({
  schema: "src/lib/db/schema.ts",
  out: "src/lib/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: getConnectionString(),
  },
});
