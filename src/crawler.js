const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const selector = require('./selector');

class DepopCrawler {
  constructor() {
    this.browser = null;
    this.page = null;
    this.items = [];
  }

  async init() {
    console.log('Initializing browser...');

    try {
      // First, let's try a more conservative approach
      this.browser = await puppeteer.launch({
        headless: false, // Start with headless to avoid display issues
        defaultViewport: null,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--single-process', // This often helps with connection issues
          '--no-zygote',
          '--disable-gpu'
        ],
        timeout: 30000 // Reduced timeout
      });

      // Add error handlers immediately
      this.browser.on('disconnected', () => {
        console.warn('⚠️  Browser disconnected unexpectedly');
      });

      this.browser.on('targetcreated', () => {
        console.log('🎯 New target created');
      });

      this.page = await this.browser.newPage();

      // Set reasonable timeouts
      this.page.setDefaultTimeout(30000);
      this.page.setDefaultNavigationTimeout(30000);

      // Add page error handlers
      this.page.on('error', (error) => {
        console.error('❌ Page error:', error.message);
      });

      this.page.on('pageerror', (error) => {
        console.error('❌ Page script error:', error.message);
      });

      // Set user agent
      await this.page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

      // Set viewport
      await this.page.setViewport({ width: 1366, height: 768 });

      // Test the connection with a simple page
      console.log('🧪 Testing browser connection...');
      await this.page.goto('data:text/html,<h1>Connection Test</h1>', {
        waitUntil: 'domcontentloaded',
        timeout: 10000
      });

      console.log('✅ Browser initialized successfully');

    } catch (error) {
      console.error('❌ Failed to initialize browser:', error.message);

      // Try to clean up if initialization failed
      try {
        if (this.browser) {
          await this.browser.close();
        }
      } catch (cleanupError) {
        console.warn('⚠️  Error during cleanup:', cleanupError.message);
      }

      throw new Error(`Browser initialization failed: ${error.message}`);
    }
  }

  async scrollToLoadMore() {
    console.log('📜 Scrolling to load more items...');

    try {
      let previousHeight = 0;
      let currentHeight = await this.page.evaluate('document.body.scrollHeight');
      let scrollAttempts = 0;
              const maxScrollAttempts = 5; // Increased to load more items

      while (previousHeight !== currentHeight && scrollAttempts < maxScrollAttempts) {
        previousHeight = currentHeight;

        // Scroll with a more gradual approach
        await this.page.evaluate(() => {
          window.scrollTo({
            top: document.body.scrollHeight,
            behavior: 'smooth'
          });
        });

        // Wait for content to load
        await this.sleep(3000);

        // Check if browser is still connected
        if (!this.browser.connected) {
          throw new Error('Browser connection lost during scrolling');
        }

        currentHeight = await this.page.evaluate('document.body.scrollHeight');
        scrollAttempts++;

        console.log(`📍 Scroll attempt ${scrollAttempts}, height: ${currentHeight}`);

        // Look for loading indicators
        try {
          const loadingElements = await this.page.$$('.loading, [data-testid="loading"], .spinner');
          if (loadingElements.length > 0) {
            console.log('⏳ Waiting for loading to complete...');
            await this.sleep(2000);
          }
        } catch (error) {
          // Ignore selector errors
        }
      }

      console.log(`✅ Scrolling completed after ${scrollAttempts} attempts`);
    } catch (error) {
      console.error('❌ Error during scrolling:', error.message);
      // Don't throw - continue with whatever we have
    }
  }

  async extractItems() {
    console.log('🔍 Extracting items...');

    try {
      // Wait for product cards, but don't fail if none found immediately
      try {
        await this.page.waitForSelector('[data-testid="product-card"]', {
          timeout: 10000
        });
        console.log('✅ Product cards found');
      } catch (error) {
        console.warn('⚠️  No product cards found immediately, proceeding anyway...');

        // Let's see what's actually on the page
        const url = await this.page.url();
        const title = await this.page.title();
        console.log(`Current URL: ${url}`);
        console.log(`Page title: ${title}`);
      }

      // First, get all product card links
      const productLinks = await this.page.evaluate(() => {
        const selectors = [
          '[data-testid="product-card"] a',
          '.product-card a',
          '.item-card a',
          '[class*="product"] a',
          '[class*="item"] a'
        ];

        let links = [];
        for (const selector of selectors) {
          const elements = document.querySelectorAll(selector);
          if (elements.length > 0) {
            links = Array.from(elements).map(el => el.href).filter(href => href);
            console.log(`Found ${links.length} product links with selector: ${selector}`);
            break;
          }
        }

        return links;
      });

      if (productLinks.length === 0) {
        console.warn('No product links found');
        return [];
      }

      console.log(`🔗 Found ${productLinks.length} product links to process`);

      const items = [];
      const maxItems = productLinks.length; // Process all found items

      for (let i = 0; i < maxItems; i++) {
        try {
          const productUrl = productLinks[i];
          console.log(`📄 Processing item ${i + 1}/${maxItems}: ${productUrl}`);

          // Navigate to product detail page
          await this.page.goto(productUrl, {
            waitUntil: 'domcontentloaded',
            timeout: 15000
          });

          // Wait a bit for the page to fully load
          await this.sleep(2000);

          // Extract detailed information from the product page
          const itemInfo = await this.page.evaluate(() => {
            // Get title from h1
            const titleElement = document.querySelector('h1');
            const title = titleElement ? titleElement.textContent.trim() : null;

            // Get price with aria-label="Price"
            const priceElement = document.querySelector('[aria-label="Price"]');
            const price = priceElement ? priceElement.textContent.trim() : null;

            // Get seller from div with data-testid="productPrimaryAttributes" and find <a> inside
            const sellerContainer = document.querySelector('[data-testid="productPrimaryAttributes"]');
            let seller = null;
            if (sellerContainer) {
              const sellerLink = sellerContainer.querySelector('a');
              seller = sellerLink ? sellerLink.textContent.trim() : null;
            }

            // Get image
            const imgElement = document.querySelector('img[src*="depop"], img[alt*="product"], img[data-testid*="image"]');
            const image = imgElement ? (imgElement.src || imgElement.dataset.src) : null;

            // Get product ID from URL or other sources
            const productId = window.location.pathname.split('/').pop() || 
                            document.querySelector('[data-product-id]')?.getAttribute('data-product-id') ||
                            `item-${Date.now()}`;

            return {
              id: productId,
              title: title || 'No title',
              price: price || 'No price',
              seller: seller || 'Unknown seller',
              image,
              link: window.location.href,
              scrapedAt: new Date().toISOString()
            };
          });

          // Only add if we have at least title or price
          if (itemInfo.title !== 'No title' || itemInfo.price !== 'No price') {
            items.push(itemInfo);
            console.log(`✅ Extracted: ${itemInfo.title} - ${itemInfo.price} by ${itemInfo.seller}`);
          } else {
            console.log(`⚠️  Skipped item ${i + 1} - insufficient data`);
          }

          // Small delay between requests to be respectful
          await this.sleep(1000);

        } catch (error) {
          console.error(`❌ Error processing item ${i + 1}:`, error.message);
          // Continue with next item
        }
      }

      console.log(`✅ Extracted ${items.length} items from detail pages`);
      return items;

    } catch (error) {
      console.error('❌ Error during item extraction:', error.message);
      return []; // Return empty array instead of throwing
    }
  }

  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async crawl() {
    try {
      await this.init();

      console.log('🌐 Navigating to Depop women\'s page...');
      await this.page.goto('https://www.depop.com/ca/category/womens/', {
        waitUntil: 'networkidle2',
        timeout: 30000
      });

      // Check if we successfully loaded the page
      const currentUrl = await this.page.url();
      const title = await this.page.title();
      console.log(`✅ Loaded: ${title} (${currentUrl})`);

      // Wait for initial content
      await this.sleep(5000);

      // Handle cookie consent
      try {
        console.log('🍪 Checking for cookie banner...');
        const cookieButton = await this.page.$(selector.depop.cookieAccept);
        if (cookieButton) {
          console.log(`🍪 Found cookie button with selector: ${selector.depop.cookieAccept}`);
          await cookieButton.click();
          await this.sleep(2000);
        }
      } catch (error) {
        console.log('🍪 No cookie banner found or already handled');
      }

      // Scroll to load more content
      await this.scrollToLoadMore();

      // Extract items
      this.items = await this.extractItems();

      if (this.items.length === 0) {
        console.warn('⚠️  No items extracted - the site structure might have changed');

        // Save a screenshot for debugging
        try {
          await this.page.screenshot({
            path: path.join(__dirname, 'debug-screenshot.png'),
            fullPage: true
          });
          console.log('📸 Debug screenshot saved as debug-screenshot.png');
        } catch (screenshotError) {
          console.warn('Could not save debug screenshot:', screenshotError.message);
        }
      } else {
        console.log(`🎉 Successfully extracted ${this.items.length} items`);
      }

      return this.items;

    } catch (error) {
      console.error('❌ Error during crawling:', error.message);

      // Save partial results if any
      if (this.items && this.items.length > 0) {
        console.log(`💾 Saving ${this.items.length} partial results...`);
        await this.saveToFile('depop_items_partial.json');
      }

      throw error;
    }
  }

  async saveToFile(filename = 'depop_items.json') {
    try {
      const filePath = path.join(__dirname, filename);
      fs.writeFileSync(filePath, JSON.stringify(this.items, null, 2));
      console.log(`💾 Data saved to ${filePath}`);
    } catch (error) {
      console.error('❌ Error saving to file:', error);
    }
  }

  async saveToCSV(filename = 'depop_items.csv') {
    if (this.items.length === 0) {
      console.warn('⚠️  No items to save to CSV');
      return;
    }

    try {
      const filePath = path.join(__dirname, filename);
      const headers = Object.keys(this.items[0]).join(',');
      const rows = this.items.map(item =>
        Object.values(item).map(value =>
          `"${String(value || '').replace(/"/g, '""')}"` // Escape quotes
        ).join(',')
      );

      const csvContent = [headers, ...rows].join('\n');
      fs.writeFileSync(filePath, csvContent);
      console.log(`📊 CSV data saved to ${filePath}`);
    } catch (error) {
      console.error('❌ Error saving to CSV:', error);
    }
  }

  async close() {
    console.log('🧹 Closing browser...');
    try {
      if (this.page && !this.page.isClosed()) {
        await this.page.close();
      }
      if (this.browser && this.browser.connected) {
        await this.browser.close();
      }
      console.log('✅ Browser closed successfully');
    } catch (error) {
      console.warn('⚠️  Error closing browser:', error.message);
    }
  }

  // Filtering and stats methods (unchanged)
  filterItems(filters = {}) {
    let filtered = [...this.items];

    if (filters.minPrice) {
      filtered = filtered.filter(item => {
        const price = parseFloat(item.price?.replace(/[£$€¥]/g, '')) || 0;
        return price >= filters.minPrice;
      });
    }

    if (filters.maxPrice) {
      filtered = filtered.filter(item => {
        const price = parseFloat(item.price?.replace(/[£$€¥]/g, '')) || 0;
        return price <= filters.maxPrice;
      });
    }

    if (filters.searchTerm) {
      const term = filters.searchTerm.toLowerCase();
      filtered = filtered.filter(item =>
        item.title?.toLowerCase().includes(term) ||
        item.seller?.toLowerCase().includes(term)
      );
    }

    return filtered;
  }

  getStats() {
    if (this.items.length === 0) return null;

    const prices = this.items
      .map(item => parseFloat(item.price?.replace(/[£$€¥]/g, '')) || 0)
      .filter(price => price > 0);

    const sellers = [...new Set(this.items.map(item => item.seller).filter(Boolean))];

    return {
      totalItems: this.items.length,
      totalSellers: sellers.length,
      averagePrice: prices.length ? (prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2) : 0,
      minPrice: prices.length ? Math.min(...prices) : 0,
      maxPrice: prices.length ? Math.max(...prices) : 0,
      scrapedAt: new Date().toISOString()
    };
  }
}

// Main execution function
async function main() {
  const crawler = new DepopCrawler();

  try {
    console.log('🚀 Starting Depop crawler...');

    const items = await crawler.crawl();

    if (items.length > 0) {
      // Save data in multiple formats
      await crawler.saveToFile();
      await crawler.saveToCSV();

      // Display statistics
      const stats = crawler.getStats();
      console.log('\n📊 === CRAWLING STATISTICS ===');
      console.log(`Total items found: ${stats.totalItems}`);
      console.log(`Unique sellers: ${stats.totalSellers}`);
      console.log(`Average price: £${stats.averagePrice}`);
      console.log(`Price range: £${stats.minPrice} - £${stats.maxPrice}`);

      // Show sample items
      console.log('\n🛍️  === SAMPLE ITEMS ===');
      items.slice(0, 5).forEach((item, index) => {
        console.log(`${index + 1}. ${item.title} - ${item.price} by ${item.seller}`);
      });

      // Example of filtering
      const expensiveItems = crawler.filterItems({ minPrice: 50 });
      console.log(`\n💰 Found ${expensiveItems.length} items over £50`);
    } else {
      console.log('❌ No items were extracted. Please check the debug screenshot for more information.');
    }

    // 新增逻辑：如果文件不存在则创建空文件
    const jsonPath = path.join(__dirname, 'depop_items.json');
    const csvPath = path.join(__dirname, 'depop_items.csv');
    if (!fs.existsSync(jsonPath)) {
      fs.writeFileSync(jsonPath, '[]');
      console.log('🆕 Created empty depop_items.json');
    }
    if (!fs.existsSync(csvPath)) {
      fs.writeFileSync(csvPath, 'id,title,price,seller,image,link,scrapedAt\n');
      console.log('🆕 Created empty depop_items.csv');
    }

  } catch (error) {
    console.error('❌ Crawling failed:', error.message);
    console.error('🔍 Full error:', error);
  } finally {
    await crawler.close();
    console.log('🏁 Process completed');
  }
}

// Proper exports
module.exports = DepopCrawler;

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('💥 Unhandled error:', error);
    process.exit(1);
  });
}