import { defineConfig, loadEnv } from "vite";
import { handler as geminiHandler } from "./api/gemini";
import { handler as errorLogHandler } from "./api/error-logs";
import { handler as evaluateHandler } from "./api/evaluate";
import { handler as evaluationWorkerHandler } from "./api/evaluation-worker";
import react from "@vitejs/plugin-react";
import path from "path";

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
            "AWS_BEARER_TOKEN_BEDROCK",
            "aws_bearer_token_bedrock",
            "ERGO_AWS_KEY",
            "GEMINI_MODEL",
            "GEMINI_API_KEY",
            "GEMINI_BACKUP_KEY",
            "GEMINI_BACKUP_API_KEY",
            "VITE_GEMINI_API_KEY",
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
    // Only public Supabase settings may be read from VITE-prefixed environment
    // variables. Even the legacy VITE_GEMINI_API_KEY stays out of browser builds.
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
    ],
    base: "./",
    build: {
      target: "es2020",
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        output: {
          manualChunks: {
            "react-vendor": ["react", "react-dom"],
            "questions-data": ["./src/data/questions.json"],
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
