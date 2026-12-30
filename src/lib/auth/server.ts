import { createNeonAuth } from "@neon/auth/next/server";
import type { NextRequest } from "next/server";

type NeonAuthInstance = ReturnType<typeof createNeonAuth>;
type RouteHandler = ReturnType<NeonAuthInstance["handler"]>["GET"];
type MiddlewareConfig = Parameters<NeonAuthInstance["middleware"]>[0];
type MiddlewareFn = ReturnType<NeonAuthInstance["middleware"]>;

let cachedAuth: NeonAuthInstance | null = null;

function getAuthInstance(): NeonAuthInstance {
  if (cachedAuth) return cachedAuth;

  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!baseUrl) {
    throw new Error("NEON_AUTH_BASE_URL is not configured in environment variables.");
  }
  if (!secret) {
    throw new Error("NEON_AUTH_COOKIE_SECRET is not configured in environment variables.");
  }

  cachedAuth = createNeonAuth({
    baseUrl,
    cookies: { secret },
  });
  return cachedAuth;
}

// Lazily initialize Neon Auth on first request so `next build` route collection
// never crashes if env vars are only provided at runtime (no dummy secret used).
export const auth = {
  getSession: (...args: Parameters<NeonAuthInstance["getSession"]>) =>
    getAuthInstance().getSession(...args),
  handler(): ReturnType<NeonAuthInstance["handler"]> {
    const dispatch: RouteHandler = async (req, ctx) => {
      const handlers = getAuthInstance().handler();
      const method = req.method.toUpperCase() as keyof typeof handlers;
      const fn = handlers[method] ?? handlers.GET;
      return fn(req, ctx);
    };
    return {
      GET: dispatch,
      POST: dispatch,
      PUT: dispatch,
      DELETE: dispatch,
      PATCH: dispatch,
    };
  },
  middleware(middlewareConfig?: MiddlewareConfig): MiddlewareFn {
    let compiled: MiddlewareFn | null = null;
    return async (request: NextRequest) => {
      if (!compiled) {
        compiled = getAuthInstance().middleware(middlewareConfig);
      }
      return compiled(request);
    };
  },
};
