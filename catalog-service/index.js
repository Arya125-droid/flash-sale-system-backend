const express = require('express');
const cors = require('cors');
const pool = require('./db');
const logger = require('./logger');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/catalog/events/:eventId', async (req, res) => {
    const {eventId} = req.params;
    const traceId = `req-${Date.now()}`;
    try{
        const { rows } = await pool.query(
            'SELECT event_id, event_name, available_stock FROM tickets WHERE event_id = $1',
            [eventId]
        );
        if(rows.length === 0){
            logger.warn({ message: 'Event not found in catalog', traceId, eventId });
            return res.status(404).json({ error: 'Event not found' });
        }
        logger.info({ message: 'Event details fetched successfully', traceId, eventId });
        return res.status(200).json({
            success: true,
            event: rows[0]
        });
    } catch (error) {
        logger.error({ message: 'Error fetching event details', traceId, error });
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    logger.info(`Catalog Service is running on port ${PORT}`);
});