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
const ENABLE_BLOCKING = false; // <--- Master Toggle for Pivot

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

// 1. BLACKLIST: Sites where Vidi is completely disabled.
// Reason: High interactivity, dense UI, user request.
const DOMAIN_BLACKLIST = [
    'x.com', 
    'twitter.com'
];

// 2. FULL ACCESS: Sites where INTERNAL links are Content.
// Reason: Wikis, Video sites, Code repos, Forums. Here internal navigation IS the destination.
const FULL_ACCESS_DOMAINS = [
    'wikipedia.org',
    'github.com',
    'youtube.com',
    'stackoverflow.com',
    'reddit.com',      // Comments are content
    'news.ycombinator.com', // Comments are content
    'bilibili.com',
    'zhihu.com',
    'localhost',       // Dev work
    '127.0.0.1'
];

// --- 2. REGISTRATION (Connect DOM to Observer) ---

function registerLinks() {
    const hostname = window.location.hostname;

    // STRATEGY 1: GLOBAL BAN
    if (DOMAIN_BLACKLIST.some(d => hostname.includes(d))) return;

    // STRATEGY 2: DETERMINE MODE
    // Default: "External Only" (cleaner, less noise).
    // Exception: "Full Access" (for known content libraries).
    const isFullAccess = FULL_ACCESS_DOMAINS.some(d => hostname.includes(d));

    // Find links that we haven't tracked yet
    const rawLinks = document.querySelectorAll('a[href]:not([data-vidi-registered])');
    
    rawLinks.forEach(el => {
        el.setAttribute('data-vidi-registered', 'true'); // Flag to prevent re-processing
        
        // If NOT Full Access, apply "External Only" filter
        if (!isFullAccess) {
             try {
                const url = new URL(el.href);
                // Filter: Ignore Internal Links
                // We assume if it shares the root domain, it's internal.
                if (url.hostname.includes(hostname) || hostname.includes(url.hostname)) {
                    return;
                }
             } catch(e) { return; }
        }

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
    // STRATEGY 1: GLOBAL BAN (Early Exit)
    const hostname = window.location.hostname;
    if (DOMAIN_BLACKLIST.some(d => hostname.includes(d))) {
        return;
    }

    // Inject CSS for markers
    injectStyles();

    if (ENABLE_BLOCKING) {
        const currentUrl = window.location.href;
        // Check Current Page (Legacy Overlay Logic)
        chrome.runtime.sendMessage({ action: 'CHECK_URL', url: currentUrl }, (response) => {
            if (response && response.visited) {
                console.warn(LOG_PREFIX + "🚨 Page flagged as VISITED. STOPPING LOAD.");
                window.stop(); 
                showOverlay();
            }
        });
    }

    // 2. [Click Intercept] - Proactive Mode
    // Scan links immediately
    // scanAndMarkLinks(); // Removed: Replaced by IntersectionObserver

    // Init
    const root = document.documentElement || document;
    if (root) observer.observe(root, { childList: true, subtree: true });

    window.addEventListener('DOMContentLoaded', () => {
        injectStyles(); // Retry CSS (in case it was wiped)
        registerLinks(); // Retry scan
    });
    window.addEventListener('load', () => {
        registerLinks(); // Final scan
    });

    // Always attach click listener for "Optimistic Visual Marking"
    // Left Click
    document.addEventListener('click', handleClick, true);
    // Right Click (Context Menu -> Open in New Tab)
    document.addEventListener('contextmenu', handleClick, true);
    // Middle Click (Open in Background Tab)
    document.addEventListener('auxclick', handleClick, true);

    // Only attach blocking logic if enabled (Merged into handleClick)
    /* 
    if (ENABLE_BLOCKING) {
        // We handle blocking check inside handleClick now if needed
    } 
    */
    
})();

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

// Scan all <a> tags, batch check status, mark them.
// Removed: Replaced by IntersectionObserver logic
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
        // Solution: Strip the hash entirely. If we visited the post, we visited the fragments.
        try {
            const urlObj = new URL(url);
            urlObj.hash = ''; // Remove #fragment
            url = urlObj.toString();
        } catch (e) {
            // Keep original if parsing fails
        }

        uniqueUrls.add(url);
        if (!linkMap.has(url)) linkMap.set(url, []);
        linkMap.get(url).push(el);
    });

    if (uniqueUrls.size === 0) return;

    // Send to Background
    chrome.runtime.sendMessage({ action: 'CHECK_BATCH', urls: Array.from(uniqueUrls) }, (responseMap) => {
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
        urlObj.hash = ''; 
        baseUrl = urlObj.toString();
    } catch(e) {}

    // 2. Find ALL matching links on the page (Fan-Out)
    // We scan all links to find siblings that point to this same content
    const allLinks = document.querySelectorAll('a[href]');
    
    allLinks.forEach(otherLink => {
        let otherUrl = otherLink.href;
        try {
            const u = new URL(otherUrl);
            u.hash = '';
            otherUrl = u.toString();
        } catch(e) {}

        if (otherUrl === baseUrl) {
             // 3. Dye it (Optimistic)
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
// Init Style
injectStyles();

function createShadowContainer() {
    const container = document.createElement('div');
    container.id = 'vidi-host-root';
    container.style.position = 'fixed';
    container.style.zIndex = '2147483647'; // Max Z-Index
    container.style.top = '0';
    container.style.left = '0';
    container.style.width = '0';
    container.style.height = '0';
    
    const parent = document.documentElement || document.body;
    if (parent) {
        parent.appendChild(container);
    } else {
        return null;
    }

    const shadow = container.attachShadow({ mode: 'open' });
    
    // Inject Styles
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('ui/modal.css');
    shadow.appendChild(link);
    
    return shadow;
}

function showOverlay() {
    const shadow = createShadowContainer();
    if (!shadow) return;
    
    const overlay = document.createElement('div');
    overlay.className = 'vidi-overlay';
    
    overlay.innerHTML = `
        <div class="vidi-card">
            <h1>朕已阅</h1>
            <p>Sires, you have visited this scroll before.</p>
            <div class="vidi-actions">
                <button id="btn-back" class="vidi-btn secondary">Back (回朝)</button>
                <button id="btn-go" class="vidi-btn primary">Vicis (继续)</button>
            </div>
        </div>
    `;
    
    shadow.appendChild(overlay);

    shadow.getElementById('btn-back').addEventListener('click', () => {
        history.back();
    });
    shadow.getElementById('btn-go').addEventListener('click', () => {
        document.getElementById('vidi-host-root').remove();
    });
}

function showModal(targetUrl, onContinue) {
    const shadow = createShadowContainer();
    const modal = document.createElement('div');
    modal.className = 'vidi-modal';
    
    modal.innerHTML = `
        <div class="vidi-card">
            <h1>朕已阅</h1>
            <p>You are about to visit a familiar place:</p>
            <code>${targetUrl}</code>
            <div class="vidi-actions">
                 <button id="btn-cancel" class="vidi-btn secondary">Cancel</button>
                 <button id="btn-continue" class="vidi-btn primary">Vici (Go)</button>
            </div>
        </div>
    `;

    shadow.appendChild(modal);
    
    shadow.getElementById('btn-cancel').addEventListener('click', () => {
        document.getElementById('vidi-host-root').remove();
    });
    
    shadow.getElementById('btn-continue').addEventListener('click', () => {
        document.getElementById('vidi-host-root').remove();
        onContinue();
    });
}
