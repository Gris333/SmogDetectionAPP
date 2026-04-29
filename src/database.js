const fs = require("node:fs");
const { DatabaseSync } = require("node:sqlite");

let db;

function initializeDatabase(config) {
  if (db) {
    return db;
  }

  fs.mkdirSync(config.dataDir, { recursive: true });
  db = openDatabase(config);

  return db;
}

function closeDatabase() {
  if (db) {
    db.close();
    db = undefined;
  }
}

function saveLocation(location) {
  const createdAt = new Date().toISOString();
  const statement = db.prepare(`
    INSERT INTO locations (city, province, district, latitude, longitude, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const result = statement.run(
    location.city,
    location.province,
    location.district,
    location.latitude,
    location.longitude,
    location.source,
    createdAt
  );

  return getLocationById(Number(result.lastInsertRowid));
}

function getLatestLocation() {
  const row = db.prepare(`
    SELECT id, city, province, district, latitude, longitude, source, created_at
    FROM locations
    ORDER BY id DESC
    LIMIT 1
  `).get();

  return row ? mapLocation(row) : null;
}

function getLocationById(id) {
  const row = db.prepare(`
    SELECT id, city, province, district, latitude, longitude, source, created_at
    FROM locations
    WHERE id = ?
  `).get(id);

  return row ? mapLocation(row) : null;
}

function saveWeatherSnapshot(snapshot) {
  const createdAt = new Date().toISOString();
  const statement = db.prepare(`
    INSERT INTO weather_snapshots (location_id, weather_json, air_quality_json, chart_json, raw_payload_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  statement.run(
    snapshot.locationId,
    JSON.stringify(snapshot.weather),
    JSON.stringify(snapshot.airQuality),
    JSON.stringify(snapshot.chart),
    JSON.stringify(snapshot.rawPayload),
    createdAt
  );
}

function getLatestWeatherSnapshot(locationId) {
  const row = db.prepare(`
    SELECT id, location_id, weather_json, air_quality_json, chart_json, raw_payload_json, created_at
    FROM weather_snapshots
    WHERE location_id = ?
    ORDER BY id DESC
    LIMIT 1
  `).get(locationId);

  return row ? mapWeatherSnapshot(row, false) : null;
}

function getLatestWeatherSnapshotAny(includeRawPayload = false) {
  const row = db.prepare(`
    SELECT id, location_id, weather_json, air_quality_json, chart_json, raw_payload_json, created_at
    FROM weather_snapshots
    ORDER BY id DESC
    LIMIT 1
  `).get();

  return row ? mapWeatherSnapshot(row, includeRawPayload) : null;
}

function listRecentLocations(limit = 10) {
  const rows = db.prepare(`
    SELECT id, city, province, district, latitude, longitude, source, created_at
    FROM locations
    ORDER BY id DESC
    LIMIT ?
  `).all(limit);

  return rows.map(mapLocation);
}

function listRecentWeatherSnapshots(limit = 10, includeRawPayload = false) {
  const rows = db.prepare(`
    SELECT id, location_id, weather_json, air_quality_json, chart_json, raw_payload_json, created_at
    FROM weather_snapshots
    ORDER BY id DESC
    LIMIT ?
  `).all(limit);

  return rows.map((row) => mapWeatherSnapshot(row, includeRawPayload));
}

function countLocations() {
  const row = db.prepare("SELECT COUNT(*) AS count FROM locations").get();
  return row ? row.count : 0;
}

function countWeatherSnapshots() {
  const row = db.prepare("SELECT COUNT(*) AS count FROM weather_snapshots").get();
  return row ? row.count : 0;
}

function mapLocation(row) {
  return {
    id: row.id,
    city: row.city,
    province: row.province,
    district: row.district,
    latitude: row.latitude,
    longitude: row.longitude,
    source: row.source,
    createdAt: row.created_at
  };
}

function mapWeatherSnapshot(row, includeRawPayload) {
  const snapshot = {
    id: row.id,
    locationId: row.location_id,
    weather: JSON.parse(row.weather_json),
    airQuality: JSON.parse(row.air_quality_json),
    chart: JSON.parse(row.chart_json),
    createdAt: row.created_at
  };

  if (includeRawPayload && row.raw_payload_json) {
    snapshot.rawPayload = JSON.parse(row.raw_payload_json);
  }

  return snapshot;
}

function openDatabase(config) {
  try {
    const database = new DatabaseSync(config.databasePath);
    database.exec(`
      CREATE TABLE IF NOT EXISTS locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        city TEXT NOT NULL,
        province TEXT NOT NULL DEFAULT '',
        district TEXT NOT NULL DEFAULT '',
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        source TEXT NOT NULL DEFAULT 'baidu-map',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS weather_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        location_id INTEGER NOT NULL,
        weather_json TEXT NOT NULL,
        air_quality_json TEXT NOT NULL,
        chart_json TEXT NOT NULL,
        raw_payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(location_id) REFERENCES locations(id)
      );
    `);
    return database;
  } catch (error) {
    if (shouldRepairDatabase(error, config.databasePath)) {
      removeRuntimeDatabaseFiles(config.databasePath);
      const repairedDatabase = new DatabaseSync(config.databasePath);
      repairedDatabase.exec(`
        CREATE TABLE IF NOT EXISTS locations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          city TEXT NOT NULL,
          province TEXT NOT NULL DEFAULT '',
          district TEXT NOT NULL DEFAULT '',
          latitude REAL NOT NULL,
          longitude REAL NOT NULL,
          source TEXT NOT NULL DEFAULT 'baidu-map',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS weather_snapshots (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          location_id INTEGER NOT NULL,
          weather_json TEXT NOT NULL,
          air_quality_json TEXT NOT NULL,
          chart_json TEXT NOT NULL,
          raw_payload_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY(location_id) REFERENCES locations(id)
        );
      `);
      return repairedDatabase;
    }

    throw error;
  }
}

function shouldRepairDatabase(error, databasePath) {
  if (error.code !== "ERR_SQLITE_ERROR") {
    return false;
  }

  if (!fs.existsSync(databasePath)) {
    return false;
  }

  const stats = fs.statSync(databasePath);
  return stats.size === 0;
}

function removeRuntimeDatabaseFiles(databasePath) {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const target = `${databasePath}${suffix}`;
    if (fs.existsSync(target)) {
      fs.rmSync(target, { force: true });
    }
  }
}

module.exports = {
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
};
