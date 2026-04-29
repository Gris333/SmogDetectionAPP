const state = {
  chartInstance: null,
  publicConfig: null,
  storageSummary: null
};

const elements = {
  cityName: document.getElementById("cityName"),
  locationStatus: document.getElementById("locationStatus"),
  updateTime: document.getElementById("updateTime"),
  bannerMessage: document.getElementById("bannerMessage"),
  weatherText: document.getElementById("weatherText"),
  currentTemp: document.getElementById("currentTemp"),
  feelsLike: document.getElementById("feelsLike"),
  humidity: document.getElementById("humidity"),
  windInfo: document.getElementById("windInfo"),
  visibility: document.getElementById("visibility"),
  aqiLevel: document.getElementById("aqiLevel"),
  aqiValue: document.getElementById("aqiValue"),
  aqiCategory: document.getElementById("aqiCategory"),
  primaryPollutant: document.getElementById("primaryPollutant"),
  healthAdvice: document.getElementById("healthAdvice"),
  pollutantsList: document.getElementById("pollutantsList"),
  aqiRing: document.getElementById("aqiRing"),
  refreshButton: document.getElementById("refreshButton"),
  exportButton: document.getElementById("exportButton"),
  setupOverallStatus: document.getElementById("setupOverallStatus"),
  mapConfigStatus: document.getElementById("mapConfigStatus"),
  weatherConfigStatus: document.getElementById("weatherConfigStatus"),
  httpsStatus: document.getElementById("httpsStatus"),
  recommendedOrigin: document.getElementById("recommendedOrigin"),
  setupHints: document.getElementById("setupHints"),
  locationCount: document.getElementById("locationCount"),
  snapshotCount: document.getElementById("snapshotCount"),
  latestStoredCity: document.getElementById("latestStoredCity"),
  latestStoredTime: document.getElementById("latestStoredTime")
};

document.addEventListener("DOMContentLoaded", () => {
  if (window.echarts) {
    state.chartInstance = window.echarts.init(document.getElementById("chart"));
  }

  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }

  elements.refreshButton.addEventListener("click", () => runWorkflow(true));
  elements.exportButton.addEventListener("click", () => {
    window.location.href = "/api/debug/export";
  });

  window.addEventListener("resize", () => {
    if (state.chartInstance) {
      state.chartInstance.resize();
    }
  });

  runWorkflow(false);
});

async function runWorkflow(forceLocate) {
  try {
    setBanner("正在读取服务端配置与最近一次缓存记录…", false);
    state.publicConfig = await fetchJson("/api/config/public");
    renderSetupStatus(state.publicConfig);

    await refreshStorageSummary();

    const shouldLocate = state.publicConfig.mapConfigured && (forceLocate || !hasVisibleCity());
    if (shouldLocate) {
      setLocationStatus("正在定位");
      const located = await locateWithBaidu(state.publicConfig.baiduMapAk);
      const saved = await saveLocation(located);
      renderLocation(saved);
      setLocationStatus("定位成功");
      setBanner("定位已写入服务器，正在请求实时天气、空气质量与温湿度曲线…", false);
    } else {
      await restoreLatestLocation();
    }

    await fetchAndRenderWeather();
    await refreshStorageSummary();
  } catch (error) {
    setLocationStatus("流程中断");
    setBanner(
      error.message || "联调失败，请检查浏览器定位权限、百度地图 AK、和风天气配置与网络连接。",
      true
    );
  }
}

async function fetchAndRenderWeather() {
  try {
    const payload = await fetchJson("/api/weather");
    renderWeather(payload);
    setBanner(
      payload.stale
        ? (payload.warning || "天气接口暂时不可用，当前展示的是服务器最近一次缓存的快照。")
        : "实时天气、AQI 和温湿度折线图已由服务器更新并返回。",
      Boolean(payload.stale)
    );
  } catch (error) {
    if (state.publicConfig && !state.publicConfig.weatherConfigured) {
      throw new Error("和风天气尚未配置。请确认 .env 中已填写 QWEATHER_API_KEY 与 QWEATHER_API_HOST。");
    }

    throw error;
  }
}

async function refreshStorageSummary() {
  state.storageSummary = await fetchJson("/api/debug/storage");
  renderStorageSummary(state.storageSummary);
}

async function restoreLatestLocation() {
  try {
    const location = await fetchJson("/api/location");
    renderLocation(location);

    if (!state.publicConfig.mapConfigured) {
      setLocationStatus("使用服务器缓存");
      setBanner("未检测到百度地图配置，页面已回退为服务器最近一次保存的城市记录。", true);
      return;
    }

    setLocationStatus("使用缓存城市");
  } catch (error) {
    if (state.publicConfig && state.publicConfig.mapConfigured) {
      throw new Error("当前没有可恢复的定位记录，请先允许浏览器定位，或点击刷新重新发起定位。");
    }

    throw new Error("尚未配置百度地图 AK。请确认 .env 中已填写 BAIDU_MAP_AK，并在百度地图控制台配置 localhost 与局域网白名单。");
  }
}

async function locateWithBaidu(ak) {
  assertBrowserLocationSupport();
  await loadBaiduSdk(ak);

  const point = await new Promise((resolve, reject) => {
    if (!window.BMapGL || !window.BMapGL.Geolocation) {
      reject(new Error("百度地图 SDK 未正确初始化。请检查 AK 类型、JSAPI GL 开通状态与 referer 白名单。"));
      return;
    }

    const geolocation = new window.BMapGL.Geolocation();
    geolocation.getCurrentPosition(function getPosition(result) {
      if (this.getStatus() !== window.BMAP_STATUS_SUCCESS || !result || !result.point) {
        reject(new Error("百度地图定位失败。请确认浏览器已授权定位，且当前访问地址已加入百度地图白名单。"));
        return;
      }

      resolve(result.point);
    }, { enableHighAccuracy: true });
  });

  const addressComponents = await new Promise((resolve, reject) => {
    const geocoder = new window.BMapGL.Geocoder();
    geocoder.getLocation(point, (result) => {
      if (!result || !result.addressComponents) {
        reject(new Error("定位成功，但城市解析失败。请稍后重试，或检查百度地图服务状态。"));
        return;
      }

      resolve(result.addressComponents);
    });
  });

  return {
    city: stripCitySuffix(addressComponents.city),
    province: addressComponents.province || "",
    district: addressComponents.district || "",
    latitude: point.lat,
    longitude: point.lng,
    source: "baidu-map"
  };
}

function loadBaiduSdk(ak) {
  if (window.BMapGL) {
    return Promise.resolve();
  }

  if (window.__baiduSdkPromise) {
    return window.__baiduSdkPromise;
  }

  window.__baiduSdkPromise = new Promise((resolve, reject) => {
    const callbackName = `__baiduMapGlInit_${Date.now()}`;
    const timeoutId = window.setTimeout(() => {
      cleanup();
      window.__baiduSdkPromise = null;
      reject(new Error("百度地图脚本加载超时。请检查网络、AK、JSAPI GL 状态和 referer 白名单。"));
    }, 12000);

    const script = document.createElement("script");
    script.src = `https://api.map.baidu.com/api?v=1.0&type=webgl&ak=${encodeURIComponent(ak)}&callback=${callbackName}`;
    script.async = true;
    script.onerror = () => {
      cleanup();
      window.__baiduSdkPromise = null;
      reject(new Error("百度地图脚本加载失败。请检查 BAIDU_MAP_AK、网络连接和 referer 白名单。"));
    };

    window[callbackName] = () => {
      if (window.BMapGL) {
        cleanup();
        resolve();
        return;
      }

      cleanup();
      window.__baiduSdkPromise = null;
      reject(new Error("百度地图脚本已返回，但 BMapGL 仍未初始化。请重新核对 AK、JSAPI GL 与白名单设置。"));
    };

    document.head.appendChild(script);

    function cleanup() {
      window.clearTimeout(timeoutId);
      try {
        delete window[callbackName];
      } catch (error) {
        window[callbackName] = undefined;
      }
    }
  });

  return window.__baiduSdkPromise;
}

function assertBrowserLocationSupport() {
  if (!window.isSecureContext) {
    const httpsHint = buildMobileHttpsHint();
    throw new Error(`当前访问地址不是安全上下文，浏览器不会提供定位能力。电脑端请使用 localhost；手机端请改用 ${httpsHint} 并确认已信任本地证书。`);
  }

  if (!("geolocation" in navigator) || !navigator.geolocation) {
    throw new Error("当前浏览器环境未提供 Geolocation 定位能力。请检查浏览器权限设置，或改用支持定位的浏览器。");
  }
}

async function saveLocation(location) {
  return fetchJson("/api/location", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(location)
  });
}

function renderSetupStatus(config) {
  const desktopReady = config.mapConfigured && config.weatherConfigured;
  const mobileReady = desktopReady && config.httpsEnabled;

  elements.mapConfigStatus.textContent = config.mapConfigured ? "已配置" : "未配置";
  elements.weatherConfigStatus.textContent = config.weatherConfigured ? "已配置" : "未配置";
  elements.httpsStatus.textContent = config.httpsEnabled ? "已启用" : "未启用";
  elements.recommendedOrigin.textContent = pickRecommendedOrigin(config);

  if (mobileReady) {
    setStatusBadge(elements.setupOverallStatus, "桌面/手机均可联调", "success");
  } else if (desktopReady) {
    setStatusBadge(elements.setupOverallStatus, "桌面可联调", "info");
  } else {
    setStatusBadge(elements.setupOverallStatus, "待完善", "warning");
  }

  elements.setupHints.innerHTML = (config.setupHints || [])
    .map((hint) => `<li>${escapeHtml(hint)}</li>`)
    .join("");
}

function renderStorageSummary(summary) {
  elements.locationCount.textContent = String(summary.counts.locations);
  elements.snapshotCount.textContent = String(summary.counts.weatherSnapshots);
  elements.latestStoredCity.textContent = summary.latestLocation
    ? [summary.latestLocation.province, summary.latestLocation.city, summary.latestLocation.district].filter(Boolean).join(" ")
    : "暂无";
  elements.latestStoredTime.textContent = summary.latestLocation
    ? formatDateTime(summary.latestLocation.createdAt)
    : "--";
}

function renderLocation(location) {
  elements.cityName.textContent = [location.province, location.city, location.district]
    .filter(Boolean)
    .join(" ");

  if (location.createdAt && elements.updateTime.textContent === "--") {
    elements.updateTime.textContent = formatDateTime(location.createdAt);
  }
}

function renderWeather(payload) {
  const { weather, airQuality, chart, updatedAt } = payload;

  elements.updateTime.textContent = formatDateTime(updatedAt || weather.obsTime);
  elements.weatherText.textContent = weather.text || "待更新";
  elements.currentTemp.textContent = formatNumber(weather.temp);
  elements.feelsLike.textContent = `${formatNumber(weather.feelsLike)} °C`;
  elements.humidity.textContent = `${formatNumber(weather.humidity)} %`;
  elements.windInfo.textContent = `${weather.windDir || "--"} ${weather.windScale || "--"} 级`;
  elements.visibility.textContent = `${formatNumber(weather.vis)} km`;

  elements.aqiLevel.textContent = airQuality.level || "--";
  elements.aqiValue.textContent = formatNumber(airQuality.aqi);
  elements.aqiCategory.textContent = airQuality.category || "--";
  elements.primaryPollutant.textContent = formatDisplayValue(airQuality.primaryPollutant, "暂无");
  elements.healthAdvice.textContent = airQuality.healthAdvice || "暂无建议";
  elements.aqiRing.style.background = `linear-gradient(145deg, ${airQuality.color || "#10b981"}, rgba(15, 118, 110, 0.92))`;

  renderPollutants(airQuality.pollutants || []);
  renderChart(chart || { times: [], temperatures: [], humidities: [] });
}

function renderPollutants(pollutants) {
  if (!pollutants.length) {
    elements.pollutantsList.innerHTML = `
      <article class="card pollutant-card empty-card">
        <span class="micro-label">污染物摘要</span>
        <strong>暂无空气质量明细</strong>
      </article>
    `;
    return;
  }

  elements.pollutantsList.innerHTML = pollutants
    .map((item) => {
      const value = Number.isFinite(item.value) ? item.value : "--";
      const unit = item.unit ? `<span class="pollutant-unit">${escapeHtml(item.unit)}</span>` : "";

      return `
        <article class="card pollutant-card">
          <span class="micro-label">${escapeHtml(item.name || "--")}</span>
          <strong>${escapeHtml(String(value))}</strong>
          ${unit}
        </article>
      `;
    })
    .join("");
}

function renderChart(chart) {
  if (!state.chartInstance) {
    return;
  }

  state.chartInstance.setOption({
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis"
    },
    legend: {
      data: ["温度", "湿度"],
      bottom: 0
    },
    grid: {
      left: 42,
      right: 42,
      top: 36,
      bottom: 48,
      containLabel: true
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: chart.times || [],
      axisLine: {
        lineStyle: {
          color: "#94a3b8"
        }
      }
    },
    yAxis: [
      {
        type: "value",
        name: "温度(°C)",
        nameLocation: "end",
        nameGap: 18,
        nameTextStyle: {
          padding: [0, 0, 4, 6]
        },
        splitLine: {
          lineStyle: {
            type: "dashed",
            color: "#e2e8f0"
          }
        }
      },
      {
        type: "value",
        name: "湿度(%)",
        nameLocation: "end",
        nameGap: 18,
        nameTextStyle: {
          padding: [0, 6, 4, 0]
        },
        max: 100,
        splitLine: {
          show: false
        }
      }
    ],
    series: [
      {
        name: "温度",
        type: "line",
        smooth: true,
        showSymbol: false,
        data: chart.temperatures || [],
        lineStyle: {
          width: 4,
          color: "#3b82f6"
        },
        itemStyle: {
          color: "#3b82f6"
        },
        areaStyle: {
          color: "rgba(59, 130, 246, 0.14)"
        }
      },
      {
        name: "湿度",
        type: "line",
        smooth: true,
        showSymbol: false,
        yAxisIndex: 1,
        data: chart.humidities || [],
        lineStyle: {
          width: 4,
          color: "#10b981"
        },
        itemStyle: {
          color: "#10b981"
        },
        areaStyle: {
          color: "rgba(16, 185, 129, 0.14)"
        }
      }
    ]
  });
}

async function fetchJson(url, options) {
  const response = await fetch(url, {
    cache: "no-store",
    ...options
  });
  const payload = await response.json();

  if (!response.ok || !payload.success) {
    throw new Error(payload.error || "请求失败");
  }

  return payload.data;
}

function setLocationStatus(text) {
  elements.locationStatus.textContent = text;
}

function setBanner(text, warning) {
  elements.bannerMessage.textContent = text;
  elements.bannerMessage.style.background = warning
    ? "rgba(234, 88, 12, 0.12)"
    : "rgba(29, 78, 216, 0.12)";
  elements.bannerMessage.style.color = warning ? "#9a3412" : "#475569";
}

function setStatusBadge(element, text, tone) {
  element.textContent = text;

  if (tone === "success") {
    element.style.background = "rgba(16, 185, 129, 0.16)";
    element.style.color = "#047857";
    return;
  }

  if (tone === "info") {
    element.style.background = "rgba(59, 130, 246, 0.12)";
    element.style.color = "#1d4ed8";
    return;
  }

  element.style.background = "rgba(234, 88, 12, 0.12)";
  element.style.color = "#c2410c";
}

function pickRecommendedOrigin(config) {
  const currentHost = window.location.hostname;

  if (config.httpsEnabled) {
    if (currentHost && currentHost !== "localhost" && currentHost !== "127.0.0.1") {
      return `https://${currentHost}:${config.httpsPort}`;
    }

    const httpsOrigin = (config.recommendedOrigins || []).find((item) => item.startsWith("https://"));
    if (httpsOrigin) {
      return httpsOrigin;
    }
  }

  return (config.recommendedOrigins || [window.location.origin])[0] || window.location.origin;
}

function buildMobileHttpsHint() {
  if (state.publicConfig && state.publicConfig.httpsEnabled) {
    return pickRecommendedOrigin(state.publicConfig);
  }

  return "https://你的局域网IP:3443";
}

function formatDateTime(value) {
  if (!value) {
    return "--";
  }

  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month}月${day}日 ${hours}:${minutes}`;
}

function stripCitySuffix(city) {
  return city ? city.replace(/市$/, "") : "";
}

function hasVisibleCity() {
  return elements.cityName.textContent && elements.cityName.textContent !== "等待定位";
}

function formatNumber(value) {
  return Number.isFinite(Number(value)) ? String(value) : "--";
}

function formatDisplayValue(value, fallback = "--") {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }

  if (Array.isArray(value)) {
    const parts = value
      .map((item) => formatDisplayValue(item, ""))
      .filter(Boolean);
    return parts.length ? parts.join(" / ") : fallback;
  }

  if (typeof value === "object") {
    const candidates = [
      value.name,
      value.text,
      value.code,
      value.category,
      value.primaryPollutant
    ].filter(Boolean);

    if (candidates.length) {
      return candidates.join(" / ");
    }

    const pairs = Object.entries(value)
      .map(([key, item]) => `${key}: ${formatDisplayValue(item, "")}`)
      .filter((item) => !item.endsWith(": "));
    return pairs.length ? pairs.join(" / ") : fallback;
  }

  return fallback;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
