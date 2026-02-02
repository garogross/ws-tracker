// Full-page WebSocket tracker JavaScript
document.addEventListener("DOMContentLoaded", function () {
  const messagesContainer = document.getElementById("messagesContainer");
  const statusDot = document.getElementById("statusDot");
  const statusText = document.getElementById("statusText");
  const clearBtn = document.getElementById("clearBtn");
  const refreshBtn = document.getElementById("refreshBtn");
  const exportBtn = document.getElementById("exportBtn");

  // Stats elements
  const totalCount = document.getElementById("totalCount");
  const connectionCount = document.getElementById("connectionCount");
  const sentCount = document.getElementById("sentCount");
  const receivedCount = document.getElementById("receivedCount");
  const messageCount = document.getElementById("messageCount");

  // Filter elements
  const typeFilter = document.getElementById("typeFilter");
  const connectionFilter = document.getElementById("connectionFilter");
  const searchFilter = document.getElementById("searchFilter");
  const autoRefreshFilter = document.getElementById("autoRefreshFilter");

  let allMessages = [];
  let filteredMessages = [];
  let currentTab = null;
  let autoRefreshInterval = null;
  let refreshInterval = 2000; // Default 2 seconds

  // Initialize
  init();

  async function init() {
    try {
      // Get current tab from URL parameters
      const urlParams = new URLSearchParams(window.location.search);
      const tabId = urlParams.get("tabId");

      if (tabId) {
        currentTab = { id: parseInt(tabId) };
      } else {
        // Get the current active tab
        const tabs = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        currentTab = tabs[0];
      }

      // Update status
      await updateStatus();

      // Load messages
      await loadMessages();

      // Set up event listeners
      setupEventListeners();

      // Start auto-refresh
      startAutoRefresh();
    } catch (error) {
      console.error("Error initializing fullpage:", error);
      showError("Failed to initialize WebSocket tracker");
    }
  }

  function setupEventListeners() {
    clearBtn.addEventListener("click", clearMessages);
    refreshBtn.addEventListener("click", loadMessages);
    exportBtn.addEventListener("click", exportMessages);

    // Filter listeners
    typeFilter.addEventListener("change", applyFilters);
    connectionFilter.addEventListener("change", applyFilters);
    searchFilter.addEventListener("input", debounce(applyFilters, 300));
    autoRefreshFilter.addEventListener("change", updateAutoRefresh);
  }

  async function updateStatus() {
    try {
      if (!currentTab) {
        statusText.textContent = "No tab selected";
        statusDot.classList.add("inactive");
        return;
      }

      // Check if content script is ready
      const response = await chrome.tabs.sendMessage(currentTab.id, {
        action: "GET_TAB_INFO",
      });

      if (response && response.ready) {
        statusText.textContent = `Tracking: ${new URL(response.url).hostname}`;
        statusDot.classList.remove("inactive");
      } else {
        statusText.textContent = "Not tracking (refresh page)";
        statusDot.classList.add("inactive");
      }
    } catch (error) {
      statusText.textContent = "Extension not active on this page";
      statusDot.classList.add("inactive");
    }
  }

  async function loadMessages() {
    try {
      messagesContainer.innerHTML =
        '<div class="loading">Loading messages...</div>';

      const response = await chrome.runtime.sendMessage({
        type: "GET_MESSAGES",
        tabId: currentTab?.id,
      });

      if (response.success) {
        allMessages = response.messages;
        applyFilters();
        updateStats();
        updateConnectionFilter();
      } else {
        throw new Error(response.error || "Failed to load messages");
      }
    } catch (error) {
      console.error("Error loading messages:", error);
      showError("Failed to load messages: " + error.message);
    }
  }

  function applyFilters() {
    let filtered = [...allMessages];

    // Type filter
    const selectedType = typeFilter.value;
    if (selectedType) {
      filtered = filtered.filter((msg) => msg.action === selectedType);
    }

    // Connection filter
    const selectedConnection = connectionFilter.value;
    if (selectedConnection) {
      filtered = filtered.filter(
        (msg) => msg.data?.id?.toString() === selectedConnection
      );
    }

    // Search filter
    const searchTerm = searchFilter.value.toLowerCase();
    if (searchTerm) {
      filtered = filtered.filter((msg) => {
        const dataStr = JSON.stringify(msg.data || {}).toLowerCase();
        const urlStr = msg.url?.toLowerCase() || "";
        return dataStr.includes(searchTerm) || urlStr.includes(searchTerm);
      });
    }

    filteredMessages = filtered;
    displayMessages();
    updateMessageCount();
  }

  function updateConnectionFilter() {
    const connections = new Set();
    allMessages.forEach((msg) => {
      if (msg.data?.id) {
        connections.add(msg.data.id);
      }
    });

    connectionFilter.innerHTML = '<option value="">All Connections</option>';
    connections.forEach((id) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = `Connection ${id}`;
      connectionFilter.appendChild(option);
    });
  }

  function displayMessages() {
    if (filteredMessages.length === 0) {
      messagesContainer.innerHTML = `
        <div class="empty-state">
          <h3>No WebSocket messages found</h3>
          <p>Navigate to a page that uses WebSockets to see messages here, or adjust your filters.</p>
        </div>
      `;
      return;
    }

    messagesContainer.innerHTML = filteredMessages
      .map((message) => createMessageElement(message))
      .join("");
  }

  function createMessageElement(message) {
    const type = getMessageType(message.action);
    const typeClass = getMessageTypeClass(message.action);
    const timestamp = new Date(message.timestamp).toLocaleString();
    const url = new URL(message.url).hostname;

    let dataDisplay = "";
    if (message.data) {
      if (
        message.action === "WS_MESSAGE_SENT" ||
        message.action === "WS_MESSAGE_RECEIVED"
      ) {
        dataDisplay = formatMessageData(message.data.data);
      } else if (message.data.url) {
        dataDisplay = message.data.url;
      } else if (message.data.code !== undefined) {
        dataDisplay = `Code: ${message.data.code}${
          message.data.reason ? `, Reason: ${message.data.reason}` : ""
        }`;
      }
    }

    const connectionInfo = message.data?.id
      ? `<div class="connection-info">
        <span>ID: ${message.data.id}</span>
        <span>Size: ${message.data.size || 0} bytes</span>
        <span>Type: ${message.data.type || "unknown"}</span>
      </div>`
      : "";

    return `
      <div class="message">
        <div class="message-header">
          <span class="message-type ${typeClass}">${type}</span>
          <span class="message-time">${timestamp}</span>
        </div>
        <div class="message-url">${url}</div>
        ${connectionInfo}
        ${dataDisplay ? `<div class="message-data">${dataDisplay}</div>` : ""}
      </div>
    `;
  }

  function getMessageType(action) {
    switch (action) {
      case "WS_CONNECTED":
        return "Connected";
      case "WS_OPENED":
        return "Opened";
      case "WS_MESSAGE_SENT":
        return "Sent";
      case "WS_MESSAGE_RECEIVED":
        return "Received";
      case "WS_CLOSED":
        return "Closed";
      case "WS_ERROR":
        return "Error";
      case "WS_TRACKER_READY":
        return "Ready";
      default:
        return action.replace("WS_", "");
    }
  }

  function getMessageTypeClass(action) {
    switch (action) {
      case "WS_CONNECTED":
      case "WS_OPENED":
        return "connected";
      case "WS_MESSAGE_SENT":
        return "sent";
      case "WS_MESSAGE_RECEIVED":
        return "received";
      case "WS_CLOSED":
      case "WS_ERROR":
        return "closed";
      default:
        return "";
    }
  }

  function formatMessageData(data) {
    if (!data) return "";

    // Try to parse as JSON for better formatting
    try {
      if (typeof data === "string") {
        const parsed = JSON.parse(data);
        return JSON.stringify(parsed, null, 2);
      }
    } catch (e) {
      // Not JSON, return as is
    }

    // Handle different data types
    if (typeof data === "object") {
      return JSON.stringify(data, null, 2);
    }

    return String(data);
  }

  function updateStats() {
    const total = allMessages.length;
    const connections = new Set(
      allMessages.map((msg) => msg.data?.id).filter(Boolean)
    ).size;
    const sent = allMessages.filter(
      (msg) => msg.action === "WS_MESSAGE_SENT"
    ).length;
    const received = allMessages.filter(
      (msg) => msg.action === "WS_MESSAGE_RECEIVED"
    ).length;

    totalCount.textContent = total;
    connectionCount.textContent = connections;
    sentCount.textContent = sent;
    receivedCount.textContent = received;
  }

  function updateMessageCount() {
    const count = filteredMessages.length;
    messageCount.textContent = `${count} message${count !== 1 ? "s" : ""}`;
  }

  async function clearMessages() {
    if (!confirm("Are you sure you want to clear all messages?")) {
      return;
    }

    try {
      const response = await chrome.runtime.sendMessage({
        type: "CLEAR_MESSAGES",
      });

      if (response.success) {
        allMessages = [];
        filteredMessages = [];
        displayMessages();
        updateStats();
        updateMessageCount();

        // Update badge
        if (currentTab) {
          chrome.action.setBadgeText({ text: "", tabId: currentTab.id });
        }
      } else {
        throw new Error(response.error || "Failed to clear messages");
      }
    } catch (error) {
      console.error("Error clearing messages:", error);
      showError("Failed to clear messages: " + error.message);
    }
  }

  function exportMessages() {
    try {
      const data = {
        exportDate: new Date().toISOString(),
        tabInfo: currentTab,
        messages: filteredMessages,
        totalMessages: allMessages.length,
        filteredMessages: filteredMessages.length,
      };

      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `websocket-messages-${
        new Date().toISOString().split("T")[0]
      }.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Error exporting messages:", error);
      showError("Failed to export messages: " + error.message);
    }
  }

  function updateAutoRefresh() {
    refreshInterval = parseInt(autoRefreshFilter.value);
    startAutoRefresh();
  }

  function startAutoRefresh() {
    if (autoRefreshInterval) {
      clearInterval(autoRefreshInterval);
    }

    if (refreshInterval > 0) {
      autoRefreshInterval = setInterval(loadMessages, refreshInterval);
    }
  }

  function showError(message) {
    messagesContainer.innerHTML = `
      <div class="error">
        <strong>Error:</strong> ${message}
      </div>
    `;
  }

  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }

  // Cleanup on page unload
  window.addEventListener("beforeunload", () => {
    if (autoRefreshInterval) {
      clearInterval(autoRefreshInterval);
    }
  });
});
