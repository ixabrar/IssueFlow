require('dotenv').config();

const createApp = require('./app');
const { connectDB } = require('./db');

const PORT = process.env.PORT || 5000;

async function bootstrap() {
  try {
    await connectDB();
    console.log('✓ MongoDB connected');

    const app = createApp();
    app.listen(PORT, () => {
      console.log(`✓ IssueFlow API listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('✗ Failed to start server:', err.message);
    process.exit(1);
  }
}

bootstrap();

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
  process.exit(1);
});
