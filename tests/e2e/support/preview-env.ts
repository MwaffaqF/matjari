// Loaded by playwright.preview.config.ts before the base config, so its `??=` defaults (and the
// web server it starts) see preview path mode on one host.
process.env.ROOT_DOMAIN = "localhost:3000";
process.env.PREVIEW_PATH_ROUTING = "true";
