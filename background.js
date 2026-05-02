// 保存笔记（带标题和分类）
function saveNote(text, url, title, customTitle, category) {
  if (!text || text.trim() === "") return;
  
  chrome.storage.local.get(["notes"], (result) => {
    const notes = result.notes || [];
    const newNote = {
      id: Date.now(),
      text: text.trim(),
      url: url,
      sourceTitle: title,
      title: customTitle || (text.trim().substring(0, 50) + (text.length > 50 ? "..." : "")),
      category: category || "未分类",
      time: new Date().toLocaleString(),
      timestamp: Date.now()
    };
    notes.unshift(newNote);
    if (notes.length > 500) notes.pop();
    
    chrome.storage.local.set({ notes: notes }, () => {
      console.log("笔记保存成功:", newNote.title);
    });
  });
}

// 显示保存对话框（带标题和分类输入）
function showSaveDialog(selectedText, tabUrl, tabTitle) {
  if (!selectedText || selectedText.trim() === "") {
    console.log("没有选中文字");
    return;
  }
  
  // 临时存储当前要保存的内容
  chrome.storage.local.set({
    pendingSave: {
      text: selectedText,
      url: tabUrl,
      sourceTitle: tabTitle
    }
  }, () => {
    console.log("pendingSave已存储");
  });
  
  // 打开保存对话框
  chrome.windows.create({
    url: chrome.runtime.getURL("detail.html?mode=save"),
    type: "popup",
    width: 500,
    height: 450
  });
}

// 右键菜单
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "saveNote",
    title: "📝 保存到笔记",
    contexts: ["selection"]
  });
  console.log("右键菜单已创建");
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "saveNote") {
    console.log("右键保存:", info.selectionText.substring(0, 50));
    showSaveDialog(info.selectionText, tab.url, tab.title);
  }
});

// 快捷键 Alt+S
chrome.commands.onCommand.addListener((command) => {
  if (command === "save-note") {
    console.log("快捷键触发");
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: () => window.getSelection().toString()
      }, (results) => {
        const selectedText = results[0]?.result;
        if (selectedText && selectedText.trim()) {
          showSaveDialog(selectedText, tabs[0].url, tabs[0].title);
        } else {
          console.log("没有选中文字");
        }
      });
    });
  }
});

// 监听来自detail页面的保存请求
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log("收到消息:", request.action);
  
  if (request.action === "saveWithDetails") {
    saveNote(request.text, request.url, request.sourceTitle, request.title, request.category);
    sendResponse({ success: true });
    return false;
  } 
  else if (request.action === "updateNote") {
    chrome.storage.local.get(["notes"], (result) => {
      let notes = result.notes || [];
      const index = notes.findIndex(n => n.id === request.id);
      if (index !== -1) {
        notes[index] = { ...notes[index], ...request.updates };
        chrome.storage.local.set({ notes: notes }, () => {
          sendResponse({ success: true });
        });
      } else {
        sendResponse({ success: false });
      }
    });
    return true;
  } 
  else if (request.action === "getNote") {
    chrome.storage.local.get(["notes"], (result) => {
      const notes = result.notes || [];
      const note = notes.find(n => n.id === request.id);
      sendResponse({ note: note });
    });
    return true;
  }
  
  return false;
});