const { classifyAqi } = require("../utils/aqi");

class WeatherServiceError extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.name = "WeatherServiceError";
    this.statusCode = statusCode;
  }
}

async function fetchWeatherBundle(config, location) {
  if (!config.qweatherApiKey) {
    throw new WeatherServiceError("未配置和风天气 API Key", 503);
  }

  const longitude = Number(location.longitude);
  const latitude = Number(location.latitude);
  const coordinate = `${longitude},${latitude}`;

  const [nowPayload, hourlyPayload, airPayload] = await Promise.all([
    requestJson(config, `/v7/weather/now?location=${encodeURIComponent(coordinate)}&lang=${config.qweatherLang}&unit=${config.qweatherUnit}`),
    requestJson(config, `/v7/weather/24h?location=${encodeURIComponent(coordinate)}&lang=${config.qweatherLang}&unit=${config.qweatherUnit}`),
    requestJson(config, `/airquality/v1/current/${latitude}/${longitude}?lang=${config.qweatherLang}`)
  ]);

  return {
    weather: normalizeWeather(nowPayload),
    airQuality: normalizeAirQuality(airPayload),
    chart: normalizeChart(hourlyPayload),
    updatedAt: new Date().toISOString(),
    rawPayload: {
      now: nowPayload,
      hourly: hourlyPayload,
      air: airPayload
    }
  };
}

async function requestJson(config, endpoint) {
  const response = await fetch(`${config.qweatherApiHost}${endpoint}`, {
    headers: {
      "X-QW-Api-Key": config.qweatherApiKey
    }
  });

  if (!response.ok) {
    throw new WeatherServiceError(`天气服务请求失败（HTTP ${response.status}）`, response.status);
  }

  const payload = await response.json();
  if (payload.code && payload.code !== "200") {
    throw new WeatherServiceError(`天气服务返回异常状态：${payload.code}`);
  }

  return payload;
}

function normalizeWeather(payload) {
  const now = payload.now || {};

  return {
    text: now.text || "未知",
    icon: now.icon || "",
    temp: toNumber(now.temp),
    feelsLike: toNumber(now.feelsLike),
    humidity: toNumber(now.humidity),
    pressure: toNumber(now.pressure),
    vis: toNumber(now.vis),
    windDir: now.windDir || "--",
    windScale: now.windScale || "--",
    obsTime: now.obsTime || payload.updateTime || ""
  };
}

function normalizeChart(payload) {
  const hourly = Array.isArray(payload.hourly) ? payload.hourly.slice(0, 24) : [];

  return {
    times: hourly.map((item) => formatHour(item.fxTime)),
    temperatures: hourly.map((item) => toNumber(item.temp)),
    humidities: hourly.map((item) => toNumber(item.humidity))
  };
}

function normalizeAirQuality(payload) {
  const indexes = Array.isArray(payload.indexes) ? payload.indexes : [];
  const pollutants = Array.isArray(payload.pollutants) ? payload.pollutants : [];
  const primaryIndex =
    indexes.find((item) => String(item.code || "").toLowerCase().includes("aqi")) ||
    indexes[0] ||
    {};
  const classification = classifyAqi(toNumber(primaryIndex.aqi));

  return {
    aqi: toNumber(primaryIndex.aqi),
    category: primaryIndex.category || classification.label,
    level: classification.level,
    color: classification.color,
    primaryPollutant: primaryIndex.primaryPollutant || "暂无",
    healthAdvice: primaryIndex.text || classification.advice,
    pollutants: pollutants.map((item) => ({
      name: item.name || item.code || "未知",
      value: toNumber(item.concentration && item.concentration.value),
      unit: (item.concentration && item.concentration.unit) || ""
    }))
  };
}

function formatHour(value) {
  if (!value) {
    return "--:--";
  }

  const date = new Date(value);
  return `${String(date.getHours()).padStart(2, "0")}:00`;
}

function toNumber(value) {
  const nextValue = Number(value);
  return Number.isFinite(nextValue) ? nextValue : 0;
}

module.exports = {
  fetchWeatherBundle,
  WeatherServiceError
};
