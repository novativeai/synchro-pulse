import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // React 19's new rule flags any setState reachable from useEffect, which
      // breaks the standard "fetch-on-mount" pattern we use throughout. Real
      // remediation is SWR/React Query; until then this rule is too noisy.
      "react-hooks/set-state-in-effect": "off",
      // We intentionally render presigned R2 URLs via <img> in the DICOM viewer
      // (Next.js Image optimization can't proxy presigned S3 GETs cheaply).
      "@next/next/no-img-element": "off",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
