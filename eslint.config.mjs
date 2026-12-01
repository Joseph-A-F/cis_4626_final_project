import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const noLongChainsSelector =
  "CallExpression > MemberExpression > CallExpression > MemberExpression > CallExpression";

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/node_modules/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      "@stylistic": stylistic,
    },
    rules: {
      // Require braces and multi-line clarity for control flow
      "curly": ["error", "all"],

      // Prevent complex or redundant ternaries
      "no-nested-ternary": "error",
      "no-unneeded-ternary": "error",

      // Keep statements and chained calls readable across multiple lines
      "@stylistic/max-statements-per-line": ["error", { max: 1 }],
      "@stylistic/newline-per-chained-call": ["error", { ignoreChainWithDepth: 1 }],

      // Discourage deep function chains
      "no-restricted-syntax": [
        "error",
        {
          selector: noLongChainsSelector,
          message: "Avoid long function chains; break into named intermediate variables.",
        },
      ],
    },
  },
  // Prefer explicit if/else statements or helper functions over ternary operators in all TypeScript and JSX files
  {
    files: ["server/**/*.ts", "client/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "ConditionalExpression",
          message: "Use an if/else statement or helper function instead of a ternary operator.",
        },
        {
          selector: noLongChainsSelector,
          message: "Avoid long function chains; break into named intermediate variables.",
        },
      ],
    },
  },
  // Client (React + browser globals)
  {
    files: ["client/**/*.{ts,tsx}"],
    languageOptions: {
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: reactHooks.configs.recommended.rules,
  },
  // Server (Node globals)
  {
    files: ["server/**/*.ts"],
    languageOptions: {
      globals: globals.node,
    },
  },
  // Tests: allow idiomatic two-step assertion chains like expect(x).toBe(y) while enforcing all other rules
  {
    files: ["**/tests/**/*.ts"],
    rules: {
      "@stylistic/newline-per-chained-call": ["error", { ignoreChainWithDepth: 2 }],
    },
  }
);
