const DEFAULT_CATEGORIES = ['工作', '学习', '灵感', '待办', '未分类'];

let currentCategory = '全部';
let allNotes = [];
let customCategories = [];

function normalizeCategoryName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

function dedupeCategories(categories) {
  return Array.from(new Set(categories.map(normalizeCategoryName).filter(Boolean)));
}

function getAvailableCategories(notes = allNotes, extras = customCategories) {
  const noteCategories = notes
    .map((note) => normalizeCategoryName(note.category))
    .filter(Boolean);

  return ['全部', ...dedupeCategories([...DEFAULT_CATEGORIES, ...extras, ...noteCategories])];
}

function escapeHtml(value) {
  if (value === null || value === undefined) return '';

  return String(value).replace(/[&<>"']/g, (char) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return entities[char];
  });
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.style.position = 'fixed';
  toast.style.bottom = '70px';
  toast.style.left = '50%';
  toast.style.transform = 'translateX(-50%)';
  toast.style.background = '#2c3e50';
  toast.style.color = 'white';
  toast.style.padding = '6px 12px';
  toast.style.borderRadius = '20px';
  toast.style.fontSize = '12px';
  toast.style.zIndex = '9999';
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 1500);
}

function renderCategoryBar() {
  const categories = getAvailableCategories();
  if (currentCategory !== '全部' && !categories.includes(currentCategory)) {
    currentCategory = '全部';
  }

  const container = document.getElementById('categoryBar');
  container.innerHTML = categories.map((category) => `
    <div class="category-chip ${currentCategory === category ? 'active' : ''}" data-cat="${escapeHtml(category)}">
      ${escapeHtml(category)}
    </div>
  `).join('');

  document.querySelectorAll('.category-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      currentCategory = chip.getAttribute('data-cat');
      renderCategoryBar();
      renderNotes();
    });
  });
}

function renderNotes(notes = allNotes) {
  const container = document.getElementById('notesList');
  const searchTerm = document.getElementById('searchInput').value.trim().toLowerCase();

  let filtered = notes;
  if (currentCategory !== '全部') {
    filtered = filtered.filter((note) => normalizeCategoryName(note.category) === currentCategory);
  }

  if (searchTerm) {
    filtered = filtered.filter((note) => {
      const fields = [note.text, note.title, note.sourceTitle];
      return fields.some((field) => String(field || '').toLowerCase().includes(searchTerm));
    });
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state">
      <span>📭</span>
      <p>${searchTerm || currentCategory !== '全部' ? '没有找到匹配的笔记' : '暂无笔记'}</p>
    </div>`;
    return;
  }

  container.innerHTML = filtered.map((note) => `
    <div class="note-card" data-id="${note.id}">
      <div class="card-header">
        <div class="note-title" title="${escapeHtml(note.title || '无标题')}">${escapeHtml(note.title || '无标题')}</div>
        <div class="category-badge">${escapeHtml(note.category || '未分类')}</div>
      </div>
      <div class="note-text">${escapeHtml((note.text || '').substring(0, 150))}${(note.text || '').length > 150 ? '...' : ''}</div>
      <div class="note-meta">
        <div class="note-source" title="${escapeHtml(note.sourceTitle || '未知页面')}">
          📄 ${escapeHtml((note.sourceTitle || '未知页面').substring(0, 30))}
        </div>
        <div class="note-actions">
          <button class="copy-btn" data-id="${note.id}" title="复制内容">📋</button>
          <button class="delete-btn" data-id="${note.id}" title="删除笔记">🗑️</button>
        </div>
      </div>
      <div class="note-meta" style="border-top: none; padding-top: 0; margin-top: 4px;">
        ⏰ ${escapeHtml(note.time || '')}
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.note-card').forEach((card) => {
    card.addEventListener('click', (event) => {
      if (event.target.closest('.copy-btn') || event.target.closest('.delete-btn')) {
        return;
      }

      openDetailPage(parseInt(card.getAttribute('data-id'), 10));
    });
  });

  document.querySelectorAll('.copy-btn').forEach((button) => {
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      const noteId = parseInt(button.getAttribute('data-id'), 10);
      const note = allNotes.find((item) => item.id === noteId);
      if (!note) return;

      await copyToClipboard(note.text || '');
    });
  });

  document.querySelectorAll('.delete-btn').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const noteId = parseInt(button.getAttribute('data-id'), 10);
      if (confirm('确定删除这条笔记吗？')) {
        deleteNote(noteId);
      }
    });
  });
}

function openDetailPage(noteId) {
  chrome.windows.create({
    url: chrome.runtime.getURL(`detail.html?id=${noteId}`),
    type: 'popup',
    width: 600,
    height: 560
  });
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast('✅ 已复制');
  } catch (error) {
    console.error('复制失败:', error);
    alert('复制失败，请稍后重试');
  }
}

function deleteNote(id) {
  chrome.storage.local.get(['notes'], (result) => {
    const notes = (result.notes || []).filter((note) => note.id !== id);
    chrome.storage.local.set({ notes }, () => {
      loadData();
    });
  });
}

function loadData() {
  chrome.storage.local.get(['notes', 'customCategories'], (result) => {
    allNotes = Array.isArray(result.notes) ? result.notes : [];
    customCategories = dedupeCategories(Array.isArray(result.customCategories) ? result.customCategories : []);

    renderCategoryBar();
    renderNotes();
  });
}

function addCustomCategory() {
  const categoryName = normalizeCategoryName(prompt('输入新的分类名称'));
  if (!categoryName) return;

  const availableCategories = getAvailableCategories();
  if (availableCategories.includes(categoryName)) {
    currentCategory = categoryName;
    renderCategoryBar();
    renderNotes();
    showToast('这个分类已经存在');
    return;
  }

  customCategories = dedupeCategories([...customCategories, categoryName]);
  chrome.storage.local.set({ customCategories }, () => {
    currentCategory = categoryName;
    loadData();
    showToast('已添加新分类');
  });
}

function exportNotes() {
  chrome.storage.local.get(['notes'], (result) => {
    const notes = result.notes || [];
    if (notes.length === 0) {
      alert('暂无笔记可导出');
      return;
    }

    const exportText = notes.map((note) =>
      `【${note.time || ''}】\n标题：${note.title || '无标题'}\n分类：${note.category || '未分类'}\n来源：${note.sourceTitle || '未知页面'}\n链接：${note.url || ''}\n内容：${note.text || ''}\n${'='.repeat(50)}`
    ).join('\n\n');

    const blob = new Blob([exportText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `notes_${new Date().toISOString().replace(/[:]/g, '-').slice(0, 19)}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  });
}

function clearAllNotes() {
  if (confirm('⚠️ 确定要清空所有笔记吗？此操作不可撤销。')) {
    chrome.storage.local.set({ notes: [] }, () => {
      loadData();
    });
  }
}

let searchTimeout;
document.getElementById('searchInput').addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => renderNotes(), 200);
});

document.getElementById('addCategoryBtn').addEventListener('click', addCustomCategory);
document.getElementById('exportBtn').addEventListener('click', exportNotes);
document.getElementById('clearBtn').addEventListener('click', clearAllNotes);

loadData();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.notes || changes.customCategories)) {
    loadData();
  }
});
