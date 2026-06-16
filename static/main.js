// State Management
let allNotes = [];
let filteredNotes = [];
let activeFilter = 'all';
let activeSort = 'newest';
let searchQuery = '';

// Active note being edited in the tweet composer
let activeNoteForTweet = null;

// DOM Elements
const refreshBtn = document.getElementById('refresh-btn');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');
const filterPillsContainer = document.getElementById('filter-pills');
const sortSelect = document.getElementById('sort-select');
const resultsCount = document.getElementById('results-count');
const loadingState = document.getElementById('loading-state');
const errorState = document.getElementById('error-state');
const errorMessage = document.getElementById('error-message');
const retryBtn = document.getElementById('retry-btn');
const feedContainer = document.getElementById('feed-container');
const emptyState = document.getElementById('empty-state');
const resetFiltersBtn = document.getElementById('reset-filters-btn');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const cancelTweetBtn = document.getElementById('cancel-tweet-btn');
const publishTweetBtn = document.getElementById('publish-tweet-btn');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCountSpan = document.getElementById('char-count');
const includeHashtagsCb = document.getElementById('include-hashtags');
const includeLinkCb = document.getElementById('include-link');
const tweetPreviewText = document.getElementById('tweet-preview-text');

// Initialize the Application
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Event Listeners
function setupEventListeners() {
    // Refresh buttons
    refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
    
    // Search
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = searchQuery ? 'block' : 'none';
        filterAndRender();
    });
    
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        filterAndRender();
    });

    // Filtering
    filterPillsContainer.addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (!pill) return;
        
        // Remove active class from all pills
        filterPillsContainer.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
        // Add to clicked
        pill.classList.add('active');
        
        activeFilter = pill.dataset.type;
        filterAndRender();
    });

    // Sorting
    sortSelect.addEventListener('change', (e) => {
        activeSort = e.target.value;
        filterAndRender();
    });

    // Empty state reset
    resetFiltersBtn.addEventListener('click', resetFilters);

    // Modal Events
    closeModalBtn.addEventListener('click', hideTweetModal);
    cancelTweetBtn.addEventListener('click', hideTweetModal);
    
    // Update Tweet Preview & count in real time
    tweetTextarea.addEventListener('input', () => {
        updateTweetCountAndPreview();
    });
    
    includeHashtagsCb.addEventListener('change', () => {
        rebuildTweetTextFromSettings();
    });
    
    includeLinkCb.addEventListener('change', () => {
        rebuildTweetTextFromSettings();
    });

    publishTweetBtn.addEventListener('click', publishTweet);

    // Close modal on outside click
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            hideTweetModal();
        }
    });
}

// Fetch notes from Flask API
async function fetchReleaseNotes(forceRefresh = false) {
    showLoading();
    
    if (forceRefresh) {
        refreshBtn.classList.add('refreshing');
        refreshBtn.disabled = true;
    }
    
    try {
        const url = `/api/notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            allNotes = data.notes;
            hideError();
            filterAndRender();
        } else {
            throw new Error(data.error || 'Unknown error occurred while fetching notes');
        }
    } catch (err) {
        console.error('Error fetching release notes:', err);
        showError(err.message);
    } finally {
        if (forceRefresh) {
            refreshBtn.classList.remove('refreshing');
            refreshBtn.disabled = false;
        }
    }
}

// State display functions
function showLoading() {
    loadingState.style.display = 'flex';
    feedContainer.style.display = 'none';
    errorState.style.display = 'none';
    emptyState.style.display = 'none';
    resultsCount.textContent = 'Loading updates...';
}

function showError(msg) {
    loadingState.style.display = 'none';
    feedContainer.style.display = 'none';
    errorState.style.display = 'block';
    emptyState.style.display = 'none';
    errorMessage.textContent = msg || 'Could not connect to the BigQuery feed. Please try again.';
    resultsCount.textContent = 'Error loading';
}

function hideError() {
    errorState.style.display = 'none';
}

function resetFilters() {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.style.display = 'none';
    activeFilter = 'all';
    
    filterPillsContainer.querySelectorAll('.pill').forEach(p => {
        if (p.dataset.type === 'all') {
            p.classList.add('active');
        } else {
            p.classList.remove('active');
        }
    });
    
    filterAndRender();
}

// Filter and Sort notes
function filterAndRender() {
    loadingState.style.display = 'none';
    
    // Filter
    filteredNotes = allNotes.filter(note => {
        // Filter by Type
        if (activeFilter !== 'all') {
            const noteType = note.type.toLowerCase();
            if (activeFilter === 'update') {
                // 'Other' handles anything not feature/issue/changed/deprecated
                if (['feature', 'issue', 'changed'].includes(noteType)) {
                    return false;
                }
            } else if (noteType !== activeFilter) {
                return false;
            }
        }
        
        // Filter by Search Query
        if (searchQuery) {
            const inDate = note.date_str.toLowerCase().includes(searchQuery);
            const inType = note.type.toLowerCase().includes(searchQuery);
            const inHtml = note.content_html.toLowerCase().includes(searchQuery);
            const inText = note.content_text.toLowerCase().includes(searchQuery);
            return inDate || inType || inHtml || inText;
        }
        
        return true;
    });

    // Sort
    filteredNotes.sort((a, b) => {
        const dateA = new Date(a.date_iso);
        const dateB = new Date(b.date_iso);
        return activeSort === 'newest' ? dateB - dateA : dateA - dateB;
    });

    // Render count
    resultsCount.textContent = `Showing ${filteredNotes.length} of ${allNotes.length} updates`;

    // Render List
    if (filteredNotes.length === 0) {
        feedContainer.style.display = 'none';
        emptyState.style.display = 'block';
    } else {
        emptyState.style.display = 'none';
        renderNotes(filteredNotes);
        feedContainer.style.display = 'flex';
    }
}

// Render cards
function renderNotes(notes) {
    feedContainer.innerHTML = '';
    
    notes.forEach((note, index) => {
        const card = document.createElement('article');
        card.className = 'update-card';
        card.style.animationDelay = `${Math.min(index * 0.05, 0.5)}s`;
        
        const badgeClass = getBadgeClass(note.type);
        
        card.innerHTML = `
            <div class="card-header">
                <span class="badge ${badgeClass}">${note.type}</span>
                <span class="card-date"><i class="fa-regular fa-calendar-days"></i> ${note.date_str}</span>
            </div>
            <div class="card-body">
                ${note.content_html}
            </div>
            <div class="card-footer">
                <a href="${note.link}" target="_blank" rel="noopener" class="btn btn-card-docs">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> Docs
                </a>
                <button class="btn btn-card-tweet" onclick="openTweetComposer('${note.id}')">
                    <i class="fa-brands fa-x-twitter"></i> Tweet
                </button>
            </div>
        `;
        
        feedContainer.appendChild(card);
    });
}

// Helper to match badge colors
function getBadgeClass(type) {
    const t = type.toLowerCase();
    if (t === 'feature') return 'badge-feature';
    if (t === 'issue') return 'badge-issue';
    if (t === 'changed') return 'badge-changed';
    if (t === 'deprecated') return 'badge-deprecated';
    return 'badge-update';
}

// Tweet Logic
function openTweetComposer(noteId) {
    const note = allNotes.find(n => n.id === noteId);
    if (!note) return;
    
    activeNoteForTweet = note;
    
    // Reset Checkboxes
    includeHashtagsCb.checked = true;
    includeLinkCb.checked = true;
    
    // Build and set initial text
    generateAndSetTweetText();
    
    // Show Modal
    tweetModal.style.display = 'flex';
    document.body.style.overflow = 'hidden'; // prevent background scrolling
    
    // Autofocus textarea
    setTimeout(() => tweetTextarea.focus(), 100);
}

function hideTweetModal() {
    tweetModal.style.display = 'none';
    document.body.style.overflow = '';
    activeNoteForTweet = null;
}

// Rebuild draft tweet text based on checkboxes
function generateAndSetTweetText() {
    if (!activeNoteForTweet) return;
    
    const note = activeNoteForTweet;
    const includeTags = includeHashtagsCb.checked;
    const includeLink = includeLinkCb.checked;
    
    // Define parts of the tweet
    const prefix = `BigQuery [${note.type}] (${note.date_str}): `;
    const tags = includeTags ? ' #BigQuery #GoogleCloud' : '';
    // We placeholder the URL length in Twitter as 23 characters
    const urlPlaceholder = includeLink ? ' ' + note.link : '';
    
    // Calculate space left for the description text
    // Twitter counts any URL as 23 characters
    const prefixLen = prefix.length;
    const tagsLen = tags.length;
    const urlLen = includeLink ? 24 : 0; // 23 characters + 1 space
    
    const maxDescLen = 280 - prefixLen - tagsLen - urlLen;
    
    let desc = note.content_text;
    if (desc.length > maxDescLen) {
        desc = desc.substring(0, maxDescLen - 3) + '...';
    }
    
    // Set text to editor
    tweetTextarea.value = `${prefix}${desc}${tags}${urlPlaceholder}`;
    updateTweetCountAndPreview();
}

function rebuildTweetTextFromSettings() {
    if (!activeNoteForTweet) return;
    
    // When checkboxes change, we recalculate the tweet text
    // BUT we want to preserve edits if the user has modified it, or generate fresh?
    // Let's generate fresh to make it simple and predictable,
    // but warn in UI or just let them toggle. Generating fresh is usually what users expect
    // when toggling options.
    generateAndSetTweetText();
}

// Update the real character count and live preview
function updateTweetCountAndPreview() {
    const text = tweetTextarea.value;
    
    // Calculate Twitter character count
    // Twitter counts any URL (http:// or https://) as 23 characters
    // Let's write a simple regex to detect URLs and count them as 23
    const urlRegex = /https?:\/\/[^\s]+/g;
    let twitterLength = text.length;
    
    const urls = text.match(urlRegex) || [];
    urls.forEach(url => {
        // Subtract actual length, add 23
        twitterLength = twitterLength - url.length + 23;
    });
    
    charCountSpan.textContent = twitterLength;
    
    // Warn styling
    charCountSpan.classList.remove('warning', 'danger');
    publishTweetBtn.disabled = false;
    
    if (twitterLength > 280) {
        charCountSpan.classList.add('danger');
        publishTweetBtn.disabled = true;
    } else if (twitterLength > 260) {
        charCountSpan.classList.add('warning');
    }
    
    // Render Preview
    // Convert links in the preview text to clickable lookalikes
    let previewHtml = escapeHtml(text);
    const escapedUrls = previewHtml.match(urlRegex) || [];
    
    escapedUrls.forEach(url => {
        previewHtml = previewHtml.replace(url, `<a href="#" onclick="return false;">${url}</a>`);
    });
    
    // Format hashtags in preview
    const hashtagRegex = /(#[a-zA-Z0-9_]+)/g;
    const hashtags = previewHtml.match(hashtagRegex) || [];
    hashtags.forEach(tag => {
        previewHtml = previewHtml.replace(tag, `<a href="#" onclick="return false;">${tag}</a>`);
    });
    
    tweetPreviewText.innerHTML = previewHtml;
}

// Helper to escape HTML characters
function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}

// Publish Tweet via Twitter Web Intent
function publishTweet() {
    const tweetText = tweetTextarea.value;
    
    // Double check length
    const urlRegex = /https?:\/\/[^\s]+/g;
    let twitterLength = tweetText.length;
    const urls = tweetText.match(urlRegex) || [];
    urls.forEach(url => {
        twitterLength = twitterLength - url.length + 23;
    });
    
    if (twitterLength > 280) {
        alert('Tweet is too long! Please shorten it before posting.');
        return;
    }
    
    const encodedText = encodeURIComponent(tweetText);
    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
    
    // Open in a new tab
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    
    // Hide Modal
    hideTweetModal();
}
