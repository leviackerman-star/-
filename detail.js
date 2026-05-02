const DEFAULT_CATEGORIES = ['工作', '学习', '灵感', '待办', '未分类'];

const urlParams = new URLSearchParams(window.location.search);
const noteId = urlParams.get('id');
const mode = urlParams.get('mode');
const app = document.getElementById('app');

initialize();

async function initialize() {
  if (mode === 'save') {
    const result = await getStorage(['pendingSave']);
    const pending = result.pendingSave || {};
    await renderSaveMode(pending.text || '', pending.url || '', pending.sourceTitle || '');
    return;
  }

  if (noteId) {
    const response = await sendMessage({ action: 'getNote', id: parseInt(noteId, 10) });
    if (response && response.note) {
      await renderDetailMode(response.note);
    } else {
      app.innerHTML = '<div style="text-align:center;padding:40px;">笔记不存在</div>';
    }
    return;
  }

  app.innerHTML = '<div style="text-align:center;padding:40px;">没有可展示的笔记</div>';
}

function getStorage(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, resolve);
  });
}

function setStorage(items) {
  return new Promise((resolve) => {
    chrome.storage.local.set(items, resolve);
  });
}

function removeStorage(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.remove(keys, resolve);
  });
}

function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, resolve);
  });
}

function normalizeCategoryName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

function dedupeCategories(categories) {
  return Array.from(new Set(categories.map(normalizeCategoryName).filter(Boolean)));
}

async function loadCustomCategories() {
  const result = await getStorage(['customCategories']);
  return dedupeCategories(Array.isArray(result.customCategories) ? result.customCategories : []);
}

async function persistCustomCategories(categories) {
  const nextCategories = dedupeCategories(categories).filter(
    (category) => !DEFAULT_CATEGORIES.includes(category)
  );

  await setStorage({ customCategories: nextCategories });
  return nextCategories;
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

function buildDefaultTitle(text) {
  const content = String(text || '').trim();
  if (!content) return '无标题';
  return content.substring(0, 50) + (content.length > 50 ? '...' : '');
}

function buildCategoryOptions(categories, selectedCategory) {
  const normalizedSelected = normalizeCategoryName(selectedCategory) || '未分类';
  return dedupeCategories([...DEFAULT_CATEGORIES, ...categories, normalizedSelected]).map((category) => {
    const selected = category === normalizedSelected ? ' selected' : '';
    return `<option value="${escapeHtml(category)}"${selected}>${escapeHtml(category)}</option>`;
  }).join('');
}

async function populateCategorySelect(selectId, selectedCategory) {
  const select = document.getElementById(selectId);
  if (!select) return;

  const customCategories = await loadCustomCategories();
  select.innerHTML = buildCategoryOptions(customCategories, selectedCategory);
  select.value = normalizeCategoryName(selectedCategory) || '未分类';
}

async function addCategoryFromInput(inputId, selectId) {
  const input = document.getElementById(inputId);
  const select = document.getElementById(selectId);
  if (!input || !select) return;

  const categoryName = normalizeCategoryName(input.value);
  if (!categoryName) {
    input.focus();
    return;
  }

  const customCategories = await loadCustomCategories();
  const allCategories = dedupeCategories([...DEFAULT_CATEGORIES, ...customCategories]);
  if (!allCategories.includes(categoryName)) {
    await persistCustomCategories([...customCategories, categoryName]);
    showToast('已添加新分类');
  } else {
    showToast('这个分类已经存在');
  }

  await populateCategorySelect(selectId, categoryName);
  select.value = categoryName;
  input.value = '';
  input.focus();
}

async function wireCategoryEditor(options) {
  const {
    selectId,
    inputId,
    addButtonId,
    selectedCategory
  } = options;

  await populateCategorySelect(selectId, selectedCategory);

  const input = document.getElementById(inputId);
  const addButton = document.getElementById(addButtonId);

  addButton.addEventListener('click', async () => {
    await addCategoryFromInput(inputId, selectId);
  });

  input.addEventListener('keydown', async (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      await addCategoryFromInput(inputId, selectId);
    }
  });
}

function sanitizeUrl(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (/^(javascript|data):/i.test(value)) return '';
  return value;
}

function renderLink(url) {
  const safeUrl = sanitizeUrl(url);
  if (!safeUrl) return '无';
  return `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noreferrer">${escapeHtml(safeUrl)}</a>`;
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.style.position = 'fixed';
  toast.style.bottom = '24px';
  toast.style.left = '50%';
  toast.style.transform = 'translateX(-50%)';
  toast.style.background = '#2c3e50';
  toast.style.color = 'white';
  toast.style.padding = '8px 14px';
  toast.style.borderRadius = '20px';
  toast.style.fontSize = '12px';
  toast.style.zIndex = '9999';
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 1500);
}

async function deleteNoteById(id) {
  const result = await getStorage(['notes']);
  const notes = (result.notes || []).filter((note) => note.id !== id);
  await setStorage({ notes });
}

async function renderSaveMode(selectedText, url, sourceTitle) {
  app.innerHTML = `
    <div class="full-content">
      <h2>📝 保存新笔记</h2>
      <div class="title-input">
        <label>标题</label>
        <input type="text" id="titleInput" placeholder="输入标题..." value="${escapeHtml(buildDefaultTitle(selectedText))}">
      </div>
      <div class="category-select">
        <label>分类</label>
        <select id="categorySelect"></select>
        <div class="category-inline">
          <input type="text" id="newCategoryInput" placeholder="新增自定义分类">
          <button class="btn-secondary btn-inline" id="addCategoryBtn" type="button">添加分类</button>
        </div>
      </div>
      <div class="content-area">
        <label>内容</label>
        <textarea id="contentText" placeholder="可以在保存前继续编辑内容...">${escapeHtml(selectedText)}</textarea>
      </div>
      <div class="meta-info">
        📄 来源：${escapeHtml(sourceTitle || '未知页面')}<br>
        🔗 链接：${escapeHtml(url || '')}
      </div>
      <div class="button-group">
        <button class="btn-primary" id="saveBtn">💾 保存笔记</button>
        <button class="btn-secondary" id="cancelBtn">取消</button>
      </div>
    </div>
  `;

  await wireCategoryEditor({
    selectId: 'categorySelect',
    inputId: 'newCategoryInput',
    addButtonId: 'addCategoryBtn',
    selectedCategory: '未分类'
  });

  document.getElementById('saveBtn').addEventListener('click', async () => {
    const content = document.getElementById('contentText').value.trim();
    if (!content) {
      alert('笔记内容不能为空');
      return;
    }

    const titleInput = document.getElementById('titleInput').value.trim();
    const category = document.getElementById('categorySelect').value || '未分类';
    const response = await sendMessage({
      action: 'saveWithDetails',
      text: content,
      url,
      sourceTitle,
      title: titleInput || buildDefaultTitle(content),
      category
    });

    if (response && response.success) {
      await removeStorage('pendingSave');
      window.close();
    } else {
      alert('保存失败，请重试');
    }
  });

  document.getElementById('cancelBtn').addEventListener('click', () => {
    window.close();
  });
}

async function renderDetailMode(note) {
  let isEditing = false;

  async function render() {
    if (isEditing) {
      app.innerHTML = `
        <div class="full-content">
          <h2>✏️ 编辑笔记</h2>
          <div class="title-input">
            <label>标题</label>
            <input type="text" id="editTitle" value="${escapeHtml(note.title || '')}">
          </div>
          <div class="category-select">
            <label>分类</label>
            <select id="editCategory"></select>
            <div class="category-inline">
              <input type="text" id="editNewCategoryInput" placeholder="新增自定义分类">
              <button class="btn-secondary btn-inline" id="editAddCategoryBtn" type="button">添加分类</button>
            </div>
          </div>
          <div class="content-area">
            <label>内容（可编辑）</label>
            <textarea id="editContent" rows="12">${escapeHtml(note.text || '')}</textarea>
          </div>
          <div class="meta-info">
            📄 来源：${escapeHtml(note.sourceTitle || '未知')}<br>
            🔗 链接：${escapeHtml(note.url || '')}<br>
            ⏰ 创建时间：${escapeHtml(note.time || '')}
          </div>
          <div class="button-group">
            <button class="btn-primary" id="saveEditBtn">💾 保存修改</button>
            <button class="btn-secondary" id="cancelEditBtn">取消</button>
            <button class="btn-danger" id="deleteNoteBtn">🗑️ 删除笔记</button>
          </div>
        </div>
      `;

      await wireCategoryEditor({
        selectId: 'editCategory',
        inputId: 'editNewCategoryInput',
        addButtonId: 'editAddCategoryBtn',
        selectedCategory: note.category || '未分类'
      });

      document.getElementById('saveEditBtn').addEventListener('click', async () => {
        const newText = document.getElementById('editContent').value.trim();
        if (!newText) {
          alert('笔记内容不能为空');
          return;
        }

        const newTitle = document.getElementById('editTitle').value.trim();
        const newCategory = document.getElementById('editCategory').value || '未分类';
        const response = await sendMessage({
          action: 'updateNote',
          id: note.id,
          updates: {
            title: newTitle || buildDefaultTitle(newText),
            category: newCategory,
            text: newText
          }
        });

        if (response && response.success) {
          note = {
            ...note,
            title: newTitle || buildDefaultTitle(newText),
            category: newCategory,
            text: newText
          };
          window.close();
        } else {
          alert('保存失败');
        }
      });

      document.getElementById('cancelEditBtn').addEventListener('click', async () => {
        isEditing = false;
        await render();
      });

      document.getElementById('deleteNoteBtn').addEventListener('click', async () => {
        if (confirm('确定要删除这条笔记吗？')) {
          await deleteNoteById(note.id);
          window.close();
        }
      });

      return;
    }

    app.innerHTML = `
      <div class="full-content">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; gap:12px;">
          <h2>📄 ${escapeHtml(note.title || '无标题')}</h2>
          <span style="background:#e8f0fe; padding:4px 12px; border-radius:20px; font-size:12px; white-space:nowrap;">
            ${escapeHtml(note.category || '未分类')}
          </span>
        </div>
        <div class="content-text">${escapeHtml(note.text || '').replace(/\n/g, '<br>')}</div>
        <div class="meta-info">
          📄 来源：${escapeHtml(note.sourceTitle || '未知')}<br>
          🔗 链接：${renderLink(note.url)}<br>
          ⏰ 创建时间：${escapeHtml(note.time || '')}
        </div>
        <div class="button-group">
          <button class="btn-primary" id="editBtn">✏️ 编辑</button>
          <button class="btn-secondary" id="copyBtn">📋 复制内容</button>
          <button class="btn-danger" id="deleteBtn">🗑️ 删除</button>
        </div>
      </div>
    `;

    document.getElementById('editBtn').addEventListener('click', async () => {
      isEditing = true;
      await render();
    });

    document.getElementById('copyBtn').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(note.text || '');
        showToast('✅ 已复制到剪贴板');
      } catch (error) {
        console.error('复制失败:', error);
        alert('复制失败，请稍后重试');
      }
    });

    document.getElementById('deleteBtn').addEventListener('click', async () => {
      if (confirm('确定要删除这条笔记吗？')) {
        await deleteNoteById(note.id);
        window.close();
      }
    });
  }

  await render();
}
