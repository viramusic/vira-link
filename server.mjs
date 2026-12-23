import { createServer } from "node:http";
import { drawCard } from "./card.mjs";
import { handle } from "./share.mjs";

const port = Number(process.env.PORT || 1193);
const host = process.env.HOST || "127.0.0.1";

createServer(async (req, res) => {
  let response;
  try {
    response = await handle(new Request(new URL(req.url, "http://localhost"), { method: req.method }), drawCard);
  } catch {
    response = new Response("Bad request", { status: 400 });
  }
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, host, () => console.log(`Vira links on http://${host}:${port}`));
