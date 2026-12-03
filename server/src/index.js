require('dotenv').config();
const mongoose = require('mongoose');
const { createApp } = require('./app');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const port = Number(process.env.PORT) || 5000;
mongoose
  .connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/portal')
  .then(() => {
    createApp().listen(port, () => console.log(`API running on http://localhost:${port}`));
  })
  .catch((err) => { console.error('MongoDB connection failed:', err.message); process.exit(1); });
