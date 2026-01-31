document.addEventListener('DOMContentLoaded', () => {
    // Basic stats placeholder
    // In a real implementation, we would query chrome.storage or history API
    // 1. Stats
    chrome.history.search({ text: '', maxResults: 0 }, (results) => {
        document.getElementById('visit-count').textContent = results.length.toLocaleString();
    });

    // 2. Toggle Switch
    const toggle = document.getElementById('toggle-enable');
    const statusLabel = document.getElementById('status-label');

    // Load saved state (default true)
    chrome.storage.local.get(['vidi_enabled'], (result) => {
        const isEnabled = result.vidi_enabled !== false; // Default to true if undefined
        toggle.checked = isEnabled;
        updateLabel(isEnabled);
    });

    // Listen for changes
    toggle.addEventListener('change', () => {
        const isEnabled = toggle.checked;
        chrome.storage.local.set({ vidi_enabled: isEnabled });
        updateLabel(isEnabled);
    });

    function updateLabel(enabled) {
        statusLabel.textContent = enabled ? 'ON' : 'OFF';
        statusLabel.style.color = enabled ? '#e6b800' : '#888';
    }

    // 3. Domain Strategy
    const domainLabel = document.getElementById('current-domain');
    const strategySelect = document.getElementById('strategy-select');
    let currentDomain = '';

    // Get Active Tab
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
        if (!tabs || !tabs[0] || !tabs[0].url) return;
        const url = new URL(tabs[0].url);
        currentDomain = url.hostname;
        domainLabel.textContent = currentDomain;

        // Load Settings
        chrome.storage.local.get(['vidi_domain_settings'], (result) => {
            const settings = result.vidi_domain_settings || {};
            
            // Check for explicit setting
            let strategy = 'external_only'; // Fallback
            
            // Do we have an explicit user setting?
            // (Simple iteration for inclusion)
            for (const [d, s] of Object.entries(settings)) {
                if (currentDomain.includes(d)) {
                    strategy = s;
                    break;
                }
            }
            
            // If no user setting, could verify Hardcoded defaults to show correct initial dropdown state
            // But actually, we want the dropdown to reflect the 'User Override' or 'Default'.
            // Let's simplified: If explicit, show it. If not, show logic default (External Only).
            // Actually better: check the hardcoded list too so the user knows what's happening.
            if (!settings[currentDomain]) {
                const DEFAULT_BLACKLIST = ['x.com', 'twitter.com', 'telegram.org'];
                const DEFAULT_FULL = ['wikipedia.org', 'github.com', 'youtube.com', 'stackoverflow.com', 'reddit.com', 'bilibili.com'];
                
                if (DEFAULT_BLACKLIST.some(d => currentDomain.includes(d))) strategy = 'blacklist';
                else if (DEFAULT_FULL.some(d => currentDomain.includes(d))) strategy = 'full_access';
            }

            strategySelect.value = strategy;
        });
    });

    // Save Strategy Change
    strategySelect.addEventListener('change', () => {
        if (!currentDomain) return;
        const newStrategy = strategySelect.value;
        
        chrome.storage.local.get(['vidi_domain_settings'], (result) => {
            const settings = result.vidi_domain_settings || {};
            settings[currentDomain] = newStrategy;
            chrome.storage.local.set({ vidi_domain_settings: settings });
        });
    });

    // 4. Clear Cache / Refresh
    document.getElementById('clear-cache').addEventListener('click', () => {
        // Clear local storage and reload extension? 
        // For now, just a placeholder or clear specific vidi data if we had it.
        // Actually, we rely on Chrome History, so "Clearing Cache" might mean
        // clearing the visual "visited" markers on the current page?
        // Let's just reload the active tab for now to force a re-scan.
        chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
            chrome.tabs.reload(tabs[0].id);
        });
        window.close();
    });
});
