const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function loadConfig() {
  const rootDir = path.resolve(__dirname, "..");
  ensureEnvLoaded(rootDir);

  const dataDir =
    process.env.DATA_DIR ||
    path.join(os.tmpdir(), "smog-detection-app-data");

  return {
    rootDir,
    port: Number(process.env.PORT || 3000),
    httpsPort: Number(process.env.HTTPS_PORT || 3443),
    baiduMapAk: process.env.BAIDU_MAP_AK || "",
    qweatherApiKey: process.env.QWEATHER_API_KEY || "",
    qweatherApiHost: trimTrailingSlash(process.env.QWEATHER_API_HOST || "https://devapi.qweather.com"),
    qweatherLang: process.env.QWEATHER_LANG || "zh",
    qweatherUnit: process.env.QWEATHER_UNIT || "m",
    sslCertPath: process.env.SSL_CERT_PATH || "",
    sslKeyPath: process.env.SSL_KEY_PATH || "",
    dataDir,
    databasePath: path.join(dataDir, "smog-detection.sqlite")
  };
}

function ensureEnvLoaded(rootDir) {
  if (global.__smogDetectionEnvLoaded) {
    return;
  }

  for (const filename of [".env", ".env.local"]) {
    const filePath = path.join(rootDir, filename);
    if (fs.existsSync(filePath)) {
      loadEnvFile(filePath);
    }
  }

  global.__smogDetectionEnvLoaded = true;
}

function loadEnvFile(filePath) {
  const fileContent = fs.readFileSync(filePath, "utf8");

  for (const rawLine of fileContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const value = normalizeEnvValue(line.slice(separatorIndex + 1).trim());

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function normalizeEnvValue(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, "");
}

module.exports = {
  loadConfig
};
