const serverless = require("serverless-http");

const runtimeEnvKeys = [
  "BAIDU_MAP_AK",
  "QWEATHER_API_KEY",
  "QWEATHER_API_HOST",
  "QWEATHER_LANG",
  "QWEATHER_UNIT",
  "DATA_DIR",
  "HTTPS_PORT",
  "SSL_CERT_PATH",
  "SSL_KEY_PATH",
  "URL",
  "DEPLOY_PRIME_URL",
  "NETLIFY"
];

let cachedHandler;

exports.handler = async (event, context) => {
  const handler = getHandler();
  return handler(event, context);
};

function getHandler() {
  if (!cachedHandler) {
    hydrateRuntimeEnv();

    const { app } = require("../../src/application");
    cachedHandler = serverless(app);
  }

  return cachedHandler;
}

function hydrateRuntimeEnv() {
  if (typeof Netlify === "undefined" || !Netlify.env || typeof Netlify.env.get !== "function") {
    return;
  }

  for (const key of runtimeEnvKeys) {
    if (process.env[key] !== undefined) {
      continue;
    }

    const value = Netlify.env.get(key);
    if (typeof value === "string" && value.length > 0) {
      process.env[key] = value;
    }
  }
}
