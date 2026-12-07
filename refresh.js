const status = document.querySelector('#status');
const deadline = setTimeout(() => {
  status.textContent = '更新尚未完成，请确认本机预览服务正在运行，然后刷新此页。';
}, 10000);

async function refreshApp() {
  if (!('serviceWorker' in navigator)) {
    location.replace('./');
    return;
  }

  const workerUrl = new URL('./sw.js', document.baseURI);
  const registration = await navigator.serviceWorker.register(workerUrl);
  await registration.update();
  const worker = registration.installing || registration.waiting || registration.active;
  if (!worker) throw new Error('No app service worker');

  await new Promise((resolve, reject) => {
    function onStateChange() {
      if (worker.state === 'installed') worker.postMessage('activate-update');
      if (worker.state === 'activated' || worker.state === 'redundant') {
        worker.removeEventListener('statechange', onStateChange);
        if (worker.state === 'activated') resolve();
        else reject(new Error('App update was replaced'));
      }
    }
    worker.addEventListener('statechange', onStateChange);
    onStateChange();
  });
  location.replace('./');
}

refreshApp().catch(error => {
  console.error('Could not update app', error);
  status.textContent = '更新失败，请确认本机预览服务正在运行，然后刷新此页。';
}).finally(() => clearTimeout(deadline));
