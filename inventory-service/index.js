const express = require('express');
const pool = require('./db');
const logger = require('./logger');
const { log } = require('winston');
const {createClient} = require('redis');


const app = express();
app.use(express.json());

const redisClient = createClient({
    url: 'redis://127.0.0.1:6379'
});
redisClient.on('error', (err) => logger.error('Redis Client Error', err));
redisClient.connect().then(() => logger.info("Connected to Redis Publisher"));

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

app.post('/api/inventory/reserve', async (req, res) => {
  const { eventId, userId } = req.body;
  const traceId = `req-${Date.now()}`;  
  const MAX_RETRIES = 3;
  let attempt = 0;

  while (attempt < MAX_RETRIES) {
    attempt++;
    logger.info({ message: `Reservation attempt ${attempt}`, traceId, eventId, userId });
    try {
      // READ: Get the current stock and VERSION
      const { rows } = await pool.query(
        'SELECT available_stock, version FROM tickets WHERE event_id = $1',
        [eventId]
      );
      if (rows.length === 0) {
        return res.status(404).json({ error: 'Event not found' });
      }
      const { available_stock: currentStock, version: currentVersion } = rows[0];

      // CHECK: Are we sold out?
      if (currentStock <= 0) {
        logger.warn({ message: 'Sold out', traceId, eventId });
        return res.status(400).json({ error: 'Sold out!' });
      }

      // WRITE (Optimistic Lock)
      const updateResult = await pool.query(
        `UPDATE tickets 
         SET available_stock = available_stock - 1, version = version + 1 
         WHERE event_id = $1 AND version = $2 
         RETURNING available_stock`,
        [eventId, currentVersion]
      );

      // VERIFY: Did the update succeed?
      if (updateResult.rowCount === 1) {
        // SUCCESS! We beat the race condition.
        logger.info({ 
          message: 'Ticket reserved successfully', 
          traceId, 
          userId, 
          remainingStock: updateResult.rows[0].available_stock 
        });

        // --- NEW: PUBLISH MESSAGE TO REDIS ---
        const orderPayload = JSON.stringify({ eventId, userId, traceId, timestamp: Date.now() });
        
        // Capture the return value (number of listeners)
        const listeners = await redisClient.publish('ticket_reserved', orderPayload);
        
        logger.info({ message: 'Ticket reserved & broadcasted', listeners, traceId });

        return res.status(200).json({ success: true, message: 'Ticket reserved. Proceed to checkout.' });
      }

      // If rowCount is 0, someone else updated the row first.
      logger.warn({ message: `Race condition detected. Retrying... (${attempt}/${MAX_RETRIES})`, traceId });
      
      // If we haven't hit the max retries, wait a random amount of time (10ms to 50ms) before looping again
      if (attempt < MAX_RETRIES) {
        const jitter = Math.floor(Math.random() * 40) + 10;
        await sleep(jitter);
      }

    } catch (error) {
      logger.error({ message: 'Database error', traceId, error: error.message });
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  // If the while loop finishes without returning, all 3 attempts failed.
  logger.error({ message: 'Max retries exhausted. Reservation failed.', traceId, userId });
  return res.status(409).json({ 
    error: 'Extremely high traffic detected. We could not secure your ticket at this time.' 
  });
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, ()=>{
    logger.info(`Inventory service is running on port ${PORT}`);
})