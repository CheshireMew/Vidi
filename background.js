/**
 * Vidi - Background Service Worker
 * DEBUG MODE: Enabled
 */

const LOG_PREFIX = "[Vidi-BG] ";

// Listener: Check URL on demand (from Content Script)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // CHECK_URL Removed: Legacy blocking logic.

    if (request.action === 'CHECK_BATCH') {
        const urls = request.urls || [];
        // Lax Check for links (we want to know if it was EVER visited)
        Promise.all(urls.map(url => checkHistoryDebug(url, false).then(res => ({ url, visited: res.visited }))))
            .then(results => {
                const resultMap = {};
                results.forEach(r => resultMap[r.url] = r.visited);
                sendResponse(resultMap);
            });
        return true;
    }
});

/**
 * Check if the URL exists in browser history (Debug Version)
 */
const WHITELIST_PATTERNS = [
    // WHITELIST DISABLED FOR DEBUGGING
    // All sites will now be checked/marked.
];

async function checkHistoryDebug(url, strict = true) {
    if (!url) return { visited: false, reason: "Empty URL" };

    // 0. Whitelist Check
    if (WHITELIST_PATTERNS.some(regex => regex.test(url))) {
        return { visited: false, reason: "Whitelisted" };
    }
    
    try {
        // PERFORMANCE OPTIMIZATION: Use getVisits (O(1) lookup) instead of search (O(N) text scan).
        // This prevents the "message channel closed" error when checking 100+ links on Google.
        const visits = await chrome.history.getVisits({ url: url });
        
        if (!visits || visits.length === 0) {
            return { visited: false, reason: "No visits found" };
        }

        // Visits found!
        const now = Date.now();
        // Get the most recent visit
        // Visits are usually sorted, but let's be safe.
        // Actually getVisits returns all visits. We just need to know if there's a valid one.
        const lastVisit = visits[visits.length - 1]; 

        // Case 1: Multiple visits? Definitely old.
        if (visits.length > 1) {
            return { visited: true, reason: `Visit count: ${visits.length}` };
        }

        // Case 2: Only 1 visit. Is it THIS visit?
        if (strict) {
            const timeDiff = now - (lastVisit.visitTime || 0);
            if (timeDiff < 2000) {
                return { visited: false, reason: "Ignored (Fresh/Strict)" };
            }
        } else {
            // Lax Mode: If record exists, it IS visited.
            return { visited: true, reason: "Record found (Lax)" };
        }
        
        return { visited: true, reason: "Old record" }; 
    } catch (error) {
        console.error(LOG_PREFIX + "Error checking URL:", url, error);
        return { visited: false, reason: "Error: " + error.message };
    }
}


// Badge Logic Removed: User found it confusing. Vidi is now silent by default.
