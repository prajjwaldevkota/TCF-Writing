import { defineConfig, loadEnv } from "vite";
import { handler as geminiHandler } from "./api/gemini";
import { handler as errorLogHandler } from "./api/error-logs";
import { handler as evaluateHandler } from "./api/evaluate";
import { handler as evaluationWorkerHandler } from "./api/evaluation-worker";
import react from "@vitejs/plugin-react";
import path from "path";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const model =
    process.env.GEMINI_MODEL || env.GEMINI_MODEL || "";
  const installGeminiRoute = (server: any) => {
    for (const [route, handler] of [
      ["/api/gemini", geminiHandler],
      ["/api/error-logs", errorLogHandler],
      ["/api/evaluate", evaluateHandler],
      ["/api/evaluation-worker", evaluationWorkerHandler],
    ] as const) {
      server.middlewares.use(route, async (req: any, res: any) => {
        try {
          let body = "";
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 1_000_000) {
              res.statusCode = 413;
              res.end();
              return;
            }
          }
          // Match the server-only variable contract locally without exposing its value.
          for (const name of [
            "GEMINI_MODEL",
            "GEMINI_API_KEY",
            "GEMINI_BACKUP_KEY",
            "GEMINI_BACKUP_API_KEY",
            "GEMINI_KEY",
            "CQL_KEY",
            "SUPABASE_SERVICE_ROLE_KEY",
            "SUPABASE_URL",
            "VITE_SUPABASE_URL",
            "VITE_SUPABASE_ANON_KEY",
            "EVALUATION_QUEUE_ENABLED",
            "EVALUATION_PUBLIC_URL",
            "EVALUATION_WORKER_SECRET",
            "QSTASH_TOKEN",
          ]) {
            if (!process.env[name] && env[name]) process.env[name] = env[name];
          }
          const response = await handler(
            new Request(`http://${req.headers.host}${route}${new URL(req.url || "/", "http://local").search}`, {
              method: req.method,
              headers: req.headers,
              ...(req.method !== "GET" && req.method !== "HEAD"
                ? { body }
                : {}),
            }),
          );
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        } catch {
          res.statusCode = 500;
          res.end("Gemini server transport failed.");
        }
      });
    }
  };
  return {
    // Only expose the public settings explicitly listed below.
    envPrefix: [],
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL || ""),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ""),
      "import.meta.env.VITE_GEMINI_MODEL": JSON.stringify(model),
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    plugins: [
      {
        name: "local-gemini-server",
        configureServer: installGeminiRoute,
        configurePreviewServer: installGeminiRoute,
      },
      react(),
      {
        name: "offline-writing",
        apply: "build",
        writeBundle(options, bundle) {
          const dir = options.dir!;
          const files = [
            "index.html", "theme-init.js", "manifest.webmanifest", "brand-mark.svg",
            "exam-paper.svg", "app-192.png", "app-512.png",
            ...Object.keys(bundle).filter(name => /^assets\/[^/]+\.(js|css|json)$/.test(name)),
          ].sort();
          const worker = readFileSync("scripts/offline-worker.js", "utf8");
          const version = createHash("sha256").update(worker);
          for (const name of files) version.update(name).update(readFileSync(path.join(dir, name)));
          const cache = "ecriture-shell-" + version.digest("hex").slice(0, 20);
          const header = `const CACHE_NAME = ${JSON.stringify(cache)}, FILES = ${JSON.stringify(files.map(f => "/" + f))};\n`;
          writeFileSync(path.join(dir, "sw.js"), header + worker);
        },
      },
    ],
    base: "./",
    build: {
      target: "es2020",
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        output: {
          manualChunks: {
            "react-vendor": ["react", "react-dom"],
            "supabase-vendor": ["@supabase/supabase-js"],
          },
        },
      },
    },
    server: {
      host: true,
      port: 3000,
    },
    preview: {
      host: true,
      port: 3000,
    },
  };
});
