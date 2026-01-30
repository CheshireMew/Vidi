# Feature Inventory

## Core Features

- [ ] **History Tracking**: Record all visited URLs locally.
- [ ] **Revisit Detection**: Check URL against history before navigation completes.
- [ ] **Intervention UI**: Modal/Popup warning user of previous visit.
  - Options: "Continue (Vidi)", "Go Back".
- [ ] **Whitelisting**: Allow specific domains or URLs to be ignored.

## Technical Constraints

- [ ] **Platform**: Chrome/Edge (Manifest V3).
- [ ] **Privacy**: All data stored locally (LocalStorage/IndexedDB).
- [ ] **Performance**: Minimal impact on page load speed for new URLs.
