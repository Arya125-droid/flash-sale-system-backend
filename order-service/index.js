const { createClient } = require('redis');
const logger = require('./logger');

async function startWorker() {
  try {

    const subscriber = createClient({ url: 'redis://127.0.0.1:6379' });
    subscriber.on('error', (err) => logger.error('Redis Subscriber Error', err));
    
    // WAIT for the connection to fully establish
    await subscriber.connect();
    logger.info("Order Service Worker successfully connected to Redis!");

    // WAIT for the subscription to successfully register with the Redis server
    await subscriber.subscribe('ticket_reserved', async (message) => {
      console.log("\nRAW MESSAGE RECEIVED:", message);
      
      const data = JSON.parse(message);
      logger.info({ 
          message: 'Received reservation event. Processing order...', 
          traceId: data.traceId,
          userId: data.userId
      });

      // Simulate a 500ms database write operation
      await new Promise(resolve => setTimeout(resolve, 500));
      const orderId = `ORD-${Math.floor(Math.random() * 1000000)}`;

      logger.info({ 
        message: 'Order successfully created & receipt generated.', 
        traceId: data.traceId,
        orderId: orderId,
        userId: data.userId
      });
    });

    // If we reach this line, we are 100% listening.
    logger.info("Actively listening for 'ticket_reserved' events...");
  } catch (error) {
    logger.error("Failed to start Order Service:", error);
  }
}

// Boot up the worker
startWorker();