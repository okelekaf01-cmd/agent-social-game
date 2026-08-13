import { startApp } from "./app.js";

const { app, config } = startApp();

try {
  await app.listen({ port: config.port, host: config.host });
  console.log(`Agent Field Trip server listening on http://${config.host}:${config.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
