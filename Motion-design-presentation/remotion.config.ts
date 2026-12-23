import { Config } from "@remotion/cli/config";
Config.setCodec("h264");
Config.setAudioCodec("aac");
Config.setConcurrency(2);
const browser = require("./scripts/browser.cjs");
if (browser) Config.setBrowserExecutable(browser);
