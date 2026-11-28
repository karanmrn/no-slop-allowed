const film = document.querySelector('video');
const buttons = document.querySelectorAll('[data-cut]');
for (const button of buttons) {
  button.onclick = () => {
    for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
    film.poster = '../media/' + button.dataset.cut + '.jpg';
    film.src = '../media/' + button.dataset.cut + '.mp4';
    film.play().catch(() => {});
  };
}
const install = document.querySelector('#install');
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  install.hidden = false;
  install.onclick = async () => {
    install.hidden = true;
    await event.prompt();
  };
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
