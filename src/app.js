const express = require("express");
const path = require("node:path");
const { loadConfig } = require("./config");
const {
  initializeDatabase,
  closeDatabase,
  saveLocation,
  getLatestLocation,
  saveWeatherSnapshot,
  getLatestWeatherSnapshot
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
  res.json({
    success: true,
    data: {
      baiduMapAk: config.baiduMapAk || "",
      mapConfigured: Boolean(config.baiduMapAk),
      weatherConfigured: Boolean(config.qweatherApiKey)
    }
  });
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
  res.sendFile(path.join(publicDir, "index.html"));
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

module.exports = {
  app,
  config,
  closeDatabase
};
