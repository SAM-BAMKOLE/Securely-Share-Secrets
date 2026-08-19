import { app } from "../src/app.js";

// @vercel/node's Node runtime accepts a plain (req, res) handler — an
// Express app already is one, so no adapter/wrapper is needed here.
export default app;
