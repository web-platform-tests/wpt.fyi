import globals from "globals";
import path from "node:path";
import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import { FlatCompat } from "@eslint/eslintrc";
import { configs as litConfigs } from "eslint-plugin-lit";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const compat = new FlatCompat({
    baseDirectory: __dirname,
    recommendedConfig: js.configs.recommended,
    allConfig: js.configs.all
});

export default [...compat.extends("eslint:recommended"), {
    languageOptions: {
        globals: {
            ...globals.browser,
            ...globals.mocha,
        },

        ecmaVersion: 2024,
        sourceType: "module",
    },

    files: ["components/**/*.js", "views/**/*.js"],
    rules: {
        "brace-style": ["error", "1tbs"],
        curly: ["error", "all"],
        eqeqeq: ["error", "always"],
        "func-call-spacing": ["error", "never"],
        indent: ["error", 2],
        "linebreak-style": ["error", "unix"],

        "no-console": ["error", {
            allow: ["assert"],
        }],

        "no-mixed-spaces-and-tabs": ["error"],
        "no-redeclare": ["error"],
        "no-trailing-spaces": ["error"],
        quotes: ["error", "single"],
        semi: ["error", "always"],
        "space-before-function-paren": ["error", "never"],
        strict: ["error", "global"],
        yoda: ["error"],
    },
}, {
    // Check the Lit templates, and keep Polymer and Vaadin out.
    files: ["components/**/*.js", "views/**/*.js"],
    plugins: litConfigs["flat/recommended"].plugins,
    rules: {
        ...litConfigs["flat/recommended"].rules,
        "no-restricted-imports": ["error", {
            patterns: [{
                regex: "(^|/)@(polymer|vaadin)/",
                message: "Polymer and Vaadin were replaced with Lit and native HTML (#2986). Don't add them back.",
            }],
        }],
    },
}];