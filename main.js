// #!/usr/bin/env node

const http = require("http");
const fs = require("fs");
const { parseArgs } = require("util");
const path = require("path");

const CACHE = path.join(__dirname, "cache.json");

function load_cache() {
  if (!fs.existsSync(CACHE)) return {};
  try {
    return JSON.parse(fs.readFileSync(CACHE, "utf8"));
  } catch {
    return {};
  }
}
function save_cache(cache) {
  fs.writeFileSync(CACHE, JSON.stringify(cache, null, 2));
}
function clear_cache() {
  if (fs.existsSync(CACHE)) {
    fs.unlinkSync(CACHE);
  }
}

const options = {
  port: { type: "string" },
  origin: { type: "string" },
  "clear-cache": { type: "boolean" },
};

const { values } = parseArgs({ options, allowPositionals: true });

if (values["clear-cache"]) {
  clear_cache();
  process.exit(0);
}

if (!values.port || !values.origin) {
  console.log("write correct!");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const cache = load_cache();
  const cacheKey = `${req.method}:${req.url}`;
  if (cache[cacheKey]) {
    console.log(`HIT: ${req.url}`);
    const cachedResponse = cache[cacheKey];

    res.writeHead(cachedResponse.statusCode, {
      ...cachedResponse.headers,
      "X-Cache": "HIT",
    });

    res.end(cachedResponse.body, "base64");
    return;
  }

  console.log(`[MISS] ${req.url} -> forwarding to ${values.origin}`);

  const originUrl = new URL(req.url, values.origin);

  const proxyReq = http.request(
    originUrl,
    {
      method: req.method,
      headers: { ...req.headers, host: originUrl.host },
    },
    (proxyRes) => {
      const chunks = [];

      proxyRes.on("data", (chunk) => chunks.push(chunk));

      proxyRes.on("end", () => {
        const bodyBuffer = Buffer.concat(chunks);

        cache[cacheKey] = {
          statusCode: proxyRes.statusCode,
          headers: proxyRes.headers,
          body: bodyBuffer.toString("base64"),
        };
        save_cache(cache);

        res.writeHead(proxyRes.statusCode, {
          ...proxyRes.headers,
          "X-Cache": "MISS",
        });
        res.end(bodyBuffer);
      });
    },
  );
  proxyReq.on("error", (error) => {
    console.log(error.message);
    res.writeHead(500, { "content-type": "text/plain" });
    res.end("error with server");
  });
  req.pipe(proxyReq);
});
server.listen(values.port, () => {
  console.log("server running in " + values.port + " origin " + values.origin);
});
