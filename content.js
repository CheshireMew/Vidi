/**
 * Vidi - Content Script
 * Mode: Visual Marker (Silent Observer)
 * 
 * Features:
 * 1. Scans visible links.
 * 2. Injects "V" marker for visited links.
 * 3. Blocking/Overlay is DISABLED by default (Toggleable via const).
 */

const LOG_PREFIX = "[Vidi] ";

// --- 1. INTERSECTION OBSERVER (Lazy Check) ---
// We only check links when they scroll into view. This answers: "Is pre-reading necessary?" -> No.

const visibleLinkObserver = new IntersectionObserver((entries) => {
    // Collect links that just appeared
    const visibleLinks = [];
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            visibleLinks.push(entry.target);
            visibleLinkObserver.unobserve(entry.target); // Check once, then ignore
        }
    });

    if (visibleLinks.length > 0) {
        checkVisibilityBatch(visibleLinks);
    }
}, { rootMargin: '200px' }); // Pre-load 200px before scrolling into view

// --- 2. REGISTRATION (Connect DOM to Observer) ---

// --- 2. REGISTRATION (Connect DOM to Observer) ---

// --- CONFIGURATION ---

const STRATEGY = {
    BLACKLIST: 'blacklist',
    FULL_ACCESS: 'full_access',
    EXTERNAL_ONLY: 'external_only' // Default
};

// Hardcoded Defaults (Fallback)
const DEFAULT_CONFIG = {
    BLACKLIST: [
        'x.com', 'twitter.com', 'web.telegram.org', 'telegram.org'
    ],
    FULL_ACCESS: [
        'wikipedia.org', 'github.com', 'youtube.com', 'stackoverflow.com',
        'reddit.com', 'news.ycombinator.com', 'bilibili.com', 'zhihu.com',
        'localhost', '127.0.0.1' // Dev work
    ]
};

let currentStrategy = STRATEGY.EXTERNAL_ONLY; // Default

// --- 2. REGISTRATION (Connect DOM to Observer) ---

function registerLinks() {
    const hostname = window.location.hostname;

    // Strategy Check (Already computed in init/startVidi)
    if (currentStrategy === STRATEGY.BLACKLIST) return;

    const isFullAccess = (currentStrategy === STRATEGY.FULL_ACCESS);

    // Find links that we haven't tracked yet
    const rawLinks = document.querySelectorAll('a[href]:not([data-vidi-registered])');
    
    rawLinks.forEach(el => {
        el.setAttribute('data-vidi-registered', 'true'); // Flag to prevent re-processing
        
        try {
            const url = new URL(el.href);
            const isInternal = url.hostname.includes(hostname) || hostname.includes(url.hostname);

            // GITHUB SPECIAL: Repo filter 
            if (hostname === 'github.com' && isFullAccess) {
                if (isInternal) {
                    const isRepoContent = /^\/[^\/]+\/[^\/]+(\/(blob|tree)\/.+)?\/?$/.test(url.pathname);
                    if (!isRepoContent) return; 
                }
            }
            // STANDARD FILTER
            else if (!isFullAccess && isInternal) {
                 return; // Skip internal links in External Only mode
            }
        } catch(e) { return; }

        visibleLinkObserver.observe(el);
    });
}

// Watch for DOM changes to register new links
let debounceTimer = null;
const observer = new MutationObserver((mutations) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        registerLinks();
        debounceTimer = null;
    }, 300);
});

// 1. [Fast Overlay] Check immediately on load
(function init() {
    // 1. Check Global Switch & Domain Settings
    chrome.storage.local.get(['vidi_enabled', 'vidi_domain_settings'], (result) => {
        // Global Switch
        if (result.vidi_enabled === false) return;

        const hostname = window.location.hostname;
        const domainSettings = result.vidi_domain_settings || {};
        
        // 2. Determine Strategy
        // Priority: User Setting > Hardcoded Defaults > Default (External Only)
        let userSetting = null;
        for (const [domain, strategy] of Object.entries(domainSettings)) {
            if (hostname.includes(domain)) {
                userSetting = strategy;
                break;
            }
        }

        if (userSetting) {
            currentStrategy = userSetting;
        } else {
            // Fallback to Hardcoded
            if (DEFAULT_CONFIG.BLACKLIST.some(d => hostname.includes(d))) currentStrategy = STRATEGY.BLACKLIST;
            else if (DEFAULT_CONFIG.FULL_ACCESS.some(d => hostname.includes(d))) currentStrategy = STRATEGY.FULL_ACCESS;
            else currentStrategy = STRATEGY.EXTERNAL_ONLY;
        }

        if (currentStrategy === STRATEGY.BLACKLIST) return;

        startVidi();
    });
})();

// Listen for dynamic changes
chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local') return;

    if (changes.vidi_enabled) {
        if (changes.vidi_enabled.newValue === true) window.location.reload();
        else stopVidi();
    }
    // If strategy changed, reload page to apply cleanly
    if (changes.vidi_domain_settings) {
         window.location.reload();
    }
});

function startVidi() {
    injectStyles();

    if (window.requestIdleCallback) {
        window.requestIdleCallback(() => registerLinks());
    } else {
        setTimeout(registerLinks, 1000);
    }
    
    // Start Observer
    observer.observe(document.body, { childList: true, subtree: true });
}

function stopVidi() {
    if (visibleLinkObserver) visibleLinkObserver.disconnect();
    if (observer) observer.disconnect();
    const style = document.getElementById('vidi-css');
    if (style) style.remove();
    
    // Clean DOM
    document.querySelectorAll('[data-vidi-registered]').forEach(el => {
        el.removeAttribute('data-vidi-registered');
        el.removeAttribute('data-vidi-visited');
        el.classList.remove('vidi-highlight-hover');
        el.title = "";
        const vidiText = el.querySelector('vidi-text');
        if (vidiText) {
            const parent = vidiText.parentNode;
            while (vidiText.firstChild) parent.insertBefore(vidiText.firstChild, vidiText);
            parent.removeChild(vidiText);
        }
    });
}

function injectStyles() {
    // Check if already injected
    if (document.getElementById('vidi-css')) return;

    const link = document.createElement('link');
    link.id = 'vidi-css'; // Add ID to prevent duplicates
    link.href = chrome.runtime.getURL('ui/visited.css');
    link.type = 'text/css';
    link.rel = 'stylesheet';
    
    // Robust Injection: Try Head, then Body, then Root
    const target = document.head || document.body || document.documentElement;
    if (target) {
        target.appendChild(link);
    } else {
        // Retry shortly if absolutely nothing exists yet (Observer will likely handle subsequent scans, but CSS needs this)
        requestAnimationFrame(() => injectStyles());
    }
}

// --- Global Event Listeners ---
// We keep these active to support "Click Recording" even if visual marking is off? 
// No, if Vidi is OFF, we probably shouldn't do anything. 
// But the requirement for "Click Record" is usually independent. 
// However, to respect "Disable Extension", we should probably bind them inside startVidi/stopVidi too?
// For now, to match previous behavior, let's keep them global but check vidi_enabled inside handleClick if we wanted to be strict.
// But simpler: just add them globally.
document.addEventListener('click', handleClick, true);
document.addEventListener('contextmenu', handleClick, true);
document.addEventListener('auxclick', handleClick, true);
/*
function scanAndMarkLinks() {
    // Find all links that haven't been marked yet
    const rawLinks = document.querySelectorAll('a[href]:not([data-vidi-checked])');
    if (rawLinks.length === 0) return;

    const linkMap = new Map(); // url -> [elements]
    const batchUrls = new Set(); // unique urls to check

    rawLinks.forEach(el => {
        el.setAttribute('data-vidi-checked', 'pending'); // Mark as processing
        const url = el.href;
        if (!url || url.startsWith('javascript:') || url.startsWith('#')) return;
        
        batchUrls.add(url);
        if (!linkMap.has(url)) linkMap.set(url, []);
        linkMap.get(url).push(el);
    });

    if (batchUrls.size === 0) return;

    // Send Batch Request
    chrome.runtime.sendMessage({ action: 'CHECK_BATCH', urls: Array.from(batchUrls) }, (responseMap) => {
        if (chrome.runtime.lastError) {
            return;
        }
        if (!responseMap) return;

        // Apply results
        for (const [url, isVisited] of Object.entries(responseMap)) {
            if (isVisited && linkMap.has(url)) {
                linkMap.get(url).forEach(el => {
                    // Smart Highlight: Don't just dye the <a>, find the text!
                    smartHighlight(el);
                    el.title = "Veni, Vidi, Vici (Visited)";
                    el.classList.add('vidi-highlight-hover'); // For hover effect
                });
            }
            // Mark complete
            if (linkMap.has(url)) {
                 linkMap.get(url).forEach(el => el.setAttribute('data-vidi-checked', 'done'));
            }
        }
    });
}
*/

// registerLinks Moved to top-level scope

// --- 3. BATCH PROCESSOR ---

// --- 3. BATCH PROCESSOR ---

function checkVisibilityBatch(elements) {
    const linkMap = new Map();
    const uniqueUrls = new Set();

    elements.forEach(el => {
        // Skip invalid
        let url = el.href;
        if (!url || url.startsWith('javascript:') || url.startsWith('#')) return;

        // FUZZY MATCHING: Normalize URL
        // User Case: Multiple citations pointing to same article but different text fragments.
        // e.g. /blog/post#:~:text=A and /blog/post#:~:text=B
        // Solution: Strip the Text Fragment.
        // CAUTION: Do NOT strip normal hashes (#section) indiscriminately, 
        // as some SPAs (Telegram, Gmail) use hashes for routing (Page A vs Page B).
        try {
            const urlObj = new URL(url);
            if (urlObj.hash.includes(':~:')) {
                urlObj.hash = ''; // Only remove specific Text Fragments/Chrome Highlights
                url = urlObj.toString();
            }
        } catch (e) {
            // Keep original if parsing fails
        }

        uniqueUrls.add(url);
        if (!linkMap.has(url)) linkMap.set(url, []);
        linkMap.get(url).push(el);
    });

    if (uniqueUrls.size === 0) return;

    // Send to Background
    // Fix: "Extension context invalidated" error.
    // This happens when extension is reloaded but page isn't.
    if (!chrome.runtime?.id) return;

    try {
        chrome.runtime.sendMessage({ action: 'CHECK_BATCH', urls: Array.from(uniqueUrls) }, (responseMap) => {
            // Check again inside callback
            if (chrome.runtime.lastError) return;
            if (!responseMap) return;


        for (const [url, isVisited] of Object.entries(responseMap)) {
            // "url" here is the CLEAN/CANONICAL url we sent.
            // linkMap matches this key, so it returns ALL elements (fragment A, fragment B, etc.)
            if (isVisited && linkMap.has(url)) {
                linkMap.get(url).forEach(el => {
                    // Mark Visited
                    el.setAttribute('data-vidi-visited', 'true');
                    el.title = "Veni, Vidi, Vici (Visited)";
                    el.classList.add('vidi-highlight-hover');
                    
                    // Apply Visuals
                    smartHighlight(el);
                });
            }
        }
    });
    } catch (e) {
        // Ignore extension context invalidated errors
    }
}


// --- CLICK RECORDING ONLY (No Blocking) ---

function handleClick(event) {
    const link = event.target.closest('a');
    if (!link || !link.href) return;
    
    // User Action: "Opening a link"
    // Goal: Immediate Feedback + Fan-Out to identical links
    
    // 1. Normalize the clicked URL (Strip hash/fragments)
    let baseUrl = link.href;
    try {
        const urlObj = new URL(baseUrl);
        if (urlObj.hash.includes(':~:')) {
            urlObj.hash = ''; 
            baseUrl = urlObj.toString();
        }
    } catch(e) {}

    // 2. Find ALL matching links on the page (Fan-Out)
    // We scan all links to find siblings that point to this same content
    const allLinks = document.querySelectorAll('a[href]');
    
    allLinks.forEach(otherLink => {
        let otherUrl = otherLink.href;
        try {
            const u = new URL(otherUrl);
            if (u.hash.includes(':~:')) {
                u.hash = '';
                otherUrl = u.toString();
            }
        } catch(e) {}

        if (otherUrl === baseUrl) {
             // 3. Dye it (Optimistic)
             // STRATEGY CHECK: Respect "External Only" even on click
             if (currentStrategy === STRATEGY.BLACKLIST) return;

             const isFullAccess = (currentStrategy === STRATEGY.FULL_ACCESS);
             let isInternal = false;
             try {
                const u = new URL(otherUrl);
                const h = window.location.hostname;
                isInternal = u.hostname.includes(h) || h.includes(u.hostname);
             } catch(e) {}

             if (!isFullAccess && isInternal) return; // Skip internal if external-only

             smartHighlight(otherLink);
             otherLink.setAttribute('data-vidi-visited', 'true');
             otherLink.classList.add('vidi-highlight-hover');
             otherLink.title = "Veni, Vidi, Vici (Visited)";
        }
    });
}

/**
 * SURGICAL TEXT HIGHLIGHTER
 * Logic:
 * 1. IF the link contains Headers (h1-h6), ONLY dye the headers (Assume it's a Card/Result).
 * 2. ELSE dye all text nodes (Assume it's a standard text link).
 * 3. ALWAYS skip icons, svgs, and existing wrappers.
 */
function smartHighlight(root) {
    // 1. Heuristic: Heading Priority
    const headings = root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]');
    if (headings.length > 0) {
        headings.forEach(h => {
             // Special handling for "Complex Headings" (like Google Video Results)
             // These abuse role="heading" to wrap Title + Metadata + Date.
             // Structure: <div role="heading"> <div>Title</div> <div>Metadata</div> </div>
             if (h.getAttribute('role') === 'heading' && h.querySelector('div')) {
                 // Only dye the first child (The Title)
                 if (h.firstElementChild) {
                     dyeTextNodes(h.firstElementChild);
                 }
                 return;
             }
             
             // Standard Heading (h3, or simple role="heading")
             dyeTextNodes(h);
        });
        return;
    }

    // 2. Heuristic: Visual Weight (Bold/Semibold)
    // Common in Card UIs (ChatGPT, Search) where <h3> isn't used, but Tailwind classes are.
    // e.g. .font-semibold, .font-bold, strong, b
    // Value: Only dye the "Title" part of a card, ignore the description.
    const visualTitles = root.querySelectorAll('.font-bold, .font-semibold, .font-medium, strong, b');
    if (visualTitles.length > 0) {
        // Validation: If these bold elements contain actual text, use them.
        let hasContent = false;
        visualTitles.forEach(t => {
            if (t.textContent.trim().length > 0) hasContent = true;
        });
        
        if (hasContent) {
            visualTitles.forEach(t => dyeTextNodes(t));
            return;
        }
    }

    // 3. Fallback: Standard Link (all text is relevant)
    dyeTextNodes(root);
}

function dyeTextNodes(targetRoot) {
    const walker = document.createTreeWalker(
        targetRoot,
        NodeFilter.SHOW_TEXT,
        {
            acceptNode: function(node) {
                // Ignore whitespace
                if (node.textContent.trim().length === 0) return NodeFilter.FILTER_SKIP;
                
                // Ignore script/style/svg/etc
                const parent = node.parentNode;
                if (!parent) return NodeFilter.FILTER_REJECT;
                const tag = parent.tagName.toLowerCase();
                if (['script', 'style', 'svg', 'path', 'i', 'vidi-text'].includes(tag)) {
                    return NodeFilter.FILTER_REJECT;
                }
                
                // Ignore if already wrapped
                if (parent.classList.contains('vidi-yellow-text')) return NodeFilter.FILTER_REJECT;

                return NodeFilter.FILTER_ACCEPT;
            }
        }
    );

    const textNodes = [];
    let node;
    while(node = walker.nextNode()) textNodes.push(node);

    textNodes.forEach(textNode => {
        // Double check safety
        if (textNode.parentNode && textNode.parentNode.tagName === 'VIDI-TEXT') return;

        const wrapper = document.createElement('vidi-text');
        wrapper.className = 'vidi-yellow-text';
        
        textNode.parentNode.replaceChild(wrapper, textNode);
        wrapper.appendChild(textNode);
    });
}

// --- UI Injection Helpers ---
function injectStyles() {
    if (document.getElementById('vidi-css')) return;
    const link = document.createElement('link');
    link.id = 'vidi-css';
    link.href = chrome.runtime.getURL('ui/visited.css');
    link.type = 'text/css';
    link.rel = 'stylesheet';
    const target = document.head || document.body || document.documentElement;
    if (target) target.appendChild(link);
}
// Init Style - Managed by startVidi() now.

// End of Vidi Content Script
