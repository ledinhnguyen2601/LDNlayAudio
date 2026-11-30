/**
 * LDNlay Storage (storage.js)
 * IndexedDB persistence for audio Blobs, pad configurations, and show settings.
 * Database: LDNlayDB (v1)
 * Object Stores:
 *  - pads (keyPath: 'index'): { index, fileBlob, originalFileName, fileName, displayName, mode, loop, gain, cueIn, cueOut }
 *  - settings (keyPath: 'key'): { key, value }
 */

class LDNlayStorage {
  constructor() {
    this.dbName = 'LDNlayDB';
    this.dbVersion = 1;
    /** @type {IDBDatabase|null} */
    this.db = null;
  }

  /**
   * Open or return existing IndexedDB connection.
   * @returns {Promise<IDBDatabase|null>}
   */
  open() {
    if (this.db) return Promise.resolve(this.db);
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('pads')) {
          db.createObjectStore('pads', { keyPath: 'index' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      };

      request.onsuccess = (event) => {
        this.db = event.target.result;
        resolve(this.db);
      };

      request.onerror = (event) => {
        console.warn('LDNlayStorage open error:', event.target.error);
        reject(event.target.error);
      };
    });
  }

  /**
   * Save a pad record (audio Blob + config) to IndexedDB.
   * @param {object} record
   * @returns {Promise<void>}
   */
  async savePad(record) {
    const db = await this.open().catch(() => null);
    if (!db) return;

    return new Promise((resolve, reject) => {
      const tx = db.transaction('pads', 'readwrite');
      const store = tx.objectStore('pads');
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Delete a pad record from IndexedDB.
   * @param {number} index
   * @returns {Promise<void>}
   */
  async deletePad(index) {
    const db = await this.open().catch(() => null);
    if (!db) return;

    return new Promise((resolve, reject) => {
      const tx = db.transaction('pads', 'readwrite');
      const store = tx.objectStore('pads');
      store.delete(index);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Clear all saved pads from IndexedDB.
   * @returns {Promise<void>}
   */
  async clearAllPads() {
    const db = await this.open().catch(() => null);
    if (!db) return;

    return new Promise((resolve, reject) => {
      const tx = db.transaction('pads', 'readwrite');
      const store = tx.objectStore('pads');
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Load all pad records sorted by index.
   * @returns {Promise<Array<object>>}
   */
  async loadAllPads() {
    const db = await this.open().catch(() => null);
    if (!db) return [];

    return new Promise((resolve, reject) => {
      const tx = db.transaction('pads', 'readonly');
      const store = tx.objectStore('pads');
      const req = store.getAll();
      req.onsuccess = () => {
        const result = (req.result || []).sort((a, b) => a.index - b.index);
        resolve(result);
      };
      req.onerror = () => reject(req.error);
    });
  }

  /**
   * Save a setting key/value pair.
   * @param {string} key
   * @param {*} value
   * @returns {Promise<void>}
   */
  async saveSetting(key, value) {
    const db = await this.open().catch(() => null);
    if (!db) return;

    return new Promise((resolve, reject) => {
      const tx = db.transaction('settings', 'readwrite');
      const store = tx.objectStore('settings');
      store.put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Load a setting value by key.
   * @param {string} key
   * @returns {Promise<*>}
   */
  async loadSetting(key) {
    const db = await this.open().catch(() => null);
    if (!db) return null;

    return new Promise((resolve, reject) => {
      const tx = db.transaction('settings', 'readonly');
      const store = tx.objectStore('settings');
      const req = store.get(key);
      req.onsuccess = () => {
        resolve(req.result ? req.result.value : null);
      };
      req.onerror = () => reject(req.error);
    });
  }

  /**
   * Convert a Blob to a base64 Data URL string.
   * @param {Blob} blob
   * @returns {Promise<string>}
   */
  static blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Convert a base64 Data URL string back into a Blob.
   * @param {string} dataUrl
   * @returns {Blob}
   */
  static dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(',');
    const header = parts[0] || '';
    const base64 = parts[1] || '';
    const mimeMatch = header.match(/data:([^;]+);base64/);
    const mime = mimeMatch ? mimeMatch[1] : 'audio/mpeg';
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { LDNlayStorage };
}

