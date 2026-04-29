const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "smog-detection-"));
process.env.PORT = "0";
process.env.BAIDU_MAP_AK = "";
process.env.QWEATHER_API_KEY = "";
process.env.HTTPS_PORT = "3443";
process.env.SSL_CERT_PATH = "";
process.env.SSL_KEY_PATH = "";
process.env.DATA_DIR = tempRoot;

const { app, closeDatabase } = require("../src/application");

let server;
let baseUrl;

run()
  .then(() => {
    console.log("Smoke tests passed.");
  })
  .catch((error) => {
    console.error("Smoke tests failed:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    if (server) {
      server.close();
    }
    closeDatabase();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

async function run() {
  server = app.listen(0);
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;

  const configResponse = await fetch(`${baseUrl}/api/config/public`);
  assert.equal(configResponse.status, 200);
  const configPayload = await configResponse.json();
  assert.equal(configPayload.success, true);
  assert.equal(configPayload.data.mapConfigured, false);
  assert.equal(configPayload.data.weatherConfigured, false);
  assert.equal(configPayload.data.httpsEnabled, false);
  assert.equal(configPayload.data.httpsPort, 3443);

  const createResponse = await fetch(`${baseUrl}/api/location`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      city: "西安",
      province: "陕西省",
      district: "雁塔区",
      latitude: 34.23053,
      longitude: 108.93425,
      source: "test"
    })
  });
  assert.equal(createResponse.status, 201);
  const createPayload = await createResponse.json();
  assert.equal(createPayload.success, true);
  assert.equal(createPayload.data.city, "西安");

  const getLocationResponse = await fetch(`${baseUrl}/api/location`);
  assert.equal(getLocationResponse.status, 200);
  const getLocationPayload = await getLocationResponse.json();
  assert.equal(getLocationPayload.success, true);
  assert.equal(getLocationPayload.data.city, "西安");

  const debugStorageResponse = await fetch(`${baseUrl}/api/debug/storage`);
  assert.equal(debugStorageResponse.status, 200);
  const debugStoragePayload = await debugStorageResponse.json();
  assert.equal(debugStoragePayload.success, true);
  assert.equal(debugStoragePayload.data.counts.locations, 1);
  assert.equal(debugStoragePayload.data.counts.weatherSnapshots, 0);
  assert.equal(debugStoragePayload.data.latestLocation.city, "西安");

  const getWeatherResponse = await fetch(`${baseUrl}/api/weather`);
  assert.equal(getWeatherResponse.status, 503);
  const getWeatherPayload = await getWeatherResponse.json();
  assert.equal(getWeatherPayload.success, false);
  assert.match(getWeatherPayload.error, /和风天气 API Key/);

  const exportResponse = await fetch(`${baseUrl}/api/debug/export`);
  assert.equal(exportResponse.status, 200);
  assert.match(exportResponse.headers.get("content-disposition"), /smog-detection-export/);
}
