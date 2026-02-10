const DB_NAME = 'GestaoImobiliariaDB';
const DB_VERSION = 1;
let db = null;

async function initDB() {
    return new Promise((resolve, reject) => {
        try {
            if (!window.indexedDB) {
                console.warn('IndexedDB not supported, using localStorage fallback');
                resolve(null);
                return;
            }
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onerror = (event) => {
                console.error('IndexedDB error:', event.target.error);
                reject(event.target.error);
            };
            request.onsuccess = () => {
                db = request.result;
                console.log('IndexedDB initialized successfully');
                resolve(db);
            };
            request.onupgradeneeded = (event) => {
                const database = event.target.result;
                if (!database.objectStoreNames.contains('imoveis')) {
                    const imoveisStore = database.createObjectStore('imoveis', { keyPath: 'id' });
                    imoveisStore.createIndex('nome', 'nome', { unique: false });
                    imoveisStore.createIndex('deleted_at', 'deleted_at', { unique: false });
                }
                if (!database.objectStoreNames.contains('despesas')) {
                    const despesasStore = database.createObjectStore('despesas', { keyPath: 'id' });
                    despesasStore.createIndex('imovel_id', 'imovel_id', { unique: false });
                    despesasStore.createIndex('ano_referencia', 'ano_referencia', { unique: false });
                }
                if (!database.objectStoreNames.contains('recebimentos')) {
                    const recebimentosStore = database.createObjectStore('recebimentos', { keyPath: 'id' });
                    recebimentosStore.createIndex('imovel_id', 'imovel_id', { unique: false });
                    recebimentosStore.createIndex('ativo', 'ativo', { unique: false });
                }
            };
        } catch (error) {
            console.error('Error initializing IndexedDB:', error);
            reject(error);
        }
    });
}

function getLocalStorageKey(storeName) {
    return 'imopro_' + storeName;
}

function saveToLocalStorage(storeName, data) {
    try {
        const key = getLocalStorageKey(storeName);
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        const index = existing.findIndex(item => item.id === data.id);
        
        if (!data.created_at) data.created_at = new Date().toISOString();
        data.updated_at = new Date().toISOString();
        
        if (index >= 0) {
            existing[index] = data;
        } else {
            existing.push(data);
        }
        
        localStorage.setItem(key, JSON.stringify(existing));
        return data;
    } catch (e) {
        console.error('localStorage error:', e);
        throw e;
    }
}

function getAllFromLocalStorage(storeName) {
    try {
        const key = getLocalStorageKey(storeName);
        return JSON.parse(localStorage.getItem(key) || '[]');
    } catch (e) {
        console.error('localStorage error:', e);
        return [];
    }
}

function deleteFromLocalStorage(storeName, id) {
    try {
        const key = getLocalStorageKey(storeName);
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        const filtered = existing.filter(item => item.id !== id);
        localStorage.setItem(key, JSON.stringify(filtered));
    } catch (e) {
        console.error('localStorage error:', e);
    }
}

async function save(storeName, data) {
    if (!db) {
        return new Promise((resolve) => {
            resolve(saveToLocalStorage(storeName, data));
        });
    }
    
    return new Promise((resolve, reject) => {
        try {
            const transaction = db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            
            if (!data.created_at) data.created_at = new Date().toISOString();
            data.updated_at = new Date().toISOString();
            
            const request = store.put(data);
            request.onsuccess = () => resolve(data);
            request.onerror = () => reject(request.error);
        } catch (error) {
            console.warn('IndexedDB save failed, using localStorage fallback');
            resolve(saveToLocalStorage(storeName, data));
        }
    });
}

async function getById(storeName, id) {
    return new Promise((resolve, reject) => {
        if (!db) {
            const items = getAllFromLocalStorage(storeName);
            const item = items.find(i => i.id === id);
            resolve(item || null);
            return;
        }
        
        try {
            const transaction = db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.get(id);
            request.onsuccess = () => resolve(request.result || null);
            request.onerror = () => reject(request.error);
        } catch (error) {
            const items = getAllFromLocalStorage(storeName);
            resolve(items.find(i => i.id === id) || null);
        }
    });
}

async function getAll(storeName, indexName = null, indexValue = null) {
    return new Promise((resolve, reject) => {
        if (!db) {
            let items = getAllFromLocalStorage(storeName);
            if (indexName && indexValue !== null) {
                items = items.filter(item => item[indexName] === indexValue);
            }
            resolve(items);
            return;
        }
        
        try {
            const transaction = db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            let request;
            
            if (indexName && indexValue !== null) {
                const index = store.index(indexName);
                request = index.getAll(indexValue);
            } else {
                request = store.getAll();
            }
            
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
        } catch (error) {
            let items = getAllFromLocalStorage(storeName);
            if (indexName && indexValue !== null) {
                items = items.filter(item => item[indexName] === indexValue);
            }
            resolve(items);
        }
    });
}

async function remove(storeName, id) {
    return new Promise((resolve, reject) => {
        if (!db) {
            deleteFromLocalStorage(storeName, id);
            resolve();
            return;
        }
        
        try {
            const transaction = db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.delete(id);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        } catch (error) {
            deleteFromLocalStorage(storeName, id);
            resolve();
        }
    });
}

// Função para limpar todos os dados (útil para importação substituir)
async function clearAllData() {
    const stores = ['imoveis', 'despesas', 'recebimentos'];
    
    if (!db) {
        stores.forEach(store => {
            localStorage.removeItem(getLocalStorageKey(store));
        });
        return;
    }
    
    return new Promise((resolve, reject) => {
        try {
            const transaction = db.transaction(stores, 'readwrite');
            let completed = 0;
            
            stores.forEach(storeName => {
                const store = transaction.objectStore(storeName);
                const request = store.clear();
                request.onsuccess = () => {
                    completed++;
                    if (completed === stores.length) resolve();
                };
                request.onerror = () => reject(request.error);
            });
        } catch (error) {
            stores.forEach(store => {
                localStorage.removeItem(getLocalStorageKey(store));
            });
            resolve();
        }
    });
}

// Exportar dados completos para backup
async function exportAllData() {
    const imoveis = await getAll('imoveis');
    const despesas = await getAll('despesas');
    const recebimentos = await getAll('recebimentos');
    
    return {
        imoveis: imoveis.filter(i => !i.deleted_at),
        despesas,
        recebimentos,
        exportDate: new Date().toISOString(),
        version: '1.0'
    };
}

// Importar dados completos
async function importAllData(data, mode = 'merge') {
    if (mode === 'replace') {
        await clearAllData();
    }
    
    // Contadores para estatísticas
    let imoveisImportados = 0;
    let despesasImportadas = 0;
    let recebimentosImportados = 0;
    
    // Importar imóveis (apenas se não tiver deleted_at, ou for modo replace)
    if (data.imoveis && Array.isArray(data.imoveis)) {
        for (const imovel of data.imoveis) {
            // Pula imóveis deletados a menos que seja modo replace
            if (imovel.deleted_at && mode !== 'replace') continue;
            
            if (mode === 'merge' && imovel.id) {
                const existing = await getById('imoveis', imovel.id);
                if (existing) {
                    imovel.updated_at = new Date().toISOString();
                } else {
                    imovel.created_at = new Date().toISOString();
                }
            } else {
                // Se não tiver ID ou for replace, garante created_at
                if (!imovel.created_at) imovel.created_at = new Date().toISOString();
            }
            
            await save('imoveis', imovel);
            imoveisImportados++;
        }
    }
    
    // Importar despesas
    if (data.despesas && Array.isArray(data.despesas)) {
        for (const despesa of data.despesas) {
            // Verifica se o imóvel existe (evita órfãos)
            if (despesa.imovel_id) {
                const imovelExists = await getById('imoveis', despesa.imovel_id);
                if (!imovelExists && mode !== 'replace') {
                    console.warn(`Despesa ${despesa.id} ignorada: imóvel ${despesa.imovel_id} não existe`);
                    continue;
                }
            }
            
            if (mode === 'merge' && despesa.id) {
                const existing = await getById('despesas', despesa.id);
                if (existing) {
                    despesa.updated_at = new Date().toISOString();
                }
            }
            
            await save('despesas', despesa);
            despesasImportadas++;
        }
    }
    
    // Importar recebimentos
    if (data.recebimentos && Array.isArray(data.recebimentos)) {
        for (const recebimento of data.recebimentos) {
            // Verifica se o imóvel existe
            if (recebimento.imovel_id) {
                const imovelExists = await getById('imoveis', recebimento.imovel_id);
                if (!imovelExists && mode !== 'replace') {
                    console.warn(`Recebimento ${recebimento.id} ignorado: imóvel ${recebimento.imovel_id} não existe`);
                    continue;
                }
            }
            
            if (mode === 'merge' && recebimento.id) {
                const existing = await getById('recebimentos', recebimento.id);
                if (existing) {
                    recebimento.updated_at = new Date().toISOString();
                }
            }
            
            await save('recebimentos', recebimento);
            recebimentosImportados++;
        }
    }
    
    console.log(`Importação concluída: ${imoveisImportados} imóveis, ${despesasImportadas} despesas, ${recebimentosImportados} recebimentos`);
    return { imoveis: imoveisImportados, despesas: despesasImportadas, recebimentos: recebimentosImportados };
}