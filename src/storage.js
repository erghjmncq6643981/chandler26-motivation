const appKey = 'chandler26-ipad-motivation-pwa';
const DB_VERSION = 3;
const MIGRATION_BACKUP_LIMIT = 20;
const backupListKey = appKey + ':migration-backups';
const cloudConfigKey = appKey + ':cloud-config';
const mediaKeyPrefix = appKey + ':media:';

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('Blob read failed'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

function sortBackupsDesc(list) {
  return (Array.isArray(list) ? list : []).slice().sort((a, b) => {
    const timeA = Number(a?.savedAt || 0);
    const timeB = Number(b?.savedAt || 0);
    if (timeB !== timeA) return timeB - timeA;
    return String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
  });
}

export function openStorage() {
  if (location.protocol === 'file:') {
    return Promise.resolve({
      load: async () => JSON.parse(localStorage.getItem(appKey) || 'null'),
      save: async (record, expectedRevision) => {
        const existing = JSON.parse(localStorage.getItem(appKey) || 'null');
        const currentRev = existing && Number.isInteger(existing.revision) ? existing.revision : 0;
        if (expectedRevision != null && existing && currentRev !== expectedRevision) {
          throw new Error('STALE_REVISION');
        }
        const nextRevision = currentRev + 1;
        localStorage.setItem(appKey, JSON.stringify({ ...record, revision: nextRevision }));
        return nextRevision;
      },
      saveMigrationBackup: async (entry) => {
        const prev = JSON.parse(localStorage.getItem(backupListKey) || '[]');
        const next = sortBackupsDesc([entry, ...prev.filter(x => x && x.id !== entry.id)]).slice(0, MIGRATION_BACKUP_LIMIT);
        localStorage.setItem(backupListKey, JSON.stringify(next));
        return next;
      },
      listMigrationBackups: async () => sortBackupsDesc(JSON.parse(localStorage.getItem(backupListKey) || '[]')),
      saveMediaBlob: async (entry) => {
        const dataUrl = entry.blob && typeof FileReader !== 'undefined' ? await blobToDataUrl(entry.blob) : (entry.dataUrl || '');
        const stored = { id: entry.id, dataUrl, mimeType: entry.mimeType || '', durationSec: entry.durationSec || 0, createdAt: entry.createdAt || '' };
        localStorage.setItem(mediaKeyPrefix + entry.id, JSON.stringify(stored));
        return stored;
      },
      getMediaBlob: async (id) => JSON.parse(localStorage.getItem(mediaKeyPrefix + id) || 'null'),
      deleteMediaBlob: async (id) => { if (id) localStorage.removeItem(mediaKeyPrefix + id); },
      loadCloudConfig: async () => JSON.parse(localStorage.getItem(cloudConfigKey) || 'null'),
      saveCloudConfig: async (cfg) => {
        if (cfg) localStorage.setItem(cloudConfigKey, JSON.stringify(cfg));
        else localStorage.removeItem(cloudConfigKey);
      }
    });
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(appKey, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('workspace')) db.createObjectStore('workspace');
      if (!db.objectStoreNames.contains('migrationBackups')) db.createObjectStore('migrationBackups', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('mediaBlobs')) db.createObjectStore('mediaBlobs', { keyPath: 'id' });
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB upgrade blocked'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve({
        load: () => new Promise((resolve, reject) => {
          const transaction = db.transaction('workspace', 'readonly');
          const record = transaction.objectStore('workspace').get('current');
          transaction.oncomplete = () => resolve(record.result);
          transaction.onabort = () => reject(transaction.error);
        }),
        save: (record, expectedRevision) => new Promise((resolve, reject) => {
          const transaction = db.transaction('workspace', 'readwrite');
          const store = transaction.objectStore('workspace');
          const getReq = store.get('current');
          let nextRevision = 1;
          let rejected = false;
          getReq.onsuccess = () => {
            const existing = getReq.result;
            const currentRev = existing && Number.isInteger(existing.revision) ? existing.revision : 0;
            if (expectedRevision != null && existing && currentRev !== expectedRevision) {
              rejected = true;
              transaction.abort();
              reject(new Error('STALE_REVISION'));
              return;
            }
            nextRevision = currentRev + 1;
            store.put({ ...record, revision: nextRevision }, 'current');
          };
          transaction.oncomplete = () => resolve(nextRevision);
          transaction.onabort = () => {
            if (!rejected) reject(transaction.error || new Error('Transaction aborted'));
          };
        }),
        saveMigrationBackup: (entry) => new Promise((resolve, reject) => {
          const transaction = db.transaction('migrationBackups', 'readwrite');
          const store = transaction.objectStore('migrationBackups');
          store.put(entry);
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            const sorted = sortBackupsDesc(allReq.result);
            for (const stale of sorted.slice(MIGRATION_BACKUP_LIMIT)) {
              store.delete(stale.id);
            }
          };
          transaction.oncomplete = () => resolve(entry);
          transaction.onabort = () => reject(transaction.error);
        }),
        listMigrationBackups: () => new Promise((resolve, reject) => {
          if (!db.objectStoreNames.contains('migrationBackups')) {
            resolve([]);
            return;
          }
          const transaction = db.transaction('migrationBackups', 'readonly');
          const allReq = transaction.objectStore('migrationBackups').getAll();
          transaction.oncomplete = () => resolve(sortBackupsDesc(allReq.result));
          transaction.onabort = () => reject(transaction.error);
        }),
        saveMediaBlob: (entry) => new Promise((resolve, reject) => {
          const transaction = db.transaction('mediaBlobs', 'readwrite');
          transaction.objectStore('mediaBlobs').put(entry);
          transaction.oncomplete = () => resolve(entry);
          transaction.onabort = () => reject(transaction.error);
        }),
        getMediaBlob: (id) => new Promise((resolve, reject) => {
          if (!id || !db.objectStoreNames.contains('mediaBlobs')) {
            resolve(null);
            return;
          }
          const transaction = db.transaction('mediaBlobs', 'readonly');
          const req = transaction.objectStore('mediaBlobs').get(id);
          transaction.oncomplete = () => resolve(req.result || null);
          transaction.onabort = () => reject(transaction.error);
        }),
        deleteMediaBlob: (id) => new Promise((resolve, reject) => {
          if (!id || !db.objectStoreNames.contains('mediaBlobs')) {
            resolve();
            return;
          }
          const transaction = db.transaction('mediaBlobs', 'readwrite');
          transaction.objectStore('mediaBlobs').delete(id);
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
        }),
        loadCloudConfig: () => new Promise((resolve, reject) => {
          if (!db.objectStoreNames.contains('workspace')) {
            resolve(null);
            return;
          }
          const transaction = db.transaction('workspace', 'readonly');
          const req = transaction.objectStore('workspace').get('cloudSyncConfig');
          transaction.oncomplete = () => resolve(req.result || null);
          transaction.onabort = () => reject(transaction.error);
        }),
        saveCloudConfig: (cfg) => new Promise((resolve, reject) => {
          if (!db.objectStoreNames.contains('workspace')) {
            resolve();
            return;
          }
          const transaction = db.transaction('workspace', 'readwrite');
          const store = transaction.objectStore('workspace');
          if (cfg) store.put(cfg, 'cloudSyncConfig');
          else store.delete('cloudSyncConfig');
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
        })
      });
    };
  });
}

export async function requestPersistentStorage() {
  if (location.protocol !== 'file:') {
    await navigator.storage?.persist?.();
  }
}

export async function registerOfflineWorker(onUpdateChange) {
  if (location.protocol === 'file:' || !('serviceWorker' in navigator)) {
    return { supported: false };
  }

  const workers = navigator.serviceWorker;
  const registration = await workers.register(new URL('sw.js', document.baseURI), { updateViaCache:'none' });
  const pageBuild = document.querySelector('meta[name=app-build]')?.content;
  let needsReload = false;
  const getUpdateStatus = () => {
    if (registration.waiting?.state === 'installed') return 'ready';
    if (needsReload) return 'reload';
    return registration.installing ? 'installing' : 'current';
  };
  let wasReady;
  const reflectUpdate = () => {
    const ready = ['ready','reload'].includes(getUpdateStatus());
    if (ready === wasReady) return;
    wasReady = ready;
    onUpdateChange?.(ready);
  };
  const checkPageBuild = async () => {
    const controller = workers.controller;
    if (!controller || !pageBuild) return;
    const activeBuild = await new Promise(resolve => {
      const channel = new MessageChannel();
      const finish = value => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(value);
      };
      const timeout = setTimeout(() => finish(null), 1400);
      channel.port1.onmessage = event => finish(event.data);
      try {
        controller.postMessage('get-build-version', [channel.port2]);
      } catch {
        finish(null);
      }
    });
    if (controller !== workers.controller || typeof activeBuild !== 'string') return;
    needsReload = activeBuild !== pageBuild;
    reflectUpdate();
  };
  const watched = new WeakSet();
  const watchWorker = worker => {
    if (!worker || watched.has(worker)) return;
    watched.add(worker);
    worker.addEventListener('statechange', reflectUpdate);
  };
  const watchRegistration = () => {
    watchWorker(registration.installing);
    watchWorker(registration.waiting);
    reflectUpdate();
  };
  registration.addEventListener('updatefound', watchRegistration);
  workers.addEventListener('controllerchange', () => {
    watchRegistration();
    void checkPageBuild();
  });
  window.addEventListener('pageshow', watchRegistration);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      watchRegistration();
      void checkPageBuild();
    }
  });
  watchRegistration();
  void checkPageBuild();

  return {
    supported: true,
    getUpdateStatus,
    checkForUpdate: async () => {
      await registration.update();
      await checkPageBuild();
      watchRegistration();
      return getUpdateStatus();
    },
    applyUpdate: async () => {
      const target = registration.waiting;
      if (target?.state !== 'installed') {
        await checkPageBuild();
        if (!needsReload) return false;
        location.reload();
        return true;
      }
      return new Promise(resolve => {
        const finish = applied => {
          clearTimeout(timeout);
          workers.removeEventListener('controllerchange', handleChange);
          target.removeEventListener('statechange', handleChange);
          if (applied) location.reload();
          resolve(applied);
        };
        const handleChange = () => {
          if (workers.controller === target && target.state === 'activated') finish(true);
          else if (target.state === 'redundant') finish(false);
        };
        const timeout = setTimeout(() => finish(false), 15000);
        workers.addEventListener('controllerchange', handleChange);
        target.addEventListener('statechange', handleChange);
        try {
          target.postMessage('activate-update');
        } catch {
          finish(false);
        }
      });
    }
  };
}
