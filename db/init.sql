CREATE TABLE devices (
  device_id   VARCHAR(50) PRIMARY KEY,
  name        VARCHAR(100),
  location    VARCHAR(100),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE telemetry (
  id           BIGSERIAL PRIMARY KEY,
  device_id    VARCHAR(50) REFERENCES devices(device_id),
  temperature  NUMERIC(5,2),
  humidity     NUMERIC(5,2),
  recorded_at  TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO devices (device_id, name, location) VALUES
('dev-001', 'Sensor A', 'Delhi'),
('dev-002', 'Sensor B', 'Pune'),
('dev-003', 'Sensor C', 'Mumbai');

INSERT INTO telemetry (device_id, temperature, humidity, recorded_at)
SELECT d.device_id,
       round((26 + random() * 8)::numeric, 1),
       round((45 + random() * 25)::numeric, 1),
       NOW() - (g * INTERVAL '5 minutes')
FROM devices d, generate_series(1, 20) g;