// Service worker to handle WebSocket message storage and communication
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "WEBSOCKET_EVENT") {
    handleWebSocketEvent(request, sender);
  } else if (request.type === "GET_MESSAGES") {
    getStoredMessages(request, sendResponse);
    return true; // Keep message channel open for async response
  } else if (request.type === "CLEAR_MESSAGES") {
    clearStoredMessages(sendResponse);
    return true;
  }
});

// Handle WebSocket events from content script
async function handleWebSocketEvent(request, sender) {
  try {
    const eventData = {
      id: request.data.id || "unknown",
      action: request.action,
      data: request.data,
      timestamp: request.timestamp || Date.now(),
      url: request.url || sender.tab?.url || "unknown",
      title: request.title || sender.tab?.title || "Unknown Page",
      tabId: sender.tab?.id,
    };

    // Store the event
    await storeMessage(eventData);

    // Update badge with count
    await updateBadge(sender.tab?.id);
  } catch (error) {
    console.error("Error handling WebSocket event:", error);
  }
}

// Store WebSocket message/event
async function storeMessage(eventData) {
  const result = await chrome.storage.local.get(["wsMessages"]);
  const messages = result.wsMessages || [];

  // Add new message
  messages.push(eventData);

  // Keep only last 1000 messages to prevent storage overflow
  if (messages.length > 1000) {
    messages.splice(0, messages.length - 1000);
  }

  await chrome.storage.local.set({ wsMessages: messages });
}

// Get stored messages
async function getStoredMessages(request, sendResponse) {
  try {
    const result = await chrome.storage.local.get(["wsMessages"]);
    const messages = result.wsMessages || [];

    // Filter by tab if requested
    let filteredMessages = messages;
    if (request.tabId) {
      filteredMessages = messages.filter((msg) => msg.tabId === request.tabId);
    }

    // Sort by timestamp (newest first)
    filteredMessages.sort((a, b) => b.timestamp - a.timestamp);

    sendResponse({
      success: true,
      messages: filteredMessages,
      count: filteredMessages.length,
    });
  } catch (error) {
    sendResponse({
      success: false,
      error: error.message,
    });
  }
}

// Clear stored messages
async function clearStoredMessages(sendResponse) {
  try {
    await chrome.storage.local.remove(["wsMessages"]);
    sendResponse({ success: true });
  } catch (error) {
    sendResponse({
      success: false,
      error: error.message,
    });
  }
}

// Update extension badge
async function updateBadge(tabId) {
  if (!tabId) return;

  try {
    const result = await chrome.storage.local.get(["wsMessages"]);
    const messages = result.wsMessages || [];

    // Count messages for this tab
    const tabMessageCount = messages.filter(
      (msg) => msg.tabId === tabId
    ).length;

    if (tabMessageCount > 0) {
      await chrome.action.setBadgeText({
        text: tabMessageCount > 99 ? "99+" : tabMessageCount.toString(),
        tabId: tabId,
      });
      await chrome.action.setBadgeBackgroundColor({
        color: "#007cff",
        tabId: tabId,
      });
    } else {
      await chrome.action.setBadgeText({
        text: "",
        tabId: tabId,
      });
    }
  } catch (error) {
    console.error("Error updating badge:", error);
  }
}

// Initialize storage on startup
chrome.runtime.onStartup.addListener(async () => {
  await chrome.storage.local.set({ wsMessages: [] });
});

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.set({ wsMessages: [] });
});

console.log("WebSocket Message Tracker: Service worker loaded");
