import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "next-env.d.ts", "playwright-report/**", "test-results/**"] },
  ...next,
  ...typescript,
  {
    // The unrestricted key stays in src/server.
    files: ["src/**"],
    ignores: ["src/server/**", "src/app/account/actions.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "@/server/supabase", importNames: ["asServer"], message: "Only src/server and account deletion may bypass database rules." }],
      }],
    },
  },
  {
    // Employer code must have no way to reach candidate data. See docs/ARCHITECTURE.md.
    files: ["src/agents/bilal/**", "src/data/employer/**"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "@/server/supabase", importNames: ["asServer"], message: "Employer code never bypasses database rules." }],
        patterns: [{ group: ["**/data/candidate/**", "**/data/admin/**", "**/data/worker/**", "**/agents/sana/**"], message: "Employer code cannot use candidate, admin or worker data." }],
      }],
    },
  },
];
export default config;
