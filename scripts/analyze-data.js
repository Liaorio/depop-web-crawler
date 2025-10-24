const fs = require('fs');
const path = require('path');
const config = require('../src/config');

function analyzeData() {
  const dataPath = path.join(config.paths.outputDir, 'depop_items.json');
  
  if (!fs.existsSync(dataPath)) {
    console.log('No data file found. Run the crawler first.');
    return;
  }

  const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  
  console.log('=== DATA ANALYSIS ===');
  console.log(`Total items: ${data.length}`);
  
  // Price analysis
  const prices = data
    .map(item => parseFloat(item.price?.replace(/[£$€¥]/g, '')) || 0)
    .filter(price => price > 0);
    
  if (prices.length > 0) {
    console.log(`Average price: £${(prices.reduce((a, b) => a + b) / prices.length).toFixed(2)}`);
    console.log(`Price range: £${Math.min(...prices)} - £${Math.max(...prices)}`);
  }
  
  // Seller analysis
  const sellers = data.map(item => item.seller).filter(Boolean);
  const uniqueSellers = [...new Set(sellers)];
  console.log(`Unique sellers: ${uniqueSellers.length}`);
}

if (require.main === module) {
  analyzeData();
}