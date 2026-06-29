import fs from "fs";
import os from "os";
import path from "path";

export interface Config {
  dbUrl: string;
  currentUserName?: string;
}

function getConfigFilePath(): string {
  return path.join(os.homedir(), ".gatorconfig.json");
}

function validateConfig(rawConfig: any): Config {
  if (!rawConfig || typeof rawConfig !== "object") {
    throw new Error("Invalid config: expected an object");
  }
  if (!rawConfig.db_url || typeof rawConfig.db_url !== "string") {
    throw new Error("Invalid config: db_url must be a string");
  }
  return {
    dbUrl: rawConfig.db_url,
    currentUserName: rawConfig.current_user_name
  };
}

function writeConfig(cfg: Config): void {
  const filePath = getConfigFilePath();
  const jsonData = {
    db_url: cfg.dbUrl,
    current_user_name: cfg.currentUserName
  };
  fs.writeFileSync(filePath, JSON.stringify(jsonData, null, 2));
}

export function setUser(userName: string): void {
  const config = readConfig();
  config.currentUserName = userName;
  writeConfig(config);
}

export function readConfig(): Config {
  const filePath = getConfigFilePath();
  try {
    const fileContent = fs.readFileSync(filePath, "utf-8");
    const rawConfig = JSON.parse(fileContent);
    return validateConfig(rawConfig);
  } catch (error) {
    throw new Error(`Failed to read config: ${error}`);
  }
}
