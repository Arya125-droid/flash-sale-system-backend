# ⚡ High-Concurrency Flash Sale Architecture

An event-driven, distributed microservices platform built to handle massive, highly concurrent traffic spikes (the "Thundering Herd" problem) without compromising database integrity or user experience. 

Authored by **Anshuman Arya**.

## Architecture Overview

This system simulates a high-demand ticketing/e-commerce flash sale where thousands of users attempt to purchase a limited allocation of stock at the exact same millisecond. 

Instead of relying on a monolithic architecture that bottlenecks under heavy database locking, this platform utilizes **Optimistic Concurrency Control**, **Application-Layer Jitter**, and **Asynchronous Message Brokering** to guarantee ACID-compliant transactions and high-throughput order processing.

### Tech Stack
* **Runtime:** Node.js, Express
* **Database:** PostgreSQL (with MVCC)
* **Message Broker:** Redis (Pub/Sub)
* **Architecture:** Monorepo (npm workspaces)
* **Observability:** Winston (Structured JSON Logging)

---

## Core Engineering Principles & Solutions

### 1. Concurrency Control (Optimistic Locking)
During a flash sale, standard `UPDATE` queries cause race conditions, resulting in oversold inventory or severe database deadlocks. 
* **Implementation:** Leveraged PostgreSQL's Multi-Version Concurrency Control (MVCC) by introducing a `version` schema constraint. 
* **Impact:** Transactions are validated at the exact moment of commitment. If a version mismatch is detected (meaning another thread mutated the row first), the transaction safely aborts without requiring expensive table-level or row-level locks (`SELECT FOR UPDATE`), maximizing read/write throughput.

### 2. Resilience via Jitter & Exponential Backoff
When an optimistic lock rejects a transaction during high contention, immediately returning a `409 Conflict` severely degrades the user experience.
* **Implementation:** Built an automated retry mechanism wrapper in the Node.js API layer. To prevent competing requests from synchronizing and colliding repeatedly, a randomized **Jitter** (10ms - 50ms) is injected into the sleep cycle between retries.
* **Impact:** Distributes the traffic load over a wider time window, allowing the database to sequence the transactions cleanly and process valid orders without dropping requests.

### 3. Event-Driven Decoupling 
Synchronous communication between the Inventory Engine and the Order Processing Engine creates systemic vulnerability. If the Order database slows down, the Inventory API blocks, bringing down the entire flash sale.
* **Implementation:** Integrated **Redis Pub/Sub** to sever the synchronous dependency. Upon a successful inventory lock, the Inventory Service broadcasts a payload to a Redis channel and immediately returns a `200 OK` to the client. The Order Service independently subscribes to this channel and processes heavy receipt-generation workflows in the background.
* **Impact:** Achieves strict separation of concerns. The critical path (reserving a ticket) remains lightning-fast, and the system can horizontally scale the background Order Workers independently of the public-facing API.

### 4. Distributed Traceability
In a distributed architecture, tracing a single user's request across multiple boundaries is notoriously difficult.
* **Implementation:** Engineered a centralized, structured JSON logging mechanism using `winston`. Generated unique `traceId`s at the API gateway level, passing them through the message broker payloads.
* **Impact:** Allows seamless integration with modern log aggregators (Datadog, ELK stack). A single request can be queried and visualized chronologically as it traverses from the Catalog, through the Inventory lock, and into the background Order worker.

---

## System Components

The monorepo consists of three highly decoupled services:

| Service | Port | Description |
| :--- | :--- | :--- |
| **Catalog Service** | `3001` | High-speed, read-only endpoint handling heavy traffic from users refreshing the page to view stock. Isolated from the write-heavy inventory database. |
| **Inventory Service** | `3002` | The core transactional engine. Handles the optimistic locking, jitter retry loop, and publishes to the message broker. |
| **Order Service** | `3003` | Background Node.js worker. Listens to Redis channels and processes confirmed reservations into finalized database orders. |

---

## Local Execution

### Prerequisites
* Node.js (v18+)
* PostgreSQL running locally on port `5432`
* Redis Server running locally on port `6379`

### Setup Instructions

1. **Clone the repository and install workspace dependencies:**
   ```bash
   git clone [https://github.com/yourusername/flash-sale-system.git](https://github.com/yourusername/flash-sale-system.git)
   cd flash-sale-system
   npm install
   ```

2. **Initialize the PostgreSQL database:**
   ```SQL
    CREATE DATABASE flash_inventory_db;
    \c flash_inventory_db;

    CREATE TABLE tickets (
        id SERIAL PRIMARY KEY,
        event_id VARCHAR(50) UNIQUE NOT NULL,
        event_name VARCHAR(255) NOT NULL,
        available_stock INT NOT NULL CHECK (available_stock >= 0),
        version INT NOT NULL DEFAULT 1
    );

    INSERT INTO tickets (event_id, event_name, available_stock, version) 
    VALUES ('EVT-001', 'Tech Conference 2026 VIP', 500, 1);
    ```

3. **Configure Environment**
    Ensure `.env` files in `catalog-service` and `inventory-service` contain valid PostgreSQL credentials.

4. **Boot the Cluster**
    Open three separate terminal instances:
    ```bash
    npm run start:order     # Boot the background worker first
    npm run start:inventory # Boot the transactional engine
    npm run start:catalog   # Boot the read-only API
    ```

---

## Load Testing

To simulate a Thundering Herd collision, a native load-testing script is included. It fires 50 concurrent reservation requests targeting the exact same millisecond.

``` bash
    cd inventory-service
    node test.js
```
