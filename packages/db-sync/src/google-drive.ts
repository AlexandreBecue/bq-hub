import { ref } from 'vue';
import type { Table } from 'dexie';
import type { BQDatabase, CollectionSchema, RecordEntry, SavedView, RecordTemplate } from './index';

const SHARED_COLLECTION_IDS_BY_APP: Record<string, string[]> = {
  'bq-bank': ['col-9w4b1v8zp'],
  'bq-car': ['col-9w4b1v8zp'],
  'bq-cook': ['col-9w4b1v8zp'],
  'bq-health': ['col-9w4b1v8zp']
};

const stableStringify = (value: any): string => JSON.stringify(value, (_key, item) => {
  if (!item || Array.isArray(item) || typeof item !== 'object') return item;
  return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
});

const settingSignature = (value: string): string => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(36);
};

export class BQDriveSync {
  private db: BQDatabase;
  private syncFileName: string;
  private appPrefix: string;

  // Reactive States for Google Drive Sync
  public isDriveConnected = ref(localStorage.getItem('bq_drive_connected') === 'true');
  public lastSyncTime = ref(localStorage.getItem('bq_last_sync_time') || '');
  public syncStatusMsg = ref('');
  public isSyncing = ref(false);

  private googleGisClient: any = null;

  constructor(db: BQDatabase, syncFileName: string = 'bq-hub-sync.json', appPrefix: string = 'bq-graph') {
    this.db = db;
    this.syncFileName = syncFileName;
    this.appPrefix = appPrefix.toLowerCase();
  }

  private isAppCollection(collection: CollectionSchema): boolean {
    return this.appPrefix === 'bq-graph' ||
      (SHARED_COLLECTION_IDS_BY_APP[this.appPrefix] || []).includes(collection.id) ||
      collection.name.toLowerCase().startsWith(this.appPrefix);
  }

  private scopeBackup(data: any) {
    const collections = (data?.collections || []).filter((collection: CollectionSchema) => this.isAppCollection(collection));
    const sharedCollectionIds = SHARED_COLLECTION_IDS_BY_APP[this.appPrefix] || [];
    const collectionIds = new Set([...collections.map((collection: CollectionSchema) => collection.id), ...sharedCollectionIds]);
    return {
      collections,
      records: (data?.records || []).filter((record: RecordEntry) => collectionIds.has(record.collectionId)),
      views: (data?.views || []).filter((view: SavedView) => collectionIds.has(view.collectionId)),
      templates: (data?.templates || []).filter((template: RecordTemplate) => collectionIds.has(template.collectionId))
    };
  }

  private async getLocalScopedData() {
    const collections = (await this.db.collections.toArray()).filter(collection => this.isAppCollection(collection));
    if (this.appPrefix === 'bq-graph') {
      const [records, views, templates] = await Promise.all([
        this.db.records.toArray(), this.db.views.toArray(), this.db.templates.toArray()
      ]);
      return { collections, records, views, templates };
    }

    const sharedCollectionIds = SHARED_COLLECTION_IDS_BY_APP[this.appPrefix] || [];
    const collectionIds = [...new Set([...collections.map(collection => collection.id), ...sharedCollectionIds])];
    if (!collectionIds.length) return { collections, records: [], views: [], templates: [] };
    const [records, views, templates] = await Promise.all([
      this.db.records.where('collectionId').anyOf(collectionIds).toArray(),
      this.db.views.where('collectionId').anyOf(collectionIds).toArray(),
      this.db.templates.where('collectionId').anyOf(collectionIds).toArray()
    ]);
    return { collections, records, views, templates };
  }

  private mergeCloudList<T extends { id?: string; createdAt?: number; updatedAt?: number }>(cloudList: T[], localList: T[]): T[] {
    const map = new Map<string, T>(cloudList.filter(item => item.id).map(item => [item.id!, item]));
    for (const localItem of localList) {
      if (!localItem.id) continue;
      const cloudItem = map.get(localItem.id);
      const localTime = localItem.updatedAt || localItem.createdAt || 0;
      const cloudTime = cloudItem?.updatedAt || cloudItem?.createdAt || 0;
      if (!cloudItem || localTime >= cloudTime) map.set(localItem.id, localItem);
    }
    return Array.from(map.values());
  }

  private async writeChangedRows(table: Table<any, any>, localList: any[], mergedList: any[]) {
    const localById = new Map(localList.filter(item => item.id).map(item => [item.id, item]));
    const changed = mergedList.filter(item => {
      const local = localById.get(item.id);
      return !local || JSON.stringify(local) !== JSON.stringify(item);
    });
    if (changed.length) await table.bulkPut(changed);
  }

  /**
   * Load Google API script dynamically
   */
  public loadGoogleScript(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (document.getElementById('google-gis-script')) {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.id = 'google-gis-script';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Échec du chargement de Google GIS client.'));
      document.head.appendChild(script);
    });
  }

  /**
   * Initialize Google Identity Services Client with drive.appdata scope
   */
  public initializeGisClient(clientId: string, callback: (token: string) => void) {
    if (this.googleGisClient) return;

    this.googleGisClient = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: (response: any) => {
        if (response.error) {
          this.syncStatusMsg.value = 'Authentification annulée ou refusée.';
          this.isDriveConnected.value = false;
          localStorage.setItem('bq_drive_connected', 'false');
          return;
        }
        const token = response.access_token;
        localStorage.setItem('bq_google_auth_token', token);
        localStorage.setItem('bq_google_token_expiry', String(Date.now() + (Number(response.expires_in) * 1000)));
        this.isDriveConnected.value = true;
        localStorage.setItem('bq_drive_connected', 'true');
        callback(token);
      }
    });
  }

  public connectGoogleDrive() {
    if (this.googleGisClient) {
      this.googleGisClient.requestAccessToken();
    } else {
      const errorMsg = 'Erreur : Google Client non initialisé (vérifie que ton fichier .env local contient les configurations Google nécessaires).';
      this.syncStatusMsg.value = errorMsg;
      console.error(errorMsg);
    }
  }

  public disconnectGoogleDrive() {
    localStorage.removeItem('bq_google_auth_token');
    localStorage.removeItem('bq_google_token_expiry');
    localStorage.setItem('bq_drive_connected', 'false');
    this.isDriveConnected.value = false;
    this.syncStatusMsg.value = 'Compte Google déconnecté.';
  }

  public checkSavedConnectionState() {
    const token = localStorage.getItem('bq_google_auth_token');
    const expiry = Number(localStorage.getItem('bq_google_token_expiry') || '0');
    
    if (token && Date.now() < expiry) {
      this.isDriveConnected.value = true;
      localStorage.setItem('bq_drive_connected', 'true');
    } else {
      this.disconnectGoogleDrive();
    }
  }

  private async getValidAuthToken(): Promise<string> {
    const token = localStorage.getItem('bq_google_auth_token');
    const expiry = Number(localStorage.getItem('bq_google_token_expiry') || '0');

    if (token && Date.now() < expiry) {
      return token;
    }

    return new Promise((resolve, reject) => {
      if (!this.googleGisClient) {
        reject(new Error('Google Client non initialisé.'));
        return;
      }
      this.googleGisClient.callback = (response: any) => {
        if (response.error) {
          reject(new Error('Authentification annulée.'));
          return;
        }
        const token = response.access_token;
        localStorage.setItem('bq_google_auth_token', token);
        localStorage.setItem('bq_google_token_expiry', String(Date.now() + (Number(response.expires_in) * 1000)));
        this.isDriveConnected.value = true;
        localStorage.setItem('bq_drive_connected', 'true');
        resolve(token);
      };
      this.googleGisClient.requestAccessToken();
    });
  }

  /**
   * Find the sync file in user's Drive hidden appDataFolder
   */
  private async findSyncFileId(token: string): Promise<string | null> {
    const q = encodeURIComponent(`name = '${this.syncFileName}' and trashed = false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&spaces=appDataFolder&fields=files(id,name)`;
    
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    
    if (!resp.ok) {
      if (resp.status === 401) {
        this.disconnectGoogleDrive();
        throw new Error('Session Google expirée. Reconnecte-toi.');
      }
      throw new Error('Impossible d\'interroger Google Drive.');
    }
    
    const data = await resp.json();
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
    return null;
  }

  private async downloadCloudData(token: string, fileId: string): Promise<any> {
    const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    
    if (!resp.ok) {
      throw new Error('Erreur de téléchargement de la sauvegarde.');
    }
    
    return await resp.json();
  }

  private async uploadCloudData(token: string, backupData: any, fileId?: string): Promise<string> {
    const metadata: any = {
      name: this.syncFileName,
      mimeType: 'application/json'
    };
    
    if (!fileId) {
      metadata.parents = ['appDataFolder'];
    }
    
    const boundary = 'bq_hub_sync_boundary';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;
    
    const body = 
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      'Content-Type: application/json\r\n\r\n' +
      JSON.stringify(backupData) +
      closeDelimiter;

    const url = fileId 
      ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
      
    const method = fileId ? 'PATCH' : 'POST';

    const resp = await fetch(url, {
      method: method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body: body
    });

    if (!resp.ok) {
      throw new Error('Erreur de téléversement vers Google Drive.');
    }

    const fileInfo = await resp.json();
    return fileInfo.id;
  }

  // --- Smart Merge Engine ---

  private mergeLists(localList: any[], cloudList: any[]): any[] {
    const map = new Map<string, any>();
    
    // Insert all local items
    localList.forEach(item => {
      map.set(item.id, item);
    });
    
    // Merge cloud items
    cloudList.forEach(cloudItem => {
      const localItem = map.get(cloudItem.id);
      if (!localItem) {
        // Cloud item doesn't exist locally: accept it
        map.set(cloudItem.id, cloudItem);
      } else {
        // Conflict: compare last update timestamps
        const localTime = localItem.updatedAt || localItem.createdAt || 0;
        const cloudTime = cloudItem.updatedAt || cloudItem.createdAt || 0;
        
        if (cloudTime > localTime) {
          // Cloud item is newer: replace local
          map.set(cloudItem.id, cloudItem);
        }
      }
    });
    
    return Array.from(map.values());
  }

  /**
   * Exports relevant non-transient settings from localStorage
   */
  public exportLocalSettings(): Record<string, { val: string; time: number }> {
    const settings: Record<string, { val: string; time: number }> = {};
    const excluded = [
      'bq_google_auth_token',
      'bq_google_token_expiry',
      'bq_drive_connected',
      'bq_last_sync_time',
      '-active-tab',
      '-active-vehicle',
      '-active-context',
      '-active-collection-id',
      '-active-session',
      'bq_settings_sync_signatures'
    ];

    let timestamps: Record<string, number> = {};
    let signatures: Record<string, string> = {};
    try {
      timestamps = JSON.parse(localStorage.getItem('bq_settings_timestamps') || '{}');
    } catch {
      timestamps = {};
    }
    try {
      signatures = JSON.parse(localStorage.getItem('bq_settings_sync_signatures') || '{}');
    } catch {
      signatures = {};
    }

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key === 'bq_settings_timestamps') continue;
      if (!key.startsWith('bq-') && !key.startsWith('bq_')) continue;
      if (excluded.some(ex => key === ex || key.endsWith(ex))) continue;

      const val = localStorage.getItem(key);
      if (val !== null) {
        const signature = settingSignature(val);
        if (signatures[key] && signatures[key] !== signature) timestamps[key] = Date.now();
        else if (!timestamps[key]) timestamps[key] = Date.now();
        signatures[key] = signature;
        settings[key] = {
          val,
          time: timestamps[key]
        };
      }
    }
    localStorage.setItem('bq_settings_timestamps', JSON.stringify(timestamps));
    localStorage.setItem('bq_settings_sync_signatures', JSON.stringify(signatures));
    return settings;
  }

  /**
   * Merges cloud settings into local localStorage and returns the unified map
   */
  public mergeSettings(cloudSettings: Record<string, any> = {}): Record<string, { val: string; time: number }> {
    const local = this.exportLocalSettings();
    const merged: Record<string, { val: string; time: number }> = { ...local };
    let timestamps: Record<string, number> = {};
    let signatures: Record<string, string> = {};
    try {
      timestamps = JSON.parse(localStorage.getItem('bq_settings_timestamps') || '{}');
    } catch {
      timestamps = {};
    }
    try {
      signatures = JSON.parse(localStorage.getItem('bq_settings_sync_signatures') || '{}');
    } catch {
      signatures = {};
    }

    for (const [key, cloudEntry] of Object.entries(cloudSettings)) {
      const cloudVal = typeof cloudEntry === 'object' && cloudEntry !== null && 'val' in cloudEntry ? String(cloudEntry.val) : String(cloudEntry);
      const cloudTime = typeof cloudEntry === 'object' && cloudEntry !== null && 'time' in cloudEntry ? Number(cloudEntry.time) : 0;

      const localEntry = local[key];
      if (!localEntry) {
        localStorage.setItem(key, cloudVal);
        timestamps[key] = cloudTime || Date.now();
        signatures[key] = settingSignature(cloudVal);
        merged[key] = { val: cloudVal, time: timestamps[key] };
      } else if (cloudTime > (localEntry.time || 0)) {
        localStorage.setItem(key, cloudVal);
        timestamps[key] = cloudTime;
        signatures[key] = settingSignature(cloudVal);
        merged[key] = { val: cloudVal, time: cloudTime };
      }
    }

    localStorage.setItem('bq_settings_timestamps', JSON.stringify(timestamps));
    localStorage.setItem('bq_settings_sync_signatures', JSON.stringify(signatures));
    return merged;
  }

  public async syncMergeDatabase(cloudData: any): Promise<boolean> {
    const cloudScope = this.scopeBackup(cloudData);
    const localScope = await this.getLocalScopedData();
    const mergedCollections = this.mergeLists(localScope.collections, cloudScope.collections);
    const mergedRecords = this.mergeLists(localScope.records, cloudScope.records);
    const mergedViews = this.mergeLists(localScope.views, cloudScope.views);
    const mergedTemplates = this.mergeLists(localScope.templates, cloudScope.templates);
    await this.db.transaction('rw', [this.db.collections, this.db.records, this.db.views, this.db.templates], async () => {
      await this.writeChangedRows(this.db.collections, localScope.collections, mergedCollections);
      await this.writeChangedRows(this.db.records, localScope.records, mergedRecords);
      await this.writeChangedRows(this.db.views, localScope.views, mergedViews);
      await this.writeChangedRows(this.db.templates, localScope.templates, mergedTemplates);
    });

    return true;
  }

  /**
   * Trigger dynamic synchronisation with Google Drive sync file
   */
  public async triggerGoogleDriveSync(tokenOverride?: string): Promise<boolean> {
    this.isSyncing.value = true;
    this.syncStatusMsg.value = 'Connexion à Google Drive...';
    
    try {
      const token = tokenOverride || await this.getValidAuthToken();
      const fileId = await this.findSyncFileId(token);
      
      const localData = await this.getLocalScopedData();
      
      const localBackup = {
        version: 2,
        ...localData,
        settings: this.exportLocalSettings(),
        exportedAt: Date.now()
      };
      
      if (!fileId) {
        // Scenario A: First sync ever! Simply upload local data to a new file
        this.syncStatusMsg.value = 'Premier enregistrement sur Google Drive...';
        await this.uploadCloudData(token, localBackup);
      } else {
        // Scenario B: Sync file exists! Download, merge, and upload result
        this.syncStatusMsg.value = 'Téléchargement de la version Cloud...';
        const cloudBackup = await this.downloadCloudData(token, fileId);
        
        this.syncStatusMsg.value = 'Fusion des données locales et distantes...';
        await this.syncMergeDatabase(cloudBackup);
        const mergedSettings = this.mergeSettings(cloudBackup.settings || {});
        
        // Get the freshly merged database state to save it back to the Cloud
        const mergedLocalData = await this.getLocalScopedData();
        const mergedCollections = this.mergeCloudList(cloudBackup.collections || [], mergedLocalData.collections);
        const mergedRecords = this.mergeCloudList(cloudBackup.records || [], mergedLocalData.records);
        const mergedViews = this.mergeCloudList(cloudBackup.views || [], mergedLocalData.views);
        const mergedTemplates = this.mergeCloudList(cloudBackup.templates || [], mergedLocalData.templates);
        
        const mergedBackup = {
          ...cloudBackup,
          version: 2,
          collections: mergedCollections,
          records: mergedRecords,
          views: mergedViews,
          templates: mergedTemplates,
          settings: mergedSettings,
          exportedAt: cloudBackup.exportedAt || Date.now()
        };
        const cloudContent = stableStringify({
          version: cloudBackup.version,
          collections: cloudBackup.collections || [], records: cloudBackup.records || [],
          views: cloudBackup.views || [], templates: cloudBackup.templates || [], settings: cloudBackup.settings || {}
        });
        const mergedContent = stableStringify({
          version: mergedBackup.version,
          collections: mergedBackup.collections, records: mergedBackup.records,
          views: mergedBackup.views, templates: mergedBackup.templates, settings: mergedBackup.settings
        });
        if (mergedContent !== cloudContent) {
          this.syncStatusMsg.value = 'Mise à jour du fichier sur Google Drive...';
          mergedBackup.exportedAt = Date.now();
          await this.uploadCloudData(token, mergedBackup, fileId);
        } else {
          this.syncStatusMsg.value = 'Aucune modification à synchroniser.';
        }
      }
      
      const now = new Date();
      const dateStr = 'le ' + now.toLocaleDateString('fr-FR') + ' à ' + now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      this.lastSyncTime.value = dateStr;
      localStorage.setItem('bq_last_sync_time', dateStr);
      
      this.syncStatusMsg.value = 'Données synchronisées avec succès.';
      this.isSyncing.value = false;
      return true;
    } catch (err: any) {
      this.isSyncing.value = false;
      this.syncStatusMsg.value = err.message || 'Erreur lors de la synchronisation.';
      console.error('Erreur Synchro Drive:', err);
      return false;
    }
  }
}
