'use strict';
(() => {
  const reader = () => document.querySelector('.reader-paper');
  const message = 'Nội dung truyện được bảo vệ bản quyền. Vui lòng chia sẻ đường dẫn gốc, không sao chép hoặc đăng lại trái phép.';
  let timer;
  function notify() {
    const box = document.getElementById('copyright-notice');
    if (!box) return;
    box.textContent = message;
    box.classList.add('is-visible');
    clearTimeout(timer);
    timer = setTimeout(() => { box.classList.remove('is-visible'); box.textContent = ''; }, 4200);
  }
  function inReader(event) {
    const node = reader();
    if (!node) return false;
    if (event.target instanceof Node && node.contains(event.target)) return true;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) {
      for (let i = 0; i < sel.rangeCount; i++) {
        try { if (sel.getRangeAt(i).intersectsNode(node)) return true; } catch {}
      }
    }
    return false;
  }
  function editable(event) {
    return event.target instanceof Element &&
      !!event.target.closest('input,textarea,select,[contenteditable="true"]');
  }
  document.addEventListener('contextmenu', event => {
    if (event.target instanceof Element && event.target.closest('.reader-paper') && !event.target.closest('video')) {
      event.preventDefault(); notify();
    }
  });
  document.addEventListener('selectstart', event => {
    if (event.target instanceof Node && reader()?.contains(event.target)) event.preventDefault();
  });
  document.addEventListener('dragstart', event => {
    if (event.target instanceof Node && reader()?.contains(event.target)) event.preventDefault();
  });
  for (const type of ['copy', 'cut']) {
    document.addEventListener(type, event => {
      if (editable(event) || !inReader(event)) return;
      event.preventDefault();
      if (event.clipboardData) {
        event.clipboardData.setData('text/plain', message + '\nNguồn: ' + location.href);
      }
      notify();
    });
  }
  document.addEventListener('keydown', event => {
    if (editable(event) || (event.target instanceof Element && event.target.closest('video')) || !inReader(event) || !(event.ctrlKey || event.metaKey)) return;
    // The copy event handles clipboard replacement; do not block browser shortcuts globally.
    if (event.key.toLowerCase() === 'a') { event.preventDefault(); notify(); }
  });
})();
