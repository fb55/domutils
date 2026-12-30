import { builtinModules } from "node:module";

import { defineConfig } from "oxlint";

import manifest from "./package.json" with { type: "json" };

const dependencyGroups: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
} = manifest;
const publishedImports = [
    "**",
    "!./**",
    "!../**",
    ...[
        manifest.name,
        ...Object.keys({
            ...dependencyGroups.dependencies,
            ...dependencyGroups.optionalDependencies,
            ...dependencyGroups.peerDependencies,
        }),
    ].map((name) => `!${name}{,/**}`),
];
const toolingImports = [
    ...publishedImports,
    "!node:*{,/**}",
    ...[
        ...builtinModules,
        ...Object.keys(dependencyGroups.devDependencies ?? {}),
    ].map((name) => `!${name}{,/**}`),
];

/**
 * Rules turned off (each group says why they do not fit this code).
 *
 * @param rules - The names of the rules.
 * @returns The rules, each turned off.
 */
function off(...rules: string[]): Record<string, "off"> {
    return Object.fromEntries(rules.map((rule) => [rule, "off"]));
}

export default defineConfig({
    plugins: [
        "eslint",
        "typescript",
        "unicorn",
        "oxc",
        "import",
        "jsdoc",
        "node",
        "promise",
        "vitest",
    ],
    // Enable these categories broadly and opt in to restriction rules individually.
    categories: {
        correctness: "error",
        suspicious: "error",
        pedantic: "error",
        perf: "error",
        style: "error",
    },
    options: { typeAware: true, reportUnusedDisableDirectives: "error" },
    rules: {
        "no-restricted-imports": [
            "error",
            {
                patterns: [
                    {
                        group: toolingImports,
                        message:
                            "Declare tooling dependencies in package.json before importing them.",
                    },
                ],
            },
        ],
        "jsdoc/check-tag-names": ["error", { definedTags: ["category"] }],
        eqeqeq: ["error", "smart"],
        "one-var": ["error", "never"],
        "func-style": ["error", "declaration", { allowTypeAnnotation: true }],
        // Contradicts func-style, which asks for declarations. In a module, one in a block is scoped to that block.
        "no-inner-declarations": [
            "error",
            "functions",
            { blockScopedFunctions: "allow" },
        ],
        "prefer-destructuring": ["error", { object: true, array: false }],
        yoda: ["error", "never"],
        curly: ["error", "multi-line"],
        "no-unused-vars": [
            "error",
            { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
        ],
        "typescript/explicit-member-accessibility": [
            "error",
            { accessibility: "no-public" },
        ],
        "typescript/explicit-function-return-type": "error",
        "typescript/no-confusing-void-expression": [
            "error",
            { ignoreArrowShorthand: true },
        ],
        "typescript/no-unnecessary-condition": [
            "error",
            { allowConstantLoopConditions: "only-allowed-literals" },
        ],
        "vitest/consistent-test-filename": [
            "error",
            { pattern: String.raw`\.spec\.ts$` },
        ],
        "vitest/consistent-test-it": ["error", { fn: "it" }],

        // Opt in to individual restriction rules.
        "no-alert": "error",
        "no-console": "error",
        "no-div-regex": "error",
        "no-empty": "error",
        "no-empty-function": "error",
        "no-implicit-globals": "error",
        "no-proto": "error",
        "no-regex-spaces": "error",
        "no-restricted-globals": "error",
        "no-restricted-properties": "error",
        "no-sequences": "error",
        "no-var": "error",
        "no-void": "error",
        "unicode-bom": "error",
        "import/extensions": "error",
        "import/no-amd": "error",
        "import/no-commonjs": "error",
        "import/no-cycle": "error",
        "import/no-dynamic-require": "error",
        "import/no-webpack-loader-syntax": "error",
        "import/unambiguous": "error",
        "jsdoc/check-access": "error",
        "node/handle-callback-err": "error",
        "node/no-new-require": "error",
        "node/no-path-concat": "error",
        "node/no-process-env": "error",
        "oxc/bad-bitwise-operator": "error",
        "oxc/no-barrel-file": "error",
        "promise/catch-or-return": "error",
        "promise/spec-only": "error",
        "typescript/explicit-module-boundary-types": "error",
        "typescript/no-dynamic-delete": "error",
        "typescript/no-empty-object-type": "error",
        "typescript/no-explicit-any": "error",
        "typescript/no-import-type-side-effects": "error",
        "typescript/no-invalid-void-type": "error",
        "typescript/no-namespace": "error",
        "typescript/no-non-null-assertion": "error",
        "typescript/no-require-imports": "error",
        "typescript/no-restricted-types": "error",
        "typescript/no-var-requires": "error",
        "typescript/prefer-literal-enum-member": "error",
        "typescript/use-unknown-in-catch-callback-variable": "error",
        "unicorn/no-abusive-eslint-disable": "error",
        "unicorn/no-anonymous-default-export": "error",
        "unicorn/no-array-for-each": "error",
        "unicorn/no-document-cookie": "error",
        "unicorn/no-length-as-slice-end": "error",
        "unicorn/no-magic-array-flat-depth": "error",
        "unicorn/no-process-exit": "error",
        "unicorn/prefer-modern-math-apis": "error",
        "unicorn/prefer-module": "error",
        "unicorn/prefer-node-protocol": "error",
        "unicorn/prefer-number-properties": "error",

        // Array offsets, traversal limits, and position flags are intentional literals.
        ...off("no-magic-numbers", "id-length"),
        // Null is part of the public traversal and query APIs.
        ...off("unicorn/no-null"),
        // Modern syntax and the runtime's features are fine.
        ...off("no-continue", "no-ternary", "import/no-nodejs-modules"),
        "typescript/require-await": "error",
        // Sizes, and orders that do not follow the code's structure.
        ...off(
            "max-params",
            "max-statements",
            "max-lines",
            "max-lines-per-function",
            "sort-keys",
            "init-declarations",
        ),
        // Title capitalization does not affect assertions.
        ...off("vitest/prefer-lowercase-title"),
        // Oxfmt orders imports. Leave export order and module structure to each file.
        ...off(
            "sort-imports",
            "import/consistent-type-specifier-style",
            "import/no-named-export",
            "import/group-exports",
            "import/exports-last",
        ),
        // Contradicts oxfmt, which writes hex digits in lowercase.
        ...off("unicorn/number-literal-case"),
        // TypeScript declares types for parameters and returns.
        ...off("jsdoc/require-param-type", "jsdoc/require-returns-type"),
        // Keep existing parameter types.
        ...off("typescript/prefer-readonly-parameter-types"),
        // Keep Vitest's explicit imports and direct assertions.
        ...off(
            "vitest/prefer-expect-assertions",
            "vitest/no-importing-vitest-globals",
            "vitest/prefer-describe-function-title",
        ),
        // Contradicts vitest/require-hook, which asks for setup in hooks.
        ...off("vitest/no-hooks"),
        // Existing suites use structural assertions.
        ...off(
            "vitest/prefer-strict-equal",
            "vitest/max-expects",
            "vitest/prefer-to-be-truthy",
            "vitest/prefer-to-be-falsy",
        ),
    },
    overrides: [
        {
            // The published DOM utilities also run in browsers.
            files: ["src/**/*.ts"],
            excludeFiles: ["**/*.spec.ts", "src/__fixtures__/**"],
            rules: {
                "import/no-nodejs-modules": "error",
                "no-restricted-imports": [
                    "error",
                    {
                        patterns: [
                            {
                                group: publishedImports,
                                message:
                                    "Published source may only import runtime dependencies.",
                            },
                        ],
                    },
                ],
            },
        },
        {
            // Feeds treat empty and missing strings alike: either way, the field is absent.
            files: ["src/feeds.ts"],
            rules: {
                "typescript/strict-boolean-expressions": [
                    "error",
                    { allowNullableString: true },
                ],
            },
        },
        {
            // Test helpers use inferred return types and fixture casts.
            files: ["**/*.spec.ts"],
            rules: off(
                "typescript/explicit-function-return-type",
                "typescript/no-unsafe-type-assertion",
                "unicorn/consistent-function-scoping",
            ),
        },
    ],
});
