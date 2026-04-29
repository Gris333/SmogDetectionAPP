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
  recommendedOrigin: document.getElementById("recommendedOrigin"),
  setupHints: document.getElementById("setupHints"),
  locationCount: document.getElementById("locationCount"),
  snapshotCount: document.getElementById("snapshotCount"),
  latestStoredCity: document.getElementById("latestStoredCity"),
  latestStoredTime: document.getElementById("latestStoredTime")
};

document.addEventListener("DOMContentLoaded", () => {
  state.chartInstance = window.echarts ? window.echarts.init(document.getElementById("chart")) : null;
  elements.refreshButton.addEventListener("click", () => runWorkflow(true));
  elements.exportButton.addEventListener("click", () => {
    window.location.href = "/api/debug/export";
  });
  window.addEventListener("resize", () => state.chartInstance && state.chartInstance.resize());
  runWorkflow(false);
});

async function runWorkflow(forceLocate) {
  try {
    setBanner("正在读取服务器配置与缓存状态...", false);
    state.publicConfig = await fetchJson("/api/config/public");
    renderSetupStatus(state.publicConfig);

    await refreshStorageSummary();

    if (state.publicConfig.mapConfigured && (forceLocate || !hasVisibleCity())) {
      setLocationStatus("定位中");
      const location = await locateWithBaidu(state.publicConfig.baiduMapAk);
      const savedLocation = await saveLocation(location);
      renderLocation(savedLocation);
      setLocationStatus("定位成功");
      setBanner("定位已入库，正在向服务器请求实时天气与空气质量数据...", false);
    } else {
      await restoreLatestLocation();
    }

    await fetchAndRenderWeather();
    await refreshStorageSummary();
  } catch (error) {
    setLocationStatus("流程中断");
    setBanner(error.message || "联调失败，请检查 AK、天气 Key、白名单、浏览器定位权限和网络连接。", true);
  }
}

async function fetchAndRenderWeather() {
  try {
    const weatherPayload = await fetchJson("/api/weather");
    renderWeather(weatherPayload);
    setBanner(
      weatherPayload.stale
        ? weatherPayload.warning || "当前展示的是最近一次缓存的天气数据。"
        : "实时天气、AQI 和温湿度曲线已由服务器更新并返回。",
      Boolean(weatherPayload.stale)
    );
  } catch (error) {
    if (!state.publicConfig.weatherConfigured) {
      throw new Error("和风天气 API Key 未配置。请先在项目根目录 .env 中填写 QWEATHER_API_KEY，然后重启服务。");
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
      setBanner("未检测到百度地图 AK，页面已回退为服务器最近一次保存的定位记录。", true);
      return;
    }

    setLocationStatus("使用缓存城市");
  } catch (error) {
    if (state.publicConfig.mapConfigured) {
      throw new Error("当前没有可恢复的历史定位记录，请授权浏览器定位并确认百度地图白名单已配置。");
    }

    throw new Error("请先在项目根目录 .env 中填写 BAIDU_MAP_AK，并将 localhost 或你的局域网地址加入百度地图白名单。");
  }
}

async function locateWithBaidu(ak) {
  assertBrowserLocationSupport();
  await loadBaiduSdk(ak);

  const point = await new Promise((resolve, reject) => {
    if (!window.BMapGL || !window.BMapGL.Geolocation) {
      reject(new Error("百度地图 SDK 未正确初始化。请检查 AK、JSAPI GL 开通状态、白名单配置，或稍后刷新重试。"));
      return;
    }

    const geolocation = new window.BMapGL.Geolocation();

    geolocation.getCurrentPosition(function (result) {
      if (this.getStatus() !== window.BMAP_STATUS_SUCCESS) {
        reject(new Error("百度地图定位失败。请确认浏览器已授权定位，并检查 AK 白名单与页面访问地址是否一致。"));
        return;
      }

      resolve(result.point);
    }, { enableHighAccuracy: true });
  });

  const addressComponents = await new Promise((resolve, reject) => {
    const geocoder = new window.BMapGL.Geocoder();

    geocoder.getLocation(point, (result) => {
      if (!result || !result.addressComponents) {
        reject(new Error("定位成功，但城市解析失败。请重试一次，或检查百度地图服务是否可用。"));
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
      reject(new Error("百度地图脚本加载超时。请检查网络、AK、JSAPI GL 开通状态和白名单。"));
    }, 12000);

    const script = document.createElement("script");
    script.src = `https://api.map.baidu.com/api?v=1.0&type=webgl&ak=${encodeURIComponent(ak)}&callback=${callbackName}`;
    script.async = true;
    script.onerror = () => {
      cleanup();
      window.__baiduSdkPromise = null;
      reject(new Error("百度地图脚本加载失败。请检查 BAIDU_MAP_AK、网络和来源白名单。"));
    };

    window[callbackName] = () => {
      if (window.BMapGL) {
        cleanup();
        resolve();
        return;
      }

      cleanup();
      window.__baiduSdkPromise = null;
      reject(new Error("百度地图脚本已返回，但 BMapGL 仍未初始化。请重点检查 AK 类型、JSAPI GL 开通状态与白名单配置。"));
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
    throw new Error("当前访问地址不是安全上下文，浏览器不会提供定位能力。电脑端请使用 localhost 访问；手机端请改用 HTTPS 页面。");
  }

  if (!("geolocation" in navigator) || !navigator.geolocation) {
    throw new Error("当前浏览器环境不提供 Geolocation 定位能力。请检查浏览器权限设置，或改用支持定位的浏览器。");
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
  elements.mapConfigStatus.textContent = config.mapConfigured ? "已配置" : "未配置";
  elements.weatherConfigStatus.textContent = config.weatherConfigured ? "已配置" : "未配置";
  elements.recommendedOrigin.textContent = config.recommendedOrigins[0] || "--";

  const missingCount = [config.mapConfigured, config.weatherConfigured].filter(Boolean).length;
  elements.setupOverallStatus.textContent = missingCount === 2 ? "可联调" : "待配置";
  elements.setupOverallStatus.style.background = missingCount === 2
    ? "rgba(34, 197, 94, 0.16)"
    : "rgba(234, 88, 12, 0.12)";

  elements.setupHints.innerHTML = config.setupHints
    .map((hint) => `<li>${escapeHtml(hint)}</li>`)
    .join("");
}

function renderStorageSummary(summary) {
  elements.locationCount.textContent = String(summary.counts.locations);
  elements.snapshotCount.textContent = String(summary.counts.weatherSnapshots);
  elements.latestStoredCity.textContent = summary.latestLocation
    ? [summary.latestLocation.province, summary.latestLocation.city, summary.latestLocation.district].filter(Boolean).join(" ")
    : "暂无";
  elements.latestStoredTime.textContent = `最近入库时间：${summary.latestLocation ? formatDateTime(summary.latestLocation.createdAt) : "--"}`;
}

function renderLocation(location) {
  elements.cityName.textContent = [location.province, location.city, location.district]
    .filter(Boolean)
    .join(" ");
}

function renderWeather(payload) {
  const { weather, airQuality, chart, updatedAt } = payload;

  elements.updateTime.textContent = formatDateTime(updatedAt);
  elements.weatherText.textContent = weather.text;
  elements.currentTemp.textContent = weather.temp;
  elements.feelsLike.textContent = `${weather.feelsLike} °C`;
  elements.humidity.textContent = `${weather.humidity} %`;
  elements.windInfo.textContent = `${weather.windDir} ${weather.windScale} 级`;
  elements.visibility.textContent = `${weather.vis} km`;

  elements.aqiLevel.textContent = airQuality.level;
  elements.aqiValue.textContent = airQuality.aqi || "--";
  elements.aqiCategory.textContent = airQuality.category;
  elements.primaryPollutant.textContent = airQuality.primaryPollutant || "暂无";
  elements.healthAdvice.textContent = airQuality.healthAdvice || "暂无建议";
  elements.aqiRing.style.background = `linear-gradient(145deg, ${airQuality.color}, rgba(15, 118, 110, 0.92))`;

  renderPollutants(airQuality.pollutants || []);
  renderChart(chart);
}

function renderPollutants(pollutants) {
  if (!pollutants.length) {
    elements.pollutantsList.innerHTML = '<span class="empty-state">暂无污染物浓度数据</span>';
    return;
  }

  elements.pollutantsList.innerHTML = pollutants
    .map((item) => {
      const value = Number.isFinite(item.value) ? item.value : "--";
      return `
        <article class="pollutant-chip">
          <span>${escapeHtml(item.name)}</span>
          <strong>${value}${item.unit ? ` ${escapeHtml(item.unit)}` : ""}</strong>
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
      top: 0
    },
    grid: {
      left: 24,
      right: 18,
      top: 48,
      bottom: 24,
      containLabel: true
    },
    xAxis: {
      type: "category",
      data: chart.times
    },
    yAxis: [
      {
        type: "value",
        name: "温度(°C)"
      },
      {
        type: "value",
        name: "湿度(%)"
      }
    ],
    series: [
      {
        name: "温度",
        type: "line",
        smooth: true,
        showSymbol: false,
        data: chart.temperatures,
        lineStyle: {
          width: 3,
          color: "#2563eb"
        },
        areaStyle: {
          color: "rgba(37, 99, 235, 0.12)"
        }
      },
      {
        name: "湿度",
        type: "line",
        smooth: true,
        showSymbol: false,
        yAxisIndex: 1,
        data: chart.humidities,
        lineStyle: {
          width: 3,
          color: "#0f766e"
        },
        areaStyle: {
          color: "rgba(15, 118, 110, 0.12)"
        }
      }
    ]
  });
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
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
    : "rgba(29, 78, 216, 0.14)";
}

function formatDateTime(value) {
  if (!value) {
    return "--";
  }

  const date = new Date(value);
  return `${date.getMonth() + 1}月${String(date.getDate()).padStart(2, "0")}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function stripCitySuffix(city) {
  return city ? city.replace(/市$/, "") : "";
}

function hasVisibleCity() {
  return elements.cityName.textContent && elements.cityName.textContent !== "等待定位";
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
