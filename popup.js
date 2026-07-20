let currentChannelData = null;

// Initialize on load
document.addEventListener('DOMContentLoaded', () => {
  getCurrentChannelInfo();
  
  document.getElementById('findBtn').addEventListener('click', findSimilarChannels);
});

function getCurrentChannelInfo() {
  chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
    if (!tabs[0]) return;
    
    const url = tabs[0].url;
    if (!url || !url.includes('youtube.com')) {
      showCurrentChannel(null);
      showStatus('Please open a YouTube channel page', 'error');
      return;
    }

    // Extract channel handle or ID from URL
    const channelMatch = url.match(/(?:@([^/?]+)|\/channel\/([^/?]+)|\/c\/([^/?]+)|\/user\/([^/?]+))/);
    
    if (channelMatch) {
      const channelIdentifier = channelMatch[1] || channelMatch[2] || channelMatch[3] || channelMatch[4];
      
      // Get channel info from page
      chrome.tabs.sendMessage(tabs[0].id, {action: 'getChannelData'}, (response) => {
        if (chrome.runtime.lastError) {
          console.log('Error:', chrome.runtime.lastError);
          showCurrentChannel({url: url, identifier: channelIdentifier});
          return;
        }
        
        if (response && response.data) {
          currentChannelData = response.data;
          showCurrentChannel(currentChannelData);
        } else {
          showCurrentChannel({url: url, identifier: channelIdentifier});
        }
      });
    } else {
      showCurrentChannel(null);
      showStatus('Navigate to a channel page (e.g., youtube.com/@channelname)', 'error');
    }
  });
}

function showCurrentChannel(data) {
  const container = document.getElementById('currentChannel');
  
  if (!data) {
    container.innerHTML = `
      <div class="current-channel">
        <div class="channel-thumb">❌</div>
        <div class="channel-info">
          <div class="channel-name">No channel detected</div>
          <div class="channel-url">Open a YouTube channel page</div>
        </div>
      </div>
    `;
    document.getElementById('findBtn').disabled = true;
    return;
  }

  const thumb = data.thumbnail || '';
  const name = data.name || data.identifier || 'Channel';
  const handle = data.handle || data.identifier || '';
  
  container.innerHTML = `
    <div class="current-channel">
      <div class="channel-thumb">
        ${thumb ? `<img src="${thumb}" alt="Channel">` : '📺'}
      </div>
      <div class="channel-info">
        <div class="channel-name">${name}</div>
        <div class="channel-url">@${handle}</div>
      </div>
    </div>
  `;
  
  document.getElementById('findBtn').disabled = false;
}

async function findSimilarChannels() {
  if (!currentChannelData && !currentChannelData?.identifier) {
    showStatus('No channel detected. Refresh the page and try again.', 'error');
    return;
  }

  showStatus('Searching for similar channels...', 'loading');
  document.getElementById('results').innerHTML = '';

  const searchQuery = currentChannelData.name || currentChannelData.identifier;
  
  // Create search URLs for similar channels
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery + ' similar channels')}&sp=EgIQAg%253D%253D`;
  
  try {
    // Open search in background tab
    chrome.tabs.create({url: searchUrl, active: false}, (tab) => {
      setTimeout(() => {
        chrome.scripting.executeScript({
          target: {tabId: tab.id},
          func: scrapeYouTubeChannels
        }, (results) => {
          chrome.tabs.remove(tab.id);
          
          if (results && results[0] && results[0].result && results[0].result.length > 0) {
            displayResults(results[0].result);
          } else {
            // Fallback: Try alternative search
            tryAlternativeSearch(searchQuery);
          }
        });
      }, 4000); // Wait for page to load
    });
  } catch (err) {
    showStatus('Error: ' + err.message, 'error');
  }
}

function tryAlternativeSearch(query) {
  const altUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent('channels like ' + query)}&sp=EgIQAg%253D%253D`;
  
  chrome.tabs.create({url: altUrl, active: false}, (tab) => {
    setTimeout(() => {
      chrome.scripting.executeScript({
        target: {tabId: tab.id},
        func: scrapeYouTubeChannels
      }, (results) => {
        chrome.tabs.remove(tab.id);
        
        if (results && results[0] && results[0].result && results[0].result.length > 0) {
          displayResults(results[0].result);
        } else {
          showManualOptions(query);
        }
      });
    }, 4000);
  });
}

function scrapeYouTubeChannels() {
  const channels = [];
  const elements = document.querySelectorAll('ytd-channel-renderer');
  
  elements.forEach((el, idx) => {
    if (idx >= 15) return; // Limit to 15 channels
    
    try {
      const thumbnail = el.querySelector('#img')?.src || el.querySelector('img')?.src;
      const nameEl = el.querySelector('#channel-title');
      const name = nameEl?.textContent?.trim();
      const subsEl = el.querySelector('#subscribers');
      const subs = subsEl?.textContent?.trim();
      const linkEl = el.querySelector('a#main-link');
      const url = linkEl?.href;
      const descEl = el.querySelector('#description-text');
      const desc = descEl?.textContent?.trim();
      const videoCountEl = el.querySelector('#video-count');
      const videoCount = videoCountEl?.textContent?.trim();
      
      if (name && url) {
        channels.push({
          name,
          thumbnail: thumbnail || '',
          subscribers: subs || 'N/A',
          videoCount: videoCount || '',
          description: desc || '',
          url
        });
      }
    } catch (e) {
      console.log('Error parsing channel:', e);
    }
  });
  
  return channels;
}

function displayResults(channels) {
  const container = document.getElementById('results');
  
  let html = '<div class="results-container">';
  html += `<div class="results-header">📊 Found ${channels.length} Similar Channels</div>`;
  
  channels.forEach(ch => {
    html += `
      <div class="channel-card" onclick="window.open('${ch.url}', '_blank')">
        <div class="card-thumb">
          ${ch.thumbnail ? `<img src="${ch.thumbnail}" alt="${ch.name}">` : '📺'}
        </div>
        <div class="card-info">
          <div class="card-title">${ch.name}</div>
          <div class="card-stats">
            <div class="stat-item">
              <span>👥</span>
              <span>${ch.subscribers}</span>
            </div>
            ${ch.videoCount ? `
              <div class="stat-item">
                <span>🎬</span>
                <span>${ch.videoCount}</span>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  });
  
  html += '</div>';
  
  container.innerHTML = html;
  showStatus('✅ Click any channel to visit!', 'success');
}

function showManualOptions(query) {
  const options = [
    {
      name: 'Search: Similar to ' + query,
      stats: 'YouTube Channel Search',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' similar channels')}&sp=EgIQAg%253D%253D`
    },
    {
      name: 'Search: Channels like ' + query,
      stats: 'Alternative Search',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent('channels like ' + query)}&sp=EgIQAg%253D%253D`
    },
    {
      name: query + ' niche research',
      stats: 'Niche Analysis',
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' niche')}&sp=EgIQAg%253D%253D`
    }
  ];
  
  let html = '<div class="results-container">';
  html += '<div class="results-header">🔍 Search Options</div>';
  
  options.forEach(opt => {
    html += `
      <div class="channel-card" onclick="window.open('${opt.url}', '_blank')">
        <div class="card-thumb">🔎</div>
        <div class="card-info">
          <div class="card-title">${opt.name}</div>
          <div class="card-stats">
            <div class="stat-item">${opt.stats}</div>
          </div>
        </div>
      </div>
    `;
  });
  
  html += '</div>';
  
  document.getElementById('results').innerHTML = html;
  showStatus('💡 Click to search manually', 'success');
}

function showStatus(msg, type) {
  const status = document.getElementById('status');
  
  if (type === 'loading') {
    status.innerHTML = `
      <div class="loading">
        <div class="spinner"></div>
        <div>${msg}</div>
      </div>
    `;
  } else {
    status.innerHTML = `<div class="status-msg ${type}">${msg}</div>`;
  }
}

const memoize = (fn) => {
  const cache = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (cache.has(key)) return cache.get(key);
    const result = fn(...args);
    cache.set(key, result);
    return result;
  };
};


const queryParams = (params) =>
  '?' + new URLSearchParams(params).toString();


const memoize = (fn) => {
  const cache = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (cache.has(key)) return cache.get(key);
    const result = fn(...args);
    cache.set(key, result);
    return result;
  };
};


const toKebabCase = (str) =>
  str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();


const capitalize = (str) =>
  str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();


const range = (start, end, step = 1) => {
  const result = [];
  for (let i = start; i < end; i += step) result.push(i);
  return result;
};


const toKebabCase = (str) =>
  str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();


const formatDate = (date, locale = 'en-US', options = {}) =>
  new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: 'short', day: 'numeric',
    ...options,
  }).format(new Date(date));


const capitalize = (str) =>
  str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();


const pipe = (...fns) => (value) => fns.reduce((v, fn) => fn(v), value);


const setNestedValue = (obj, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((acc, key) => (acc[key] = acc[key] || {}), obj);
  target[last] = value;
  return obj;
};


const debounce = (fn, delay) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
};


const compose = (...fns) => (value) => fns.reduceRight((v, fn) => fn(v), value);


const copyToClipboard = async (text) => {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
  } else {
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }
};


async function fetchJSON(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  return res.json();
}


const toCamelCase = (str) =>
  str.replace(/[-_](.)/g, (_, c) => c.toUpperCase());


const parseQueryString = (search = window.location.search) =>
  Object.fromEntries(new URLSearchParams(search));


const memoize = (fn) => {
  const cache = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (cache.has(key)) return cache.get(key);
    const result = fn(...args);
    cache.set(key, result);
    return result;
  };
};


const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);


const formatCurrency = (amount, currency = 'USD', locale = 'en-US') =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);


const formatCurrency = (amount, currency = 'USD', locale = 'en-US') =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);


const flatten = (arr, depth = 1) => arr.flat(depth);


const formatCurrency = (amount, currency = 'USD', locale = 'en-US') =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);


const deepClone = (obj) => JSON.parse(JSON.stringify(obj));


const throttle = (fn, limit) => {
  let inThrottle;
  return (...args) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
};


class EventEmitter {
  constructor() { this._events = {}; }
  on(event, listener) {
    (this._events[event] = this._events[event] || []).push(listener);
    return this;
  }
  off(event, listener) {
    this._events[event] = (this._events[event] || []).filter(l => l !== listener);
    return this;
  }
  emit(event, ...args) {
    (this._events[event] || []).forEach(l => l(...args));
    return this;
  }
}


const compose = (...fns) => (value) => fns.reduceRight((v, fn) => fn(v), value);


const groupBy = (arr, key) =>
  arr.reduce((acc, item) => {
    const k = typeof key === 'function' ? key(item) : item[key];
    (acc[k] = acc[k] || []).push(item);
    return acc;
  }, {});


const parseQueryString = (search = window.location.search) =>
  Object.fromEntries(new URLSearchParams(search));


const parseQueryString = (search = window.location.search) =>
  Object.fromEntries(new URLSearchParams(search));


const setNestedValue = (obj, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((acc, key) => (acc[key] = acc[key] || {}), obj);
  target[last] = value;
  return obj;
};


const throttle = (fn, limit) => {
  let inThrottle;
  return (...args) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
};


const debounce = (fn, delay) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
};


class EventEmitter {
  constructor() { this._events = {}; }
  on(event, listener) {
    (this._events[event] = this._events[event] || []).push(listener);
    return this;
  }
  off(event, listener) {
    this._events[event] = (this._events[event] || []).filter(l => l !== listener);
    return this;
  }
  emit(event, ...args) {
    (this._events[event] || []).forEach(l => l(...args));
    return this;
  }
}


const sleep = (ms) => new Promise((res) => setTimeout(res, ms));


const omit = (obj, keys) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));


const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);


const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);


const range = (start, end, step = 1) => {
  const result = [];
  for (let i = start; i < end; i += step) result.push(i);
  return result;
};


const compose = (...fns) => (value) => fns.reduceRight((v, fn) => fn(v), value);


const getNestedValue = (obj, path, fallback = undefined) =>
  path.split('.').reduce((acc, key) => acc?.[key], obj) ?? fallback;


const storage = {
  get: (key, fallback = null) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  set: (key, value) => localStorage.setItem(key, JSON.stringify(value)),
  remove: (key) => localStorage.removeItem(key),
};


const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);


const toCamelCase = (str) =>
  str.replace(/[-_](.)/g, (_, c) => c.toUpperCase());


async function fetchJSON(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  return res.json();
}


const range = (start, end, step = 1) => {
  const result = [];
  for (let i = start; i < end; i += step) result.push(i);
  return result;
};


const scrollToTop = (smooth = true) =>
  window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });

// [2026-05-05 10:17:00]
// update

// [2026-05-29 09:00:00]
// update

// [2026-05-29 10:17:00]
// update

// [2026-05-29 11:34:00]
// update

// [2026-06-13 09:00:00]
// update

// [2026-06-13 10:17:00]
// update

// [2026-06-13 11:34:00]
// update

// [2026-06-19 09:00:00]
// update

// [2026-06-19 10:17:00]
// update

// [2026-06-27 09:00:00]
// update

// [2026-07-05 10:17:00]
// update

// [2026-07-05 11:34:00]
// update

// [2026-03-31 09:00:00]
// update

// [2026-04-02 10:17:00]
// update

// [2026-03-09 10:17:00]
// update

// [2026-03-09 11:34:00]
// update

// [2026-04-22 09:00:00]
// update

// [2026-05-31 10:17:00]
// update

// [2026-07-01 09:00:00]
// update

// [2026-07-01 10:17:00]
// update

// [2026-07-20 10:17:00]
// update
