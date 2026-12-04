// The suite asserts Vietnamese output, so every test file runs with TOKEN_RULES_LANG=vi (child processes inherit it).
// Must be imported first, before any lib module: the language is cached when lib/i18n.mjs first resolves it.
process.env.TOKEN_RULES_LANG = 'vi';
