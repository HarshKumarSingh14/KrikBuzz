const env = require('./config/env');
const { connectDB } = require('./config/db');
const app = require('./app');
const {
  DEMO_MATCH_ID,
  ensureDemoMatch,
  startSimulation,
  stopAllSimulations,
} = require('./services/simulator');

async function start() {
  await connectDB();
  console.log('Connected to MongoDB');

  await ensureDemoMatch();
  startSimulation(DEMO_MATCH_ID, env.simulatorIntervalMs);
  console.log(
    `Ball simulator started for match "${DEMO_MATCH_ID}" (every ${env.simulatorIntervalMs}ms)`
  );

  const server = app.listen(env.port, () => {
    console.log(`Krikbuzz Live server listening on http://localhost:${env.port}`);
  });

  const shutdown = () => {
    stopAllSimulations();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
