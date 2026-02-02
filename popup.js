// Popup script to display WebSocket messages
document.addEventListener("DOMContentLoaded", function () {
  const messagesContainer = document.getElementById("messagesContainer");
  const statusDot = document.getElementById("statusDot");
  const statusText = document.getElementById("statusText");
  const clearBtn = document.getElementById("clearBtn");
  const refreshBtn = document.getElementById("refreshBtn");
  const openFullBtn = document.getElementById("openFullBtn");
  const totalCount = document.getElementById("totalCount");
  const connectionCount = document.getElementById("connectionCount");

  let currentTab = null;
  let messages = [];

  // Initialize popup
  init();

  async function init() {
    try {
      // Get current tab
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      currentTab = tab;

      // Update status
      updateStatus();

      // Load messages
      await loadMessages();

      // Set up event listeners
      clearBtn.addEventListener("click", clearMessages);
      refreshBtn.addEventListener("click", loadMessages);
      openFullBtn.addEventListener("click", openFullView);
    } catch (error) {
      console.error("Error initializing popup:", error);
      showError("Failed to initialize extension");
    }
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
        messages = response.messages;
        displayMessages();
        updateStats();
      } else {
        throw new Error(response.error || "Failed to load messages");
      }
    } catch (error) {
      console.error("Error loading messages:", error);
      showError("Failed to load messages: " + error.message);
    }
  }

  function displayMessages() {
    if (messages.length === 0) {
      messagesContainer.innerHTML = `
        <div class="empty-state">
          <h3>No WebSocket messages yet</h3>
          <p>Navigate to a page that uses WebSockets to see messages here.</p>
        </div>
      `;
      return;
    }

    messagesContainer.innerHTML = messages
      .map((message) => createMessageElement(message))
      .join("");
  }

  function createMessageElement(message) {
    const type = getMessageType(message.action);
    const typeClass = getMessageTypeClass(message.action);
    const timestamp = new Date(message.timestamp).toLocaleTimeString();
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

    return `
      <div class="message">
        <div class="message-header">
          <span class="message-type ${typeClass}">${type}</span>
          <span class="message-time">${timestamp}</span>
        </div>
        <div class="message-url">${url}</div>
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
    const total = messages.length;
    const connections = new Set(
      messages.map((msg) => msg.data?.id).filter(Boolean)
    ).size;

    totalCount.textContent = total;
    connectionCount.textContent = connections;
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
        messages = [];
        displayMessages();
        updateStats();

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

  function showError(message) {
    messagesContainer.innerHTML = `
      <div class="error">
        <strong>Error:</strong> ${message}
      </div>
    `;
  }

  async function openFullView() {
    try {
      const fullPageUrl = chrome.runtime.getURL("fullpage.html");
      const urlWithTabId = `${fullPageUrl}?tabId=${currentTab?.id || ""}`;

      // Open in new tab
      await chrome.tabs.create({
        url: urlWithTabId,
        active: true,
      });

      // Close popup
      window.close();
    } catch (error) {
      console.error("Error opening full view:", error);
      showError("Failed to open full view: " + error.message);
    }
  }

  // Refresh messages every 2 seconds
  // setInterval(loadMessages, 2000);
});
