const fs = require('fs');
const path = require('path');

class Utils {
  static ensureDirectoryExists(dirPath) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  static sanitizeFilename(filename) {
    return filename.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  }

  static formatPrice(priceString) {
    if (!priceString) return null;
    const match = priceString.match(/[\d.,]+/);
    return match ? parseFloat(match[0].replace(',', '')) : null;
  }

  static generateTimestamp() {
    return new Date().toISOString().replace(/[:.]/g, '-');
  }

  static saveJSON(data, filepath) {
    Utils.ensureDirectoryExists(path.dirname(filepath));
    fs.writeFileSync(filepath, JSON.stringify(data, null, 2));
  }

  static loadJSON(filepath) {
    if (!fs.existsSync(filepath)) return null;
    return JSON.parse(fs.readFileSync(filepath, 'utf8'));
  }
}

module.exports = Utils;