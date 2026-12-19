const input = document.getElementById('myInput');
input.addEventListener('input', () => {
  localStorage.setItem('savedText', input.value);
});

// Load saved data when the page opens
window.addEventListener('DOMContentLoaded', () => {
  input.value = localStorage.getItem('savedText') || '';
});