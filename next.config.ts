import type { NextConfig } from 'next';

const config: NextConfig = {
  experimental: {},
  // The dev-only local-storage fallback (src/app/api/mock-r2) does filesystem
  // I/O, which makes the output file tracer over-trace and emit a benign
  // "whole project traced" warning. Exclude that route from tracing so the
  // build stays warning-free; it never runs in a real (R2-configured) deploy.
  outputFileTracingExcludes: {
    '/api/mock-r2/**': ['**/*'],
  },
};

export default config;
