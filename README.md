# Vidi - The "Royal Gold" Visited Link Highlighter

**Veni, Vidi, Vici.**
_(I came, I saw, I conquered.)_

Vidi is a refined, performance-first Chrome extension that restores the lost art of the "Visited Link". It helps you instantly recognize content you've already consumed, saving you from clicking the same link twice.

Unlike traditional highlighters that use ugly colors or intrusive icons, Vidi treats your browsing experience with respect.

## ✨ Key Features

### 1. 👑 Royal Gold Styling

- **No Ugly Icons**: We don't pollute your UI with checkmarks or eyes.
- **Surgical Precision**: We dye the text **"Royal Gold" (#e6b800)** using a custom Shadow DOM wrapper (`<vidi-text>`). This ensures only the text changes color, leaving icons, borders, and backgrounds untouched.
- **Smart Highlight**: Vidi understands semantics. On a complex Card UI (like Google Search or YouTube), it finds the **Main Title** (H1-H6 or Bold Text) and dyes only that, ignoring metadata, dates, and snippets.

### 2. ⚡ Performance First

- **Zero-Lag Scroll**: Uses `IntersectionObserver` to scan links only when they enter your viewport.
- **Debounced Mutations**: Monitors dynamic content (Infinite Scroll) without thrashing your CPU.
- **Lazy Loading**: Doesn't pre-read thousands of invisible links.

### 3. 🧠 Intelligent Matching

- **Fuzzy Matching**: Knows that `article.html#section1` and `article.html#section2` are the same article. It strips hashes and fragments to ensure "Once Read, Everywhere Read."
- **Instant Fan-Out**: Click one citation, and all identical citations on the page (even with different URL parameters) instantly turn gold.

### 4. 🛡️ Domain Strategy (The "Tool vs. Content" Philosophy)

Vidi adapts its behavior based on the type of website:

| Site Type   | Examples                       | Behavior          | Logic                                                               |
| ----------- | ------------------------------ | ----------------- | ------------------------------------------------------------------- |
| **Content** | Google, Reddit, Wiki, YouTube  | **Full Access**   | Dyes ALL visited links (Internal + External).                       |
| **Tools**   | ChatGPT, Gemini, Claude, Gmail | **External Only** | Dyes ONLY external links (Citations). Ignores internal buttons/nav. |
| **Banned**  | X.com, Twitter                 | **Disabled**      | Does not run at all (Too noisy/interactive).                        |

## 📦 Installation

1.  Clone this repository.
2.  Open Chrome and go to `chrome://extensions/`.
3.  Enable **Developer mode** (top right).
4.  Click **Load unpacked**.
5.  Select the `Vidi` folder.

## 🛠️ Configuration

Configuration is currently code-based (we believe in "Code as Config" for maximum performance).

Open `content.js` to tweak:

- `DOMAIN_BLACKLIST`: Sites to completely ignore.
- `FULL_ACCESS_DOMAINS`: Sites where internal links should be colored.
- The default strategy for all other sites is **"External Only"**.

## 📄 License

MIT License. See [LICENSE](LICENSE) file.
