(function () {
    'use strict';

    console.log("✅ Roboflow Quick Tagger (Extension) loaded - v2.0 - Local Storage");

    // State management
    let collapsedGroups = new Set();
    let collapsedSubGroups = new Set();
    let searchFilter = '';
    let recentTags = JSON.parse(localStorage.getItem('roboflow-recent-tags') || '[]');
    let wasteItems = {}; // { type: { description: [items] } }

    // Type colors (primary grouping)
    const typeColors = {
        "glass": "#4FC3F7",
        "metal": "#9E9E9E",
        "paper": "#8BC34A",
        "plastic": "#FF9800",
        "trash": "#F44336",
        "unknown": "#607D8B"
    };

    // Description colors (secondary grouping)
    const descriptionColors = {
        "Paper Condition": "#C8E6C9",
        "Glass Condition": "#E1F5FE",
        "Metal Condition": "#F5F5F5",
        "Plastic Condition": "#FFF3E0",
        "No Description": "#ECEFF1",
        "default": "#F8F9FA"
    };

    // ─── Storage helpers ─────────────────────────────────────────────────────────

    function saveRecentTags() {
        localStorage.setItem('roboflow-recent-tags', JSON.stringify(recentTags.slice(0, 10)));
    }

    function addToRecentTags(tag) {
        recentTags = recentTags.filter(t => t !== tag);
        recentTags.unshift(tag);
        saveRecentTags();
    }

    /**
     * Load tags from chrome.storage.local (set via options.html) and restructure
     * into the wasteItems hierarchy: { type: { description: [items] } }
     */
    function loadTagsFromStorage(callback) {
        chrome.storage.local.get(['wasteItems'], (result) => {
            const raw = result.wasteItems || [];
            wasteItems = {};

            raw.forEach(item => {
                const type = item.type || 'unknown';
                const description = item.desc || item.Desc || 'No Description';

                if (!wasteItems[type]) wasteItems[type] = {};
                if (!wasteItems[type][description]) wasteItems[type][description] = [];

                wasteItems[type][description].push({
                    docId: item.id || item.docId || null,
                    content: item.content,
                    type,
                    desc: description,
                    copyCount: item.copyCount || 0
                });
            });

            // Sort items alphabetically within each subgroup
            Object.keys(wasteItems).forEach(type => {
                Object.keys(wasteItems[type]).forEach(desc => {
                    wasteItems[type][desc].sort((a, b) => a.content.localeCompare(b.content));
                });
            });

            const total = countItems();
            console.log(`✅ Loaded ${total} tags from local storage`);
            if (callback) callback();
        });
    }

    function countItems() {
        return Object.values(wasteItems).reduce((sum, descGroups) =>
            sum + Object.values(descGroups).reduce((s, arr) => s + arr.length, 0), 0
        );
    }

    /** Increment copyCount in chrome.storage.local */
    function incrementTagUsage(item) {
        chrome.storage.local.get(['wasteItems'], (result) => {
            const raw = result.wasteItems || [];
            const found = raw.find(r =>
                r.content === item.content &&
                (r.type || 'unknown') === item.type
            );
            if (found) {
                found.copyCount = (found.copyCount || 0) + 1;
                chrome.storage.local.set({ wasteItems: raw });

                // Update local cache
                const cacheItem = (wasteItems[item.type]?.[item.desc] || [])
                    .find(i => i.content === item.content);
                if (cacheItem) cacheItem.copyCount = found.copyCount;
            }
        });
    }

    // ─── CSS ─────────────────────────────────────────────────────────────────────

    function injectStyles() {
        if (document.getElementById('quick-tag-styles')) return;

        const style = document.createElement('style');
        style.id = 'quick-tag-styles';
        style.textContent = `
            #quick-tag-panel {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                font-size: 13px;
                line-height: 1.4;
                position: fixed;
                top: 100px;
                right: 20px;
                z-index: 999999;
                background: linear-gradient(145deg, #ffffff 0%, #f8f9fa 100%);
                border: 1px solid #e0e0e0;
                border-radius: 12px;
                box-shadow: 0 8px 32px rgba(0,0,0,0.12);
                width: 340px;
                max-height: 85vh;
                overflow-y: auto;
                overflow-x: hidden;
                padding: 16px;
                cursor: grab;
            }

            .tag-search {
                width: 100%;
                padding: 8px 12px;
                border: 2px solid #e0e0e0;
                border-radius: 8px;
                margin-bottom: 12px;
                font-size: 13px;
                transition: border-color 0.2s ease;
                box-sizing: border-box;
            }

            .tag-search:focus {
                outline: none;
                border-color: #2196F3;
            }

            .type-group-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 12px 16px;
                margin: 12px 0 6px;
                border-radius: 10px;
                cursor: pointer;
                user-select: none;
                transition: all 0.2s ease;
                font-weight: 700;
                color: white;
                text-shadow: 0 1px 2px rgba(0,0,0,0.3);
                font-size: 15px;
            }

            .type-group-header:hover {
                transform: translateY(-1px);
                box-shadow: 0 6px 16px rgba(0,0,0,0.2);
            }

            .desc-group-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 8px 12px;
                margin: 6px 0 4px;
                margin-left: 20px;
                border-radius: 6px;
                cursor: pointer;
                user-select: none;
                transition: all 0.2s ease;
                font-weight: 600;
                color: #333;
                border-left: 4px solid rgba(0,0,0,0.1);
                font-size: 13px;
            }

            .desc-group-header:hover {
                transform: translateY(-1px);
                box-shadow: 0 3px 8px rgba(0,0,0,0.1);
            }

            .group-title {
                display: flex;
                flex-direction: column;
                align-items: flex-start;
            }

            .group-main-title { font-size: 14px; font-weight: 700; }
            .group-subtitle { font-size: 11px; opacity: 0.8; font-weight: 400; margin-top: 1px; }

            .collapse-arrow { transition: transform 0.2s ease; font-size: 12px; }
            .collapse-arrow.collapsed { transform: rotate(-90deg); }

            .type-group-content {
                overflow: hidden;
                transition: max-height 0.3s ease;
                margin-bottom: 8px;
            }

            .type-group-content.collapsed { max-height: 0; margin-bottom: 0; }

            .desc-group-content {
                overflow: hidden;
                transition: max-height 0.3s ease;
                padding-left: 16px;
                border-left: 2px solid rgba(0,0,0,0.1);
                margin-left: 32px;
                margin-bottom: 8px;
            }

            .desc-group-content.collapsed { max-height: 0; margin-bottom: 0; }

            .tag-button {
                margin: 2px;
                padding: 6px 10px;
                border-radius: 6px;
                border: 1px solid #ddd;
                background: linear-gradient(135deg, #ffffff 0%, #f8f9fa 100%);
                cursor: pointer;
                font-size: 12px;
                transition: all 0.15s ease;
                display: inline-block;
                white-space: nowrap;
                line-height: 1.2;
            }

            .tag-button:hover {
                transform: translateY(-1px);
                box-shadow: 0 3px 8px rgba(0,0,0,0.15);
                border-color: #2196F3;
            }

            .tag-button:active { transform: translateY(0); box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
            .tag-button.recent { background: linear-gradient(135deg, #e3f2fd 0%, #bbdefb 100%); border-color: #2196F3; }

            .panel-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 12px;
                padding-bottom: 8px;
                border-bottom: 2px solid #f0f0f0;
            }

            .panel-title { font-weight: 700; font-size: 16px; color: #333; }

            .panel-buttons { display: flex; gap: 4px; }

            .panel-btn {
                background: #f5f5f5;
                border: 1px solid #ddd;
                border-radius: 4px;
                padding: 4px 8px;
                cursor: pointer;
                font-size: 12px;
                transition: all 0.2s ease;
            }

            .panel-btn:hover { background: #e0e0e0; }

            .panel-btn.options {
                background: #2196F3;
                color: white;
                border-color: #1976D2;
            }

            .panel-btn.options:hover { background: #1976D2; }

            .panel-btn.refresh { background: #4CAF50; color: white; border-color: #388E3C; }
            .panel-btn.refresh:hover { background: #388E3C; }

            .recent-tags-section { margin-bottom: 12px; }
            .recent-tags-header { font-size: 12px; font-weight: 600; color: #666; margin-bottom: 6px; padding: 4px 0; }

            .empty-state {
                text-align: center;
                color: #666;
                padding: 20px;
                font-size: 12px;
                border: 1px dashed #ccc;
                border-radius: 8px;
                background: #fafafa;
                margin: 8px 0;
            }

            .empty-state a {
                color: #2196F3;
                cursor: pointer;
                text-decoration: underline;
            }

            #quick-tag-panel.minimized .panel-content { display: none; }

            .notification {
                position: fixed;
                top: 20px;
                right: 20px;
                background: #4CAF50;
                color: white;
                padding: 12px 20px;
                border-radius: 6px;
                z-index: 1000000;
                box-shadow: 0 4px 12px rgba(0,0,0,0.15);
                font-size: 14px;
                font-weight: 500;
                animation: slideIn 0.3s ease;
                pointer-events: none;
            }

            .notification.error { background: #f44336; }
            .notification.info { background: #2196F3; }

            @keyframes slideIn {
                from { transform: translateX(100%); opacity: 0; }
                to { transform: translateX(0); opacity: 1; }
            }
        `;
        document.head.appendChild(style);
    }

    // ─── Notification ─────────────────────────────────────────────────────────────

    function showNotification(message, type = 'success') {
        document.querySelectorAll('.notification').forEach(n => n.remove());

        const notification = document.createElement('div');
        notification.className = `notification ${type === 'error' ? 'error' : type === 'info' ? 'info' : ''}`;
        notification.textContent = message;
        document.body.appendChild(notification);

        const duration = type === 'error' ? 4000 : 2000;
        setTimeout(() => {
            if (notification.parentNode) {
                notification.style.animation = 'slideIn 0.3s ease reverse';
                setTimeout(() => notification.remove(), 300);
            }
        }, duration);
    }

    // ─── Filter ───────────────────────────────────────────────────────────────────

    function filterTags(searchTerm) {
        const buttons = document.querySelectorAll('.tag-button');
        buttons.forEach(button => {
            const matches = button.textContent.toLowerCase().includes(searchTerm.toLowerCase());
            button.style.display = matches ? 'inline-block' : 'none';
        });

        document.querySelectorAll('.desc-group-header').forEach(header => {
            const groupContent = header.nextElementSibling;
            const visible = Array.from(groupContent.querySelectorAll('.tag-button'))
                .some(btn => btn.style.display !== 'none');
            header.style.display = visible ? 'flex' : 'none';
            if (visible && searchTerm) {
                groupContent.classList.remove('collapsed');
                collapsedSubGroups.delete(header.dataset.group);
            }
        });

        document.querySelectorAll('.type-group-header').forEach(header => {
            const typeContent = header.nextElementSibling;
            const visible = Array.from(typeContent.querySelectorAll('.desc-group-header'))
                .some(dh => dh.style.display !== 'none');
            header.style.display = visible ? 'flex' : 'none';
            if (visible && searchTerm) {
                typeContent.classList.remove('collapsed');
                collapsedGroups.delete(header.dataset.type);
            }
        });
    }

    // ─── Input injection ──────────────────────────────────────────────────────────

    function setInputValue(input, value) {
        const nativeSetter = Object.getOwnPropertyDescriptor(
            window.HTMLInputElement.prototype, "value"
        ).set;
        nativeSetter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function createTagButton(item, isRecent = false) {
        const btn = document.createElement("button");
        btn.textContent = item.content;
        btn.className = `tag-button ${isRecent ? 'recent' : ''}`;

        btn.onclick = (e) => {
            e.preventDefault();
            const input = document.querySelector("input.add-image-tag-input");
            if (input) {
                input.focus();
                setInputValue(input, item.content);

                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        input.dispatchEvent(new Event("input", { bubbles: true }));
                        input.dispatchEvent(new Event("change", { bubbles: true }));

                        setTimeout(() => {
                            ['keydown', 'keypress', 'keyup'].forEach((eventType, index) => {
                                setTimeout(() => {
                                    input.dispatchEvent(new KeyboardEvent(eventType, {
                                        key: "Enter", code: "Enter",
                                        keyCode: 13, which: 13,
                                        charCode: eventType === 'keypress' ? 13 : 0,
                                        bubbles: true, cancelable: true, composed: true
                                    }));
                                }, index * 50);
                            });

                            setTimeout(() => {
                                const submitBtn = document.querySelector('.add-image-tag-btn') ||
                                    input.parentElement?.querySelector('button[type="submit"]');
                                if (submitBtn) submitBtn.click();
                            }, 200);
                        }, 100);
                    });
                });

                setTimeout(() => input.blur(), 500);

                addToRecentTags(item.content);
                incrementTagUsage(item);
                showNotification(`Tag added: ${item.content}`);
            } else {
                showNotification("Could not find Roboflow tag input!", 'error');
            }
        };

        return btn;
    }

    // ─── Panel render ─────────────────────────────────────────────────────────────

    function refreshTagPanel() {
        const panel = document.getElementById("quick-tag-panel");
        if (!panel) return;

        const contentDiv = panel.querySelector('.panel-content');
        if (!contentDiv) return;

        const searchValue = contentDiv.querySelector('.tag-search')?.value || searchFilter;
        contentDiv.innerHTML = '';

        // Search input
        const searchInput = document.createElement("input");
        searchInput.className = "tag-search";
        searchInput.placeholder = "Search tags...";
        searchInput.value = searchValue;
        searchInput.oninput = (e) => {
            searchFilter = e.target.value;
            filterTags(searchFilter);
        };
        contentDiv.appendChild(searchInput);

        // Recent tags
        if (recentTags.length > 0) {
            const recentSection = document.createElement("div");
            recentSection.className = "recent-tags-section";

            const recentHeader = document.createElement("div");
            recentHeader.className = "recent-tags-header";
            recentHeader.textContent = "Recent Tags";
            recentSection.appendChild(recentHeader);

            const recentContainer = document.createElement("div");
            recentTags.slice(0, 5).forEach(tagContent => {
                let foundItem = null;
                for (const [, descGroups] of Object.entries(wasteItems)) {
                    for (const [, items] of Object.entries(descGroups)) {
                        foundItem = items.find(i => i.content === tagContent);
                        if (foundItem) break;
                    }
                    if (foundItem) break;
                }
                const item = foundItem || { content: tagContent, type: 'unknown', desc: 'No Description', copyCount: 0 };
                recentContainer.appendChild(createTagButton(item, true));
            });

            recentSection.appendChild(recentContainer);
            contentDiv.appendChild(recentSection);
        }

        const total = countItems();

        if (total === 0) {
            const emptyDiv = document.createElement("div");
            emptyDiv.className = "empty-state";
            emptyDiv.innerHTML = `
                <p>📭 No tags loaded yet</p>
                <p>Go to <a id="open-options-link">Extension Options</a> to add your tags,<br>then click ↻ to refresh.</p>
            `;
            contentDiv.appendChild(emptyDiv);
            emptyDiv.querySelector('#open-options-link').onclick = () => chrome.runtime.sendMessage({ action: 'openOptions' });
            return;
        }

        // Render type groups → description subgroups → tag buttons
        Object.keys(wasteItems).sort().forEach(type => {
            const descGroups = wasteItems[type];
            const typeItemCount = Object.values(descGroups).reduce((s, arr) => s + arr.length, 0);
            const isTypeCollapsed = collapsedGroups.has(type);

            // Type header
            const typeHeader = document.createElement("div");
            typeHeader.className = "type-group-header";
            typeHeader.dataset.type = type;
            typeHeader.style.backgroundColor = typeColors[type] || typeColors.unknown;

            const typeHeaderContent = document.createElement("div");
            typeHeaderContent.className = "group-title";
            typeHeaderContent.innerHTML = `
                <span class="group-main-title">${type.charAt(0).toUpperCase() + type.slice(1)}</span>
                <span class="group-subtitle">${Object.keys(descGroups).length} groups • ${typeItemCount} items</span>
            `;

            const typeArrow = document.createElement("span");
            typeArrow.className = `collapse-arrow ${isTypeCollapsed ? 'collapsed' : ''}`;
            typeArrow.textContent = "▼";

            typeHeader.appendChild(typeHeaderContent);
            typeHeader.appendChild(typeArrow);

            const typeContent = document.createElement("div");
            typeContent.className = `type-group-content ${isTypeCollapsed ? 'collapsed' : ''}`;

            typeHeader.onclick = () => {
                const isNowCollapsed = collapsedGroups.has(type);
                if (isNowCollapsed) {
                    collapsedGroups.delete(type);
                    typeContent.classList.remove('collapsed');
                    typeArrow.classList.remove('collapsed');
                } else {
                    collapsedGroups.add(type);
                    typeContent.classList.add('collapsed');
                    typeArrow.classList.add('collapsed');
                }
            };

            // Description subgroups
            Object.keys(descGroups).sort().forEach(desc => {
                const items = descGroups[desc];
                if (!items.length) return;

                const groupKey = `${type}:${desc}`;
                const isDescCollapsed = collapsedSubGroups.has(groupKey);

                const descHeader = document.createElement("div");
                descHeader.className = "desc-group-header";
                descHeader.dataset.group = groupKey;
                descHeader.style.backgroundColor = descriptionColors[desc] || descriptionColors.default;

                const descHeaderContent = document.createElement("div");
                descHeaderContent.className = "group-title";
                descHeaderContent.innerHTML = `
                    <span class="group-main-title">${desc}</span>
                    <span class="group-subtitle">${items.length} items</span>
                `;

                const descArrow = document.createElement("span");
                descArrow.className = `collapse-arrow ${isDescCollapsed ? 'collapsed' : ''}`;
                descArrow.textContent = "▼";

                descHeader.appendChild(descHeaderContent);
                descHeader.appendChild(descArrow);

                const descContent = document.createElement("div");
                descContent.className = `desc-group-content ${isDescCollapsed ? 'collapsed' : ''}`;
                items.forEach(item => descContent.appendChild(createTagButton(item)));

                descHeader.onclick = (e) => {
                    e.stopPropagation();
                    const isNow = collapsedSubGroups.has(groupKey);
                    if (isNow) {
                        collapsedSubGroups.delete(groupKey);
                        descContent.classList.remove('collapsed');
                        descArrow.classList.remove('collapsed');
                    } else {
                        collapsedSubGroups.add(groupKey);
                        descContent.classList.add('collapsed');
                        descArrow.classList.add('collapsed');
                    }
                };

                typeContent.appendChild(descHeader);
                typeContent.appendChild(descContent);
            });

            contentDiv.appendChild(typeHeader);
            contentDiv.appendChild(typeContent);
        });

        if (searchFilter) filterTags(searchFilter);
    }

    // ─── Draggable ───────────────────────────────────────────────────────────────

    function makeDraggableFromHeader(element, dragHandle) {
        let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
        dragHandle.onmousedown = (e) => {
            e.preventDefault();
            pos3 = e.clientX;
            pos4 = e.clientY;
            dragHandle.style.cursor = 'grabbing';
            document.onmousemove = (e) => {
                pos1 = pos3 - e.clientX;
                pos2 = pos4 - e.clientY;
                pos3 = e.clientX;
                pos4 = e.clientY;
                element.style.top = (element.offsetTop - pos2) + "px";
                element.style.left = (element.offsetLeft - pos1) + "px";
            };
            document.onmouseup = () => {
                document.onmouseup = null;
                document.onmousemove = null;
                dragHandle.style.cursor = 'grab';
            };
        };
    }

    // ─── Panel init ───────────────────────────────────────────────────────────────

    function injectPanel() {
        if (document.getElementById("quick-tag-panel")) return;
        injectStyles();

        const panel = document.createElement("div");
        panel.id = "quick-tag-panel";

        // Header
        const headerDiv = document.createElement("div");
        headerDiv.className = "panel-header";

        const titleDiv = document.createElement("div");
        titleDiv.className = "panel-title";
        titleDiv.textContent = "Quick Tags";

        const buttonsDiv = document.createElement("div");
        buttonsDiv.className = "panel-buttons";

        // Refresh button
        const refreshBtn = document.createElement("button");
        refreshBtn.className = "panel-btn refresh";
        refreshBtn.textContent = "↻";
        refreshBtn.title = "Reload tags from storage";
        refreshBtn.onclick = (e) => {
            e.stopPropagation();
            refreshBtn.textContent = "⟳";
            refreshBtn.disabled = true;
            loadTagsFromStorage(() => {
                refreshTagPanel();
                refreshBtn.textContent = "↻";
                refreshBtn.disabled = false;
                showNotification(`Loaded ${countItems()} tags`);
            });
        };

        // Options button (replaces Firebase settings)
        const optionsBtn = document.createElement("button");
        optionsBtn.className = "panel-btn options";
        optionsBtn.textContent = "⚙ Options";
        optionsBtn.title = "Open extension options to manage tags";
        optionsBtn.onclick = (e) => {
            e.stopPropagation();
            chrome.runtime.sendMessage({ action: 'openOptions' });
        };

        // Minimize button
        const minimizeBtn = document.createElement("button");
        minimizeBtn.className = "panel-btn";
        minimizeBtn.textContent = "−";
        minimizeBtn.onclick = (e) => {
            e.stopPropagation();
            panel.classList.toggle('minimized');
            minimizeBtn.textContent = panel.classList.contains('minimized') ? '+' : '−';
        };

        buttonsDiv.appendChild(refreshBtn);
        buttonsDiv.appendChild(optionsBtn);
        buttonsDiv.appendChild(minimizeBtn);

        headerDiv.appendChild(titleDiv);
        headerDiv.appendChild(buttonsDiv);
        panel.appendChild(headerDiv);

        const contentDiv = document.createElement("div");
        contentDiv.className = "panel-content";
        panel.appendChild(contentDiv);

        document.body.appendChild(panel);
        makeDraggableFromHeader(panel, headerDiv);

        // Initial load
        loadTagsFromStorage(() => refreshTagPanel());
    }

    // ─── Boot ─────────────────────────────────────────────────────────────────────

    function init() {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', init);
            return;
        }
        setTimeout(injectPanel, 2000);
    }

    init();

})();
