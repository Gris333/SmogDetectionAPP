const fs = require("node:fs");
const https = require("node:https");
const os = require("node:os");
const { app, config } = require("./src/application");

const httpServer = app.listen(config.port, () => {
  const lanAddress = getPrimaryLanAddress();
  const httpsReady = isHttpsReady();

  console.log(`Smog Detection server is running at http://localhost:${config.port}`);
  console.log(`[Setup] DATA_DIR: ${config.dataDir}`);

  const missingVars = [];
  if (!config.baiduMapAk) {
    missingVars.push("BAIDU_MAP_AK");
  }
  if (!config.qweatherApiKey) {
    missingVars.push("QWEATHER_API_KEY");
  }

  if (missingVars.length) {
    console.log(`[Setup] Missing environment values: ${missingVars.join(", ")}`);
    console.log("[Setup] Please update the project-root .env file before real-device integration.");
  } else {
    console.log("[Setup] API credentials detected. The project is ready for real-data integration.");
  }

  if (lanAddress) {
    console.log(`[Setup] LAN test URL: http://${lanAddress}:${config.port}`);
  }

  if (httpsReady) {
    console.log(`[Setup] HTTPS desktop URL: https://localhost:${config.httpsPort}`);
    if (lanAddress) {
      console.log(`[Setup] HTTPS mobile URL: https://${lanAddress}:${config.httpsPort}`);
    }
  } else {
    console.log("[Setup] HTTPS is disabled. Mobile geolocation requires SSL_CERT_PATH and SSL_KEY_PATH in .env.");
  }

  console.log(`[Debug] Storage summary: http://localhost:${config.port}/api/debug/storage`);
  console.log(`[Debug] Export current data: http://localhost:${config.port}/api/debug/export`);
});

if (isHttpsReady()) {
  const httpsOptions = {
    cert: fs.readFileSync(config.sslCertPath),
    key: fs.readFileSync(config.sslKeyPath)
  };

  https.createServer(httpsOptions, app).listen(config.httpsPort, () => {
    console.log(`[HTTPS] Secure server is running on port ${config.httpsPort}`);
  });
}

function getPrimaryLanAddress() {
  const interfaces = os.networkInterfaces();

  for (const group of Object.values(interfaces)) {
    if (!group) {
      continue;
    }

    for (const item of group) {
      if (item.family === "IPv4" && !item.internal) {
        return item.address;
      }
    }
  }

  return "";
}

function isHttpsReady() {
  return Boolean(
    config.sslCertPath &&
    config.sslKeyPath &&
    fs.existsSync(config.sslCertPath) &&
    fs.existsSync(config.sslKeyPath)
  );
}
