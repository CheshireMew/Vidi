document.addEventListener('DOMContentLoaded', () => {
    // Basic stats placeholder
    // In a real implementation, we would query chrome.storage or history API
    chrome.history.search({ text: '', maxResults: 0 }, (results) => {
        document.getElementById('visit-count').textContent = results.length.toLocaleString();
    });

    document.getElementById('clear-cache').addEventListener('click', () => {
        // Clear local storage logic if implemented
        alert('Cache feature not yet fully bound.');
    });
});
