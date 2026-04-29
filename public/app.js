const state = {
  chartInstance: null,
  publicConfig: null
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
  refreshButton: document.getElementById("refreshButton")
};

document.addEventListener("DOMContentLoaded", () => {
  state.chartInstance = window.echarts ? window.echarts.init(document.getElementById("chart")) : null;
  elements.refreshButton.addEventListener("click", () => runWorkflow(true));
  window.addEventListener("resize", () => state.chartInstance && state.chartInstance.resize());
  runWorkflow(false);
});

async function runWorkflow(forceLocate) {
  try {
    setBanner("正在初始化页面配置...", false);
    state.publicConfig = await fetchJson("/api/config/public");

    if (state.publicConfig.mapConfigured && (forceLocate || !hasVisibleCity())) {
      setLocationStatus("定位中");
      const location = await locateWithBaidu(state.publicConfig.baiduMapAk);
      const savedLocation = await saveLocation(location);
      renderLocation(savedLocation);
      setLocationStatus("定位成功");
      setBanner("定位已保存到服务器，正在获取天气与空气质量数据...", false);
    } else {
      await restoreLatestLocation();
    }

    const weatherPayload = await fetchJson("/api/weather");
    renderWeather(weatherPayload);
    setBanner(
      weatherPayload.stale
        ? weatherPayload.warning || "当前展示的是最近一次缓存数据。"
        : "天气、空气质量和温湿度曲线已由服务器更新并返回。",
      Boolean(weatherPayload.stale)
    );
  } catch (error) {
    setLocationStatus("定位失败");
    setBanner(error.message || "数据加载失败，请检查 API Key、网络或定位权限。", true);
  }
}

async function restoreLatestLocation() {
  try {
    const location = await fetchJson("/api/location");
    renderLocation(location);

    if (!state.publicConfig.mapConfigured) {
      setLocationStatus("未配置地图AK");
      setBanner("未检测到百度地图 AK，已回退为服务器最近一次定位记录。", true);
      return;
    }

    setLocationStatus("使用缓存城市");
  } catch (error) {
    if (state.publicConfig.mapConfigured) {
      throw new Error("定位失败，且服务器内没有可恢复的历史城市记录。");
    }

    throw new Error("请先在 .env 中配置 BAIDU_MAP_AK 后再进行浏览器定位。");
  }
}

async function locateWithBaidu(ak) {
  await loadBaiduSdk(ak);

  const point = await new Promise((resolve, reject) => {
    const geolocation = new window.BMapGL.Geolocation();

    geolocation.getCurrentPosition(function (result) {
      if (this.getStatus() !== window.BMAP_STATUS_SUCCESS) {
        reject(new Error("百度地图定位失败，请确认浏览器已授权定位。"));
        return;
      }

      resolve(result.point);
    }, { enableHighAccuracy: true });
  });

  const addressComponents = await new Promise((resolve, reject) => {
    const geocoder = new window.BMapGL.Geocoder();

    geocoder.getLocation(point, (result) => {
      if (!result || !result.addressComponents) {
        reject(new Error("定位成功，但城市解析失败。"));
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
    const script = document.createElement("script");
    script.src = `https://api.map.baidu.com/api?v=1.0&type=webgl&ak=${encodeURIComponent(ak)}`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("百度地图脚本加载失败，请检查 AK 或网络。"));
    document.head.appendChild(script);
  });

  return window.__baiduSdkPromise;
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
          <span>${item.name}</span>
          <strong>${value}${item.unit ? ` ${item.unit}` : ""}</strong>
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
