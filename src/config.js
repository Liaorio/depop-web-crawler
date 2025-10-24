require('dotenv').config();

module.exports = {
  browser: {
    headless: process.env.HEADLESS === 'true',
    viewport: {
      width: parseInt(process.env.VIEWPORT_WIDTH) || 1366,
      height: parseInt(process.env.VIEWPORT_HEIGHT) || 768
    },
    timeout: parseInt(process.env.PAGE_TIMEOUT) || 30000
  },
  crawler: {
    maxScrollAttempts: parseInt(process.env.MAX_SCROLL_ATTEMPTS) || 10,
    scrollDelay: parseInt(process.env.SCROLL_DELAY) || 2000,
    requestDelay: parseInt(process.env.REQUEST_DELAY) || 1000
  },
  paths: {
    outputDir: process.env.OUTPUT_DIR || './data',
    logDir: process.env.LOG_DIR || './logs',
    screenshotDir: './screenshots'
  }
};