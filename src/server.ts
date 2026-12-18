import app from './app.js';
import env from './config/env.js';
import connectDB from './config/db.js';

const startServer = async (): Promise<void> => {
  try {
    await connectDB();
    app.listen(env.PORT, (error) => {
      if (error) {
        console.error('Could not listen on the configured port');
        process.exit(1);
      }
      console.log(`Server running on port ${env.PORT}`);
    });
  } catch {
    console.error('Application startup failed. Check MongoDB connectivity and settings.');
    process.exit(1);
  }
};

void startServer();
