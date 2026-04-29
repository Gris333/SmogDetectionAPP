const fs = require("node:fs");
const express = require("express");
const path = require("node:path");
const { loadConfig } = require("./config");
const {
  initializeDatabase,
  closeDatabase,
  saveLocation,
  getLatestLocation,
  listRecentLocations,
  countLocations,
  saveWeatherSnapshot,
  getLatestWeatherSnapshot,
  getLatestWeatherSnapshotAny,
  listRecentWeatherSnapshots,
  countWeatherSnapshots
} = require("./database");
const { fetchWeatherBundle, WeatherServiceError } = require("./services/qweather");

const app = express();
const config = loadConfig();
const publicDir = path.join(config.rootDir, "public");

initializeDatabase(config);

app.use(express.json());
app.use((req, res, next) => {
  const startTime = Date.now();
  res.on("finish", () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startTime}ms`);
  });
  next();
});
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    data: {
      status: "ok",
      now: new Date().toISOString()
    }
  });
});

app.get("/api/config/public", (req, res) => {
  const netlifyRuntime = isNetlifyRuntime();
  const httpsReady = netlifyRuntime ? true : isHttpsReady(config);
  const requestHost = sanitizeHost(req.hostname);
  const requestOrigin = getRequestOrigin(req);
  const recommendedOrigins = netlifyRuntime
    ? [requestOrigin].filter(Boolean)
    : buildRecommendedOrigins(requestHost, httpsReady);

  res.json({
    success: true,
    data: {
      baiduMapAk: config.baiduMapAk || "",
      mapConfigured: Boolean(config.baiduMapAk),
      weatherConfigured: Boolean(config.qweatherApiKey),
      httpsEnabled: httpsReady,
      httpsPort: config.httpsPort,
      port: netlifyRuntime ? null : config.port,
      dataDir: netlifyRuntime ? `${config.dataDir} (ephemeral runtime storage)` : config.dataDir,
      deploymentTarget: netlifyRuntime ? "netlify" : "local",
      recommendedOrigins,
      setupHints: buildSetupHints(config, {
        netlifyRuntime,
        requestOrigin
      })
    }
  });
});

app.get("/api/debug/storage", (req, res, next) => {
  try {
    res.json({
      success: true,
      data: buildStorageSummary()
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/debug/export", (req, res, next) => {
  try {
    const exportedAt = new Date().toISOString();
    const payload = {
      exportedAt,
      environment: {
        port: config.port,
        databasePath: config.databasePath,
        dataDir: config.dataDir,
        mapConfigured: Boolean(config.baiduMapAk),
        weatherConfigured: Boolean(config.qweatherApiKey)
      },
      storage: buildStorageSummary({ includeRawPayload: true })
    };

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="smog-detection-export-${exportedAt.replace(/[:.]/g, "-")}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  } catch (error) {
    next(error);
  }
});

app.post("/api/location", (req, res, next) => {
  try {
    const payload = normalizeLocationPayload(req.body);
    const saved = saveLocation(payload);

    res.status(201).json({
      success: true,
      data: saved
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/location", (req, res, next) => {
  try {
    const latestLocation = getLatestLocation();
    if (!latestLocation) {
      res.status(404).json({
        success: false,
        error: "服务器中尚未保存任何定位记录。"
      });
      return;
    }

    res.json({
      success: true,
      data: latestLocation
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/weather", async (req, res, next) => {
  try {
    const latestLocation = getLatestLocation();
    if (!latestLocation) {
      res.status(404).json({
        success: false,
        error: "请先完成定位并保存到服务器。"
      });
      return;
    }

    try {
      const bundle = await fetchWeatherBundle(config, latestLocation);
      saveWeatherSnapshot({
        locationId: latestLocation.id,
        weather: bundle.weather,
        airQuality: bundle.airQuality,
        chart: bundle.chart,
        rawPayload: bundle.rawPayload
      });

      res.json({
        success: true,
        data: {
          location: latestLocation,
          weather: bundle.weather,
          airQuality: bundle.airQuality,
          chart: bundle.chart,
          updatedAt: bundle.updatedAt,
          stale: false
        }
      });
      return;
    } catch (error) {
      if (error instanceof WeatherServiceError) {
        const cached = getLatestWeatherSnapshot(latestLocation.id);
        if (cached) {
          res.json({
            success: true,
            data: {
              location: latestLocation,
              weather: cached.weather,
              airQuality: cached.airQuality,
              chart: cached.chart,
              updatedAt: cached.createdAt,
              stale: true,
              warning: `${error.message}，已回退为最近一次缓存数据。`
            }
          });
          return;
        }
      }

      throw error;
    }
  } catch (error) {
    next(error);
  }
});

app.use(express.static(publicDir, { index: false }));

app.get("/", (req, res) => {
  res.sendFile(path.join(publicDir, "dashboard.html"));
});

app.use((error, req, res, next) => {
  res.status(Number(error.statusCode) || 500).json({
    success: false,
    error: error.message || "服务器内部错误。"
  });
});

function normalizeLocationPayload(body) {
  const city = sanitizeText(body.city);
  const province = sanitizeText(body.province);
  const district = sanitizeText(body.district);
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const source = sanitizeText(body.source || "baidu-map");

  if (!city) {
    throw createHttpError(400, "定位城市不能为空。");
  }

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw createHttpError(400, "定位经纬度格式不正确。");
  }

  return {
    city,
    province,
    district,
    latitude,
    longitude,
    source
  };
}

function sanitizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function buildStorageSummary(options = {}) {
  const includeRawPayload = Boolean(options.includeRawPayload);

  return {
    counts: {
      locations: countLocations(),
      weatherSnapshots: countWeatherSnapshots()
    },
    latestLocation: getLatestLocation(),
    latestWeatherSnapshot: getLatestWeatherSnapshotAny(includeRawPayload),
    recentLocations: listRecentLocations(5),
    recentWeatherSnapshots: listRecentWeatherSnapshots(5, includeRawPayload)
  };
}

function buildSetupHints(currentConfig, options = {}) {
  if (options.netlifyRuntime) {
    return buildNetlifySetupHints(currentConfig, options.requestOrigin);
  }

  const hints = [];
  const httpsReady = isHttpsReady(currentConfig);

  if (!currentConfig.baiduMapAk) {
    hints.push("请在项目根目录 .env 中填写 BAIDU_MAP_AK，并把 localhost 或局域网地址加入百度地图白名单。");
  }

  if (!currentConfig.qweatherApiKey) {
    hints.push("请在项目根目录 .env 中填写 QWEATHER_API_KEY，服务器才能拉取真实天气和 AQI 数据。");
  }

  hints.push("建议把 DATA_DIR 设置到你自己的持久化目录，例如 D:\\SmogDetectionData。");
  if (httpsReady) {
    hints.push(`手机联调时，请使用 HTTPS 地址访问，例如 https://你的局域网IP:${currentConfig.httpsPort}。`);
  } else {
    hints.push("手机联调需要 HTTPS 证书。请在 .env 中配置 SSL_CERT_PATH 与 SSL_KEY_PATH 后再使用手机定位。");
  }
  hints.push("手机联调时，请把电脑和手机放在同一局域网，并把局域网访问地址也加入百度地图白名单。");

  return hints;
}

function buildNetlifySetupHints(currentConfig, requestOrigin) {
  const hints = [];

  if (requestOrigin) {
    hints.push(`This site is running on Netlify. Open ${requestOrigin} in the browser.`);
  }

  if (!currentConfig.baiduMapAk) {
    hints.push("Add BAIDU_MAP_AK in Netlify site environment variables after deployment.");
  }

  if (!currentConfig.qweatherApiKey) {
    hints.push("Add QWEATHER_API_KEY in Netlify site environment variables to enable live weather and AQI.");
  }

  hints.push("This deploy uses Netlify Functions, so the local SQLite file is not durable storage.");
  hints.push("If you need persistent records later, move location and weather snapshots to Netlify Blobs or another database.");

  return hints;
}

function buildRecommendedOrigins(requestHost, httpsReady) {
  const origins = [
    `http://localhost:${config.port}`,
    `http://127.0.0.1:${config.port}`
  ];

  if (requestHost && requestHost !== "localhost" && requestHost !== "127.0.0.1") {
    origins.push(`http://${requestHost}:${config.port}`);
  }

  if (httpsReady) {
    origins.push(`https://localhost:${config.httpsPort}`);

    if (requestHost && requestHost !== "localhost" && requestHost !== "127.0.0.1") {
      origins.push(`https://${requestHost}:${config.httpsPort}`);
    }
  }

  return Array.from(new Set(origins));
}

function sanitizeHost(value) {
  return String(value || "").trim().replace(/^\[|\]$/g, "");
}

function getRequestOrigin(req) {
  const forwardedProto = sanitizeHost(req.headers["x-forwarded-proto"]);
  const host = sanitizeHost(req.headers.host || req.hostname);

  if (!host) {
    return "";
  }

  return `${forwardedProto || req.protocol || "https"}://${host}`;
}

function isNetlifyRuntime() {
  return Boolean(process.env.NETLIFY || process.env.URL || process.env.DEPLOY_PRIME_URL);
}

function isHttpsReady(currentConfig) {
  return Boolean(
    currentConfig.sslCertPath &&
    currentConfig.sslKeyPath &&
    fs.existsSync(currentConfig.sslCertPath) &&
    fs.existsSync(currentConfig.sslKeyPath)
  );
}

module.exports = {
  app,
  config,
  closeDatabase
};
