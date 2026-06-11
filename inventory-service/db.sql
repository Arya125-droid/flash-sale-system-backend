CREATE DATABASE flash_inventory_db;

CREATE TABLE tickets (
    id SERIAL PRIMARY KEY,
    event_id VARCHAR(50) UNIQUE NOT NULL,
    event_name VARCHAR(255) NOT NULL,
    available_stock INT NOT NULL CHECK (available_stock >= 0),
    version INT NOT NULL DEFAULT 1
);

INSERT INTO tickets (event_id, event_name, available_stock, version) 
VALUES ('EVT-001', 'Tech Conference 2026 VIP', 500, 1);