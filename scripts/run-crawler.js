#!/usr/bin/env node
const DepopCrawler = require('../src/crawler');
const config = require('../src/config');

async function main() {
  const args = process.argv.slice(2);
  const isDev = args.includes('--dev');
  
  if (isDev) {
    console.log('Running in development mode...');
    process.env.HEADLESS = 'false';
  }

  const crawler = new DepopCrawler();
  
  try {
    await crawler.crawl();
    await crawler.saveToFile();
    await crawler.saveToCSV();
    console.log('Crawling completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('Crawling failed:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}